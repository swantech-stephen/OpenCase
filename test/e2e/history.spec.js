// Undo and History (issue #94)
const { test, expect, openApp, readFixture, fakeModel, sse } = require("./helpers");

const settle = page => page.waitForTimeout(900); // the browser copy (and History) is saved shortly after a change

test("Undo, Ctrl+Z and History restore earlier versions, and survive a reload", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);
  await settle(page);
  await expect(page.locator("#undoBtn")).toBeDisabled();

  // Delete Exhibit 2, then undo it with the button
  await page.click('#documentList .exhibit-card[data-ref-kind="exhibit"][data-ref-index="1"] .btn-danger:has-text("Delete")');
  await page.locator("dialog").getByRole("button", { name: "Delete exhibit", exact: true }).click();
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).map(d => d.id))).toEqual(["Exhibit 1"]);
  await expect(page.locator("#undoBtn")).toHaveAttribute("title", "Undo deleting Exhibit 2 (Ctrl+Z)");
  await page.click("#undoBtn");
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).map(d => d.id))).toEqual(["Exhibit 1", "Exhibit 2"]);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[1].pages[0].rawText)).toBe("flat exhibit text about the roof leak");

  // Delete a chronology event, undo with Ctrl+Z
  await page.click('#timelineList .timeline-item[data-timeline-index="0"] button[title="Delete"]');
  await page.locator("dialog").getByRole("button", { name: "Delete event", exact: true }).click();
  await settle(page);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(0);
  await page.locator("body").press("Control+z");
  await settle(page);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(1);

  // History lists the versions after a reload, and restores one
  await openApp(page);
  await page.evaluate(() => { openCaseHistory(); });
  const rows = page.locator("dialog[open] .case-history-row");
  await expect(rows.first()).toContainText("before an undo");
  await expect(page.locator("dialog[open]")).toContainText("before deleting chronology event 1");
  await expect(page.locator("dialog[open]")).toContainText("before deleting Exhibit 2");
  await page.locator("dialog[open] .case-history-row", { hasText: "before deleting chronology event 1" }).getByRole("button", { name: "Restore" }).click();
  await settle(page);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(1);
});

test("an agent run is one step, with Undo the agent's changes in the chat", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);
  await settle(page);

  await page.click("#chatLauncher");
  await page.click('#chatModeToggle [data-chat-mode="agent"]');
  model.script = n => n === 0
    ? sse.toolCalls([["tag_document", { exhibitId: "Exhibit 1", tag: "Damages" }], ["add_timeline_event", { date: "May 1, 2026", event: "Invoice paid", exhibits: [] }]])
    : sse.text("Tagged and added the event.");
  await page.fill("#chatInput", "Tag exhibit 1 and add the payment.");
  await page.press("#chatInput", "Enter");
  await page.waitForFunction(() => !window.caseChatRun, null, { timeout: 15_000 });
  expect(await page.evaluate(() => [CaseDocs.customTags(CaseDocs.exhibits(caseData)[0]), caseData.timeline.length])).toEqual([["Damages"], 2]);

  await page.getByRole("button", { name: "Undo the agent's changes" }).click();
  await settle(page);
  expect(await page.evaluate(() => [CaseDocs.customTags(CaseDocs.exhibits(caseData)[0]), caseData.timeline.length])).toEqual([[], 1]);
  // The chat thread stays, steps included
  await expect(page.locator("#chatMessages .chat-step").first()).toContainText("Tagged Exhibit 1");
});

test("page images of a deleted exhibit stay stored while History needs them", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 300; c.height = 400;
    const g = c.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 300, 400);
    window.__img = c.toDataURL("image/png");
    CaseDocs.add(caseData, { id: "x", pages: [{ rawText: "photo page", imageBase64: __img }] }, "exhibit");
    CaseDocs.reindex(caseData); renderAll();
  });
  await settle(page);
  const imageKeys = () => page.evaluate(async () => (await idbKeyval.keys()).filter(k => String(k).startsWith(`${caseStorageKey}:opencase-image:`)).length);
  expect(await imageKeys()).toBe(1);

  await page.evaluate(() => removeItem("exhibits", 0));
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(0);
  expect(await imageKeys(), "kept for History").toBe(1);

  await openApp(page); // History and the image come back from this browser's storage
  await page.click("#undoBtn");
  await settle(page);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0]?.pages[0].imageBase64.length)).toBeGreaterThan(2048);
});
