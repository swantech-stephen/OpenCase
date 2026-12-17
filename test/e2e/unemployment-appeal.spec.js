// Unemployment appeal (#799): the claim, the appeal due date, hearing prep, drafts and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("unemployment appeal: due date, hearing prep, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openUnemploymentAppeal(); });
  const d = page.locator("dialog.app-dialog .unemployment-appeal");
  await d.locator('[data-ua="state"]').selectOption("GA");
  await d.locator('[data-ua="determinationOn"]').fill("2099-03-02");
  await expect(d.locator(".ua-due")).toContainText("2099-03-17");
  await d.locator('[data-ua="employer"]').fill("Peach Diner");
  await d.locator('[data-ua="employer"]').press("Tab");
  await d.locator('[data-ua="issue"]').selectOption("misconduct");
  await expect(d).toContainText("What rule or policy do you say I broke");
  await d.locator('[data-ua-w="name"]').fill("Sam Lee");
  await d.locator('[data-ua-add="witness"]').click();
  await d.locator('[data-ua-d="what"]').fill("Tow receipt");
  await d.locator('[data-ua-add="document"]').click();
  await d.locator("[data-ua-q]").fill("Who made the schedule?");
  await d.locator('[data-ua-add="question"]').click();
  await expect(d.locator(".ua-list").last()).toContainText("Who made the schedule?");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-ua-draft="outline"]').click();
  await expect(page.getByText('Drafted "Unemployment hearing outline"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("unemployment_appeal", { set: { hearingOn: "2099-04-10" }, draft: "appeal" }, ctx);
    const bad = await AgentTools.call("unemployment_appeal", { set: { state: "ZZ" } }, ctx);
    return { due: ok.result.appealDue.due, drafted: ok.result.drafted, bad: JSON.stringify(bad), kinds: DeadlineRules.list(caseData, { now: new Date("2099-03-05T12:00:00Z") }).map(e => e.kind) };
  });
  expect(r.due).toBe("2099-03-17");
  expect(r.drafted).toBe("Unemployment appeal");
  expect(r.bad).toMatch(/State is one of/);
  expect(r.kinds).toEqual(expect.arrayContaining(["ui-appeal", "ui-hearing"]));
});
