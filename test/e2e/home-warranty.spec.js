// Home warranty claim denied (#991): contract, claims, totals, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("home warranty: contract, claims, dispute total, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openHomeWarranty(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Home warranty claim denied" });
  await dialog.getByLabel("Company", { exact: true }).fill("HomeShield");
  await dialog.getByLabel("Company", { exact: true }).blur();
  await dialog.getByLabel("Service fee per claim ($)").fill("125");
  await dialog.getByLabel("Service fee per claim ($)").blur();
  await dialog.getByLabel("Item or system").fill("Air conditioner");
  await dialog.getByLabel("Claim filed on").fill("2099-06-01");
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog.locator(".hwc-claim")).toContainText("C1 · Air conditioner");
  await dialog.locator('select[data-hwc-claim="C1"][data-k="status"]').selectOption("denied");
  await dialog.locator('select[data-hwc-claim="C1"][data-k="reason"]').selectOption("preexisting");
  await dialog.getByLabel("Repair cost ($)").fill("6200");
  await dialog.getByLabel("Repair cost ($)").blur();
  await expect(dialog.locator(".hwc-total").first()).toContainText("$6,200.00 unpaid");
  await expect(dialog.locator(".hwc-total").first()).toContainText("$125.00 in service fees");
  await expect(dialog.locator(".hwc-warn")).toContainText("pre-existing condition denial");
  await dialog.getByLabel("Home warranty documents").setInputFiles({ name: "denial.txt", mimeType: "text/plain", buffer: Buffer.from("Claim denied: pre-existing") });
  await expect(dialog.locator(".hwc-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.homeWarranty?.company === "HomeShield").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: appeal" }).click();
  await expect(page.getByText('Drafted "Home warranty appeal: HomeShield"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("home_warranty");
    const r = await T.run({ set: { appealSentOn: "2099-06-10" }, add_claim: { item: "Water heater", status: "denied", reason: "maintenance", cost: "1800" }, update_claim: { id: "C1", paid: "200" }, draft: "complaint" }, ctx);
    return { owed: r.result.analysis.owed, drafted: r.result.drafted, bad: (await T.run({ add_claim: { item: "x", status: "lost" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "home-warranty").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ owed: 780000, drafted: "Regulator complaint: HomeShield", bad: "status is one of open, denied, partial, cashout, paid.", deadlines: [["hwc-answer", "2099-07-10"]] });
});
