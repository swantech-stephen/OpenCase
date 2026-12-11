// Judge research (issue #224): the judge's opinions on motions to compel (a stand-in CourtListener), with outcomes;
// one saved with its citation; a standing order added; an AI summary that may cite only saved rulings.
const { test, expect, openApp, fakeModel, sse } = require("./helpers");

test("search a judge's rulings on motions to compel, save one, add a standing order and summarize", async ({ page }) => {
  await fakeModel(page);
  let asked = null;
  await page.route(/localhost:1234\/v1\/chat\/completions/, async route => {
    asked = JSON.parse(route.request().postData());
    await route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ summary: "Judge Hale has granted a motion to compel.", points: [{ point: "She enforces 14-day deadlines.", cites: [1, 9] }] }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo.judge = "Hon. Maria Hale"; normalizeCaseData(); saveCaseState(); renderAll(); openJudgeResearch(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Your judge" });
  await expect(dialog.locator('[data-f="judge"]')).toHaveValue("Hon. Maria Hale");

  await dialog.getByLabel("Kind of motion").selectOption("compel");
  await dialog.getByRole("button", { name: "Search opinions" }).click();
  await expect(dialog.locator(".records-results li")).toHaveCount(2);
  await expect(dialog.locator(".judge-tally").first()).toContainText("1 granted · 1 denied");
  await expect(dialog.locator(".records-results li").first()).toContainText("Smith v. Lowe Builders, 1:24-cv-0042 (N.D. Ga. 2025)");
  await expect(dialog.locator(".records-results li").nth(1).locator(".judge-outcome")).toHaveText("Denied");
  await dialog.locator(".records-results li").first().getByRole("button", { name: "Save to the case" }).click();
  await expect(dialog.locator(".records-saved li")).toHaveCount(1);

  await dialog.getByText("Add a standing order").click();
  await dialog.getByLabel("Order title").fill("Standing Order on Civil Motions");
  await dialog.getByLabel("What it requires").fill("Confer by phone before any discovery motion");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toContainText("Confer by phone before any discovery motion");

  await dialog.getByRole("button", { name: "Summarize with AI" }).click();
  await expect(dialog.locator(".judge-summary")).toContainText("She enforces 14-day deadlines. (Smith v. Lowe Builders, 1:24-cv-0042 (N.D. Ga. 2025))");
  expect(asked.messages[1].content).toContain("[1] Smith v. Lowe Builders");
  expect(asked.messages[1].content).toContain("Confer by phone before any discovery motion");

  const kept = await page.evaluate(() => { const s = caseData.judgeResearch; return [s.rulings.length, s.rulings[0].outcome, s.orders[0].title]; });
  expect(kept).toEqual([1, "granted", "Standing Order on Civil Motions"]);
});
