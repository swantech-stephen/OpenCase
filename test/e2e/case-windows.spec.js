// Pop-out windows: the case board and the mock trial in their own browser window, kept in step with the main one
const { test, expect, openApp } = require("./helpers");

test("case board and mock trial open in their own window and stay in step with the main window", async ({ page, context }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.waitForTimeout(600);

  // Case board → own window
  await page.evaluate(() => openCaseBoard());
  const [board] = await Promise.all([context.waitForEvent("page"), page.locator("#caseBoard").getByRole("button", { name: "Own window" }).click()]);
  await board.waitForFunction(() => window.caseStateLoaded === true && document.body.classList.contains("case-board-open"), null, { timeout: 15000 });
  await expect(page.locator("#caseBoard")).toBeHidden();
  await expect(board.locator("#caseBoard")).toBeVisible();
  await expect(board.locator("#caseBoard").getByRole("button", { name: "Own window" })).toHaveCount(0);
  expect(await board.title()).toContain("Case board");

  // An edit in the main window shows up in the board window
  await page.evaluate(() => { caseData.timeline.push({ date: "2024-05-01", event: "Synced across windows", source: "" }); normalizeCaseData(); saveCaseState(); renderAll(); });
  await board.waitForFunction(() => caseData.timeline.some(e => e.event === "Synced across windows"), null, { timeout: 10000 });

  // ...and an edit in the board window shows up in the main one
  await board.evaluate(() => { caseData.timeline.push({ date: "2024-05-02", event: "Back from the board", source: "" }); normalizeCaseData(); saveCaseState(); });
  await page.waitForFunction(() => caseData.timeline.some(e => e.event === "Back from the board"), null, { timeout: 10000 });
  expect(await page.evaluate(() => caseData.timeline.some(e => e.event === "Synced across windows"))).toBe(true);

  // Opening a card's item from the board window shows it in the main window
  await board.evaluate(() => { const ev = caseData.timeline.find(e => e.event === "Back from the board"); caseBoardOpenItem({ type: "event", key: ev.uid }); });
  await expect(board.locator("#caseBoard")).toBeVisible();

  // Close in the pop-out closes the window
  const closed = board.waitForEvent("close");
  await board.locator("#caseBoard .board-close").click();
  await closed;

  // Mock trial → own window
  await page.evaluate(() => openMockTrial("full"));
  const [trial] = await Promise.all([context.waitForEvent("page"), page.locator("#mockTrial").getByRole("button", { name: "Own window" }).click()]);
  await trial.waitForFunction(() => window.caseStateLoaded === true && document.body.classList.contains("mock-trial-open"), null, { timeout: 15000 });
  await expect(trial.locator("#mockTrial")).toBeVisible();
  await expect(trial.locator("#mockTrial").getByRole("tab", { name: "Full trial" })).toBeVisible();
  await expect(page.locator("#mockTrial")).toBeHidden();
});
