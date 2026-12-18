// Ask the court to stop something now (#642): from a demo case, see the four factors, pick a fact showing harm,
// ask without notice, and draft the motion, declaration, certification and proposed order. The agent tool agrees.
const { test, expect, openApp } = require("./helpers");

test("emergency relief: factors from the case, pick harm facts, draft the papers", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.timeline.push({ servedBy: "PLAINTIFF", date: "May 2, 2026", event: "Ulric Wolfe is still coming to Lot 3 every night and threatening to blow the brick house down.", status: "Pending" });
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.locator("details.menu summary", { hasText: "Discovery & court" }).first().click();
  await page.getByRole("button", { name: /^Ask the court to stop something now/ }).click();
  const box = page.locator("#emergencyReliefBox");
  await expect(box.locator(".er-factor")).toHaveCount(4);
  await expect(box.locator(".er-factor.er-missing")).toHaveCount(3);
  await box.locator("textarea[data-er=stop]").fill("stay at least 100 feet from the brick house on Lot 3");
  await box.locator("textarea[data-er=harm]").fill("He comes every night. If the house comes down, it cannot be rebuilt in time and we have nowhere else to live.");
  await box.locator("[data-er-fact]").last().check();
  expect(await page.evaluate(() => EmergencyRelief.state(caseData).harmFacts.length)).toBe(1);
  await expect(box.locator(".er-factor").nth(1)).toHaveClass(/er-strong/);
  await box.locator("[data-er=withoutNotice]").check();
  await expect(box.locator("textarea[data-er=noticeEfforts]")).toBeVisible();
  await box.locator("textarea[data-er=noticeEfforts]").fill("Called his phone twice on May 2; no answer.");
  await box.locator("textarea[data-er=whyNoNotice]").fill("He comes back every night.");
  await box.locator("textarea[data-er=balance]").fill("Staying away costs him nothing.");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });
  await box.locator("[data-er-draft]").click();
  const types = await page.evaluate(() => caseData.drafts.filter(d => /^emergency-/.test(d.type)).map(d => d.type).sort());
  expect(types).toEqual(["emergency-declaration", "emergency-motion", "emergency-notice-certification", "emergency-order"]);
  const decl = await page.evaluate(() => caseData.drafts.find(d => d.type === "emergency-declaration").html);
  expect(decl).toContain("every night");

  await box.locator("[data-er=enteredOn]").fill(await page.evaluate(() => new Date().toISOString().slice(0, 10)));
  await box.locator("[data-er=enteredOn]").dispatchEvent("change");
  await expect(box.locator(".er-ends")).toContainText("unless extended");
  const ids = await page.evaluate(() => DeadlineRules.list(caseData).map(e => e.id));
  expect(ids).toContain("tro-expires");

  const out = await page.evaluate(async () => (await AgentTools.call("draft_emergency_motion", {}, {})).result);
  expect(out.record.stop).toContain("100 feet");
  expect(out.factors.find(f => f.id === "harm").level).toBe("strong");
});
