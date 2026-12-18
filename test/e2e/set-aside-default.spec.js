// We missed our answer (#643): the guide notices the missed answer, the window shows the ways to open the default with
// the time left, records why and the defense, and drafts the motion, sworn statement and proposed order.
const { test, expect, openApp } = require("./helpers");

test("a missed answer: see the ways to open the default and draft the papers", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
  await page.evaluate(() => {
    caseData.partyRole = "DEFENDANT";
    caseData.caseInfo.answerFiled = false;
    const d = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
    caseData.caseInfo.complaintServedOn = d;
    saveCaseState();
  });
  const step = await page.evaluate(() => ProSeGuide.nextSteps(caseData).find(s => s.id === "set-aside-default"));
  expect(step && step.action.fn).toBe("openSetAsideDefault");

  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /^We missed our answer/ }).click();
  const box = page.locator("#setAsideDefaultBox");
  await expect(box.locator(".sad-found")).toContainText("no answer is on record");
  await box.locator("[data-sad-use]").click();
  await expect(box.locator(".sad-path").first()).toBeVisible();
  await box.locator("textarea[data-sad=why]").fill("I was in the hospital for three weeks after being served and could not get to the courthouse.");
  await box.locator("textarea[data-sad=defense]").fill("The loan was repaid in full; the bank statement shows the final payment.");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });
  await box.locator("[data-sad-draft]").click();
  const types = await page.evaluate(() => caseData.drafts.filter(d => /set-aside-default/.test(d.type)).map(d => d.type).sort());
  expect(types).toEqual(["set-aside-default", "set-aside-default-affidavit", "set-aside-default-order"]);
  const motion = await page.evaluate(() => caseData.drafts.find(d => d.type === "set-aside-default").html);
  expect(motion).toContain("in the hospital for three weeks");

  const out = await page.evaluate(async () => (await AgentTools.call("draft_set_aside_default", {}, {})).result);
  expect(out.paths.length).toBeGreaterThan(0);
  expect(out.record.defaultOn).not.toBe("");
  expect(today).toBeTruthy();
});
