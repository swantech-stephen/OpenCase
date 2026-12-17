// Big document sweep (#594): a 30-page document split among subagents, findings merged with page cites,
// a quote that isn't on its page dropped, and a finding added to the chronology citing its page.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

const PLANTED = { 3: "The roof was inspected on May 2, 2026 by J. Roofer.", 17: "A second inspection on June 9, 2026 found new leaks.", 28: "Final inspection report signed by Amy Adjuster on July 1, 2026." };

test("sweep a long exhibit: every part read, findings merged with pages, one added to the chronology", async ({ page }) => {
  const model = await fakeModel(page);
  const parts = [];
  // 8k context: the 30 pages go out in several parts
  await page.route(/localhost:1234\/api\/v0\/models/, route => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ data: [{ id: "google/gemma-4-12b-qat", state: "loaded", loaded_context_length: 8192 }] }) }));
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!/You read part of one document/.test(body.messages?.[0]?.content || "")) return route.fallback();
    const user = body.messages[1].content;
    const nums = [...user.matchAll(/=== Exhibit 1, Pg (\d+) ===/g)].map(m => Number(m[1]));
    parts.push([nums[0], nums[nums.length - 1]]);
    const items = nums.filter(n => PLANTED[n]).map(n => ({ page: n, quote: PLANTED[n], what: `Inspection on page ${n}` }));
    // A careless reading: a quote that is on no page
    if (nums.includes(10)) items.push({ page: 10, quote: "The roof was replaced in 2019.", what: "Invented" });
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ items }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.documents = [{ id: "Exhibit 1", tags: ["evidence"], pages: Array.from({ length: 30 }, (_, i) => ({ rawText: `Inspection log page ${i + 1}. ${"Routine maintenance entries with nothing new to report. ".repeat(25)}` })) }];
    caseData.documents[0].pages[2].rawText += " The roof was inspected on May 2, 2026 by J. Roofer.";
    caseData.documents[0].pages[16].rawText += " A second inspection on June 9, 2026 found new leaks.";
    caseData.documents[0].pages[27].rawText += " Final inspection report signed by Amy Adjuster on July 1, 2026.";
    normalizeCaseData(); saveCaseState(); renderAll();
    openPageViewer("exhibit", 0, 0);
  });
  await page.getByRole("button", { name: /Sweep this document/ }).click();
  await page.fill("#docSweepQuestion", "every roof inspection, its date and who did it");
  await page.locator('#docSweepDialog [data-ds="start"]').click();
  await expect(page.locator(".doc-sweep-status")).toContainText(/Found 3 in \d+ parts/, { timeout: 30_000 });
  await expect(page.locator(".doc-sweep-status")).toContainText("1 quote wasn't on the page");
  expect(parts.length).toBeGreaterThan(2);
  // Every page was in some part
  const covered = new Set(parts.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)));
  expect(covered.size).toBe(30);
  const items = page.locator(".doc-sweep-item");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("Pg 3");
  await expect(items.nth(2)).toContainText("Amy Adjuster");
  if (process.env.SHOT) await page.locator("#docSweepDialog").screenshot({ path: process.env.SHOT });
  await items.nth(1).getByRole("button", { name: "Add to chronology" }).click();
  await expect(items.nth(1).getByRole("button", { name: "Added" })).toBeDisabled();
  const tl = await page.evaluate(() => caseData.timeline.map(t => t.event));
  expect(tl).toHaveLength(1);
  expect(tl[0]).toContain("A second inspection on June 9, 2026 found new leaks.");
  expect(tl[0]).toMatch(/Exhibit 1/);
});

test("the agent's sweep_document tool returns the findings with pages", async ({ page }) => {
  const model = await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    if (!/You read part of one document/.test(body.messages?.[0]?.content || "")) return route.fallback();
    const nums = [...body.messages[1].content.matchAll(/Pg (\d+) ===/g)].map(m => Number(m[1]));
    const items = nums.includes(3) ? [{ page: 3, quote: "The roof was inspected on May 2, 2026 by J. Roofer.", what: "Inspection" }] : [];
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ items }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.documents = [{ id: "Exhibit 1", tags: ["evidence"], pages: Array.from({ length: 12 }, (_, i) => ({ rawText: `Log page ${i + 1}.${i === 2 ? " The roof was inspected on May 2, 2026 by J. Roofer." : ""}` })) }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = toolResults => (toolResults < 1 ? sse.toolCalls([["sweep_document", { document: "Exhibit 1", question: "roof inspections" }]]) : sse.text("Swept it."));
  await page.fill("#chatInput", "Sweep Exhibit 1 for roof inspections");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 30_000 });
  await expect(page.locator("#chatMessages")).toContainText("Swept Exhibit 1 in 2 parts: 1 found");
  const last = model.requests[model.requests.length - 1];
  const result = last.messages.filter(m => m.role === "tool").pop().content;
  expect(result).toContain('"page":"Exhibit 1, Pg 3"');
});
