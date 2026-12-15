// A long agent run stays inside a small model's context: old tool results are shortened to fit what LM Studio
// says the model is loaded with, and when the model refuses a request as too big, a shorter one is sent.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const setUp = () => {
  startEmptyCase();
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
  model.script = toolResults => (toolResults < 6 ? readPage(toolResults + 1) : sse.text("Read all six pages."));
  await page.fill("#chatInput", "Read every page of the long letter");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 30_000 });
  await expect(page.locator("#chatMessages")).toContainText("Read all six pages.");

  const last = model.requests[model.requests.length - 1];
  const results = last.messages.filter(m => m.role === "tool");
  expect(results).toHaveLength(6);
  // The oldest result was cut down and says so; the newest is whole; the instructions are intact
  expect(results[0].content).toContain("PAGE 1 MARK");
  expect(results[0].content).toMatch(/dropped to save room; call the tool again/);
  expect(results[0].content.length).toBeLessThan(600);
  expect(results[5].content.length).toBeGreaterThan(results[0].content.length * 3);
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
