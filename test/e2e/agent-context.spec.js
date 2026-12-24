// A long agent run stays inside a small model's context: old tool results are shortened to fit what LM Studio
// says the model is loaded with, and when the model refuses a request as too big, a shorter one is sent.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
  // Every pack on: these tests are sized for the instructions with all the tools' lines in them
  caseData.packs = { disputes: true, trial: true, judgment: true, business: true, farm: true };
  caseData.documents = [{ id: "Long Letter", tags: ["evidence"], pages: Array.from({ length: 6 }, (_, i) => ({ rawText: `PAGE ${i + 1} MARK. ` + "The roof leaked again and nobody came. ".repeat(160) })) }];
  normalizeCaseData(); saveCaseState(); renderAll();
};
const readPage = n => sse.toolCalls([["read_pages", { document: "Exhibit 1", pages: [n] }]]);

test("old results are shortened to fit the context LM Studio reports", async ({ page }) => {
  const model = await fakeModel(page);
  await page.route(/localhost:1234\/api\/v0\/models/, route => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ data: [{ id: "google/gemma-4-12b-qat", state: "loaded", loaded_context_length: 8192, max_context_length: 131072 }] }) }));
  await openApp(page);
  await page.evaluate(setUp);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  // Counted by request, not by results sent: old steps may be folded out of the conversation (#593)
  let step = 0;
  model.script = () => (++step <= 6 ? readPage(step) : sse.text("Read all six pages."));
  await page.fill("#chatInput", "Read every page of the long letter");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 30_000 });
  await expect(page.locator("#chatMessages")).toContainText("Read all six pages.");

  const last = model.requests[model.requests.length - 1];
  const results = last.messages.filter(m => m.role === "tool");
  // Every page is either still there or in the note of folded steps; the oldest left is cut down and says so;
  // the newest is whole; the instructions are intact
  const folded = (last.messages[0].content.match(/^- read_pages /gm) || []).length;
  expect(results.length + folded).toBe(6);
  expect(folded > 0 || /dropped to save room; call the tool again/.test(results[0].content)).toBe(true);
  if (results.length > 2) expect(results[0].content.length).toBeLessThan(600);
  expect(results[results.length - 1].content).toContain("PAGE 6 MARK");
  expect(results[results.length - 1].content.length).toBeGreaterThan(5000);
  expect(last.messages[0].content).toContain("AGENT MODE");
  const sent = JSON.stringify(last.messages).length + JSON.stringify(last.tools).length;
  expect(sent).toBeLessThan(8192 * 3.4);
});

test("when the model says the request is too big, a shorter conversation is sent and the run goes on", async ({ page }) => {
  const sizes = [];
  let refused = 0;
  const model = await fakeModel(page);
  // Refuse anything over 20,000 characters of conversation, the way LM Studio does on overflow
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    const size = JSON.stringify(body.messages).length;
    sizes.push(size);
    if (size > 20000) {
      refused++;
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Trying to keep the first 9000 tokens when context the overflows. However, the model is loaded with context length of only 4096 tokens." }) });
    }
    return route.fallback();
  });
  await openApp(page);
  await page.evaluate(setUp);
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => (toolResults < 4 ? readPage(toolResults + 1) : sse.text("Done reading."));
  await page.fill("#chatInput", "Read the first four pages of the long letter");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 40_000 });
  await expect(page.locator("#chatMessages")).toContainText("Done reading.");
  expect(refused).toBeGreaterThan(0);
  expect(sizes[sizes.length - 1]).toBeLessThanOrEqual(20000);
});

test("a long run in a small context folds its oldest steps into a note and still finishes (#593)", async ({ page }) => {
  const model = await fakeModel(page);
  await page.route(/localhost:1234\/api\/v0\/models/, route => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ data: [{ id: "google/gemma-4-12b-qat", state: "loaded", loaded_context_length: 8192, max_context_length: 131072 }] }) }));
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.packs = { disputes: true, trial: true, judgment: true, business: true, farm: true };   // sized for every tool's lines
    caseData.documents = [{ id: "Long Letter", tags: ["evidence"], pages: Array.from({ length: 24 }, (_, i) => ({ rawText: `PAGE ${i + 1} MARK. ` + "The roof leaked again and nobody came. ".repeat(60) })) }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  let step = 0;
  model.script = () => (++step <= 24 ? readPage(step) : sse.text("Read all 24 pages."));
  await page.fill("#chatInput", "Read every page of the long letter");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 60_000 });
  await expect(page.locator("#chatMessages")).toContainText("Read all 24 pages.");

  const last = model.requests[model.requests.length - 1];
  const sys = last.messages[0].content;
  expect(sys).toContain("AGENT MODE");
  expect(sys).toMatch(/Earlier steps of this run, folded/);
  expect(sys).toMatch(/- read_pages \{"document":"Exhibit 1","pages":\[1\]\} → /);
  expect(last.messages.some(m => m.role === "user" && /Read every page of the long letter/.test(m.content))).toBe(true);
  // Every result left still follows the call that asked for it
  last.messages.forEach((m, i) => {
    if (m.role !== "tool") return;
    let j = i - 1;
    while (last.messages[j].role === "tool") j--;
    expect(last.messages[j].tool_calls.map(c => c.id)).toContain(m.tool_call_id);
  });
  const results = last.messages.filter(m => m.role === "tool");
  expect(results.length).toBeLessThan(24);
  expect(results[results.length - 1].content).toContain("PAGE 24 MARK");
  expect(JSON.stringify(last.messages).length + JSON.stringify(last.tools).length).toBeLessThan(8192 * 3.4);
});
