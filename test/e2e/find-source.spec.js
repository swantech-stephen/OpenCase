// Source check (#602): the Sources line counts facts that cite a document, Find sources runs subagents that
// read the documents, a quote on a page they read becomes a suggestion to accept, and the rest are marked.
const { test, expect, openApp, fakeModel } = require("./helpers");

test("find sources for unsourced facts: two found and accepted one, the third marked no source found", async ({ page }) => {
  await fakeModel(page);
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    const body = JSON.parse(route.request().postData());
    if (!body.tools) return route.fallback();
    const asked = body.messages[1].content;
    const done = body.messages.filter(m => m.role === "tool").length;
    const call = (name, args) => ({ choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${done}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] });
    const answer = /told about the leak/.test(asked)
      ? { found: true, page: "Exhibit 1, Pg 1", quote: "March 2: called Acme office about the leak", reason: "The call log records the call." }
      : /never came/.test(asked)
        ? { found: true, page: "Exhibit 1, Pg 1", quote: "No one from Acme came out", reason: "The log says so." }
        : { found: false, page: "", quote: "", reason: "Read the call log; nothing about the ceiling." };
    const steps = [call("list_documents", {}), call("read_pages", { document: "Exhibit 1", pages: [1] }), call("give_source", answer)];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(steps[Math.min(done, 2)]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.documents = [{ id: "Call Log", tags: ["evidence"], pages: [{ rawText: "March 2: called Acme office about the leak. March 9: still waiting. No one from Acme came out." }] }];
    caseData.timeline = [
      { date: "2025-03-01", event: "The roof leaked. #[Exhibit 1, Pg 1]" },
      { date: "2025-03-02", event: "Acme was told about the leak.", requestSource: "Complaint, Pg 3" },
      { date: "2025-03-09", event: "Acme never came to fix it." },
      { date: "2025-03-20", event: "The ceiling fell in." }
    ];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  const summary = page.locator("#timelineList .source-summary");
  await expect(summary).toContainText("1 of 4 facts cite a document");
  await expect(summary).toContainText("1 only in a pleading");
  await expect(summary).toContainText("2 with no source");
  await expect(page.locator("#timelineList .timeline-item", { hasText: "The roof leaked" }).getByRole("button", { name: "Find source" })).toHaveCount(0);

  await summary.getByRole("button", { name: /Find sources \(3\)/ }).click();
  const told = page.locator("#timelineList .timeline-item", { hasText: "told about the leak" });
  const never = page.locator("#timelineList .timeline-item", { hasText: "never came" });
  const ceiling = page.locator("#timelineList .timeline-item", { hasText: "ceiling fell" });
  await expect(told.locator(".source-found")).toContainText("March 2: called Acme office about the leak", { timeout: 15_000 });
  await expect(never.locator(".source-found")).toContainText("No one from Acme came out", { timeout: 15_000 });
  await expect(ceiling.locator(".source-none")).toContainText("nothing about the ceiling", { timeout: 15_000 });
  await expect(summary).toContainText("1 no source found");

  await told.getByRole("button", { name: "Add citation" }).click();
  await expect(told.locator(".source-found")).toHaveCount(0);
  expect(await page.evaluate(() => caseData.timeline[1].event)).toBe("Acme was told about the leak. #[Exhibit 1, Pg 1]");
  await expect(summary).toContainText("2 of 4 facts cite a document");
  await summary.getByRole("button", { name: "Show unsourced" }).click();
  await expect(page.locator("#timelineList .timeline-item")).toHaveCount(2);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
  // The suggestion that wasn't accepted is still there after a reload
  await page.evaluate(() => writeCaseToBrowser());
  await page.reload();
  await page.waitForFunction(() => window.caseStateLoaded === true);
  await expect(page.locator("#timelineList .timeline-item", { hasText: "never came" }).locator(".source-found")).toBeVisible();
});

test("the agent's find_sources counts sources", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    startEmptyCase();
    caseData.timeline = [{ date: "2025-01-01", event: "A #[Exhibit 1]" }, { date: "2025-01-02", event: "B" }];
    const tool = AgentTools.get("find_sources");
    return (await tool.run({ count_only: true }, { caseData, claimEdit: () => null, fail: e => ({ error: e }) })).result;
  });
  expect(out).toContain("1 of 2 facts cite a document");
});
