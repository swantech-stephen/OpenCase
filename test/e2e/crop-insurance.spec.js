// Crop and livestock insurance (#1089): policy, loss, notice window, appraisal, decision, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("crop insurance: loss, notice, appraisal, decision, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); FarmLogs.addField(caseData, { name: "North 80", acres: 80 }); saveCaseState(); renderAll(); openCropInsurance(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Crop and livestock insurance" });
  await expect(dialog.locator(".ci-warn")).toContainText("Add the policy number");
  await dialog.getByLabel("Policy number").fill("PM-77");
  await dialog.getByLabel("Policy number").blur();
  await expect(dialog.locator(".ci-warn")).not.toContainText("Add the policy number");
  await dialog.getByLabel("Crop or herd", { exact: true }).fill("Corn");
  await dialog.getByLabel("Damage found on").fill("2099-07-11");
  await dialog.getByRole("button", { name: "Add loss" }).click();
  await expect(dialog.locator(".ci-warn")).toContainText("enter how many hours your policy allows");
  await dialog.getByLabel("Notice within (hours, from policy)").fill("72");
  await dialog.getByLabel("Notice within (hours, from policy)").blur();
  await expect(dialog.locator(".ci-warn")).toContainText("ends 2099-07-14");
  await dialog.getByLabel("North 80").check();
  await expect(dialog.locator(".ci-warn")).toContainText("no harvest record yet");
  await dialog.getByLabel("Appraisal date").fill("2099-07-18");
  await dialog.getByLabel("Adjuster", { exact: true }).fill("R. Diaz");
  await dialog.getByLabel("Appraised yield").fill("95 bu/ac");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".ci-editor .ci-list")).toContainText("R. Diaz · found 95 bu/ac");
  await dialog.locator("[data-cil=decision]").selectOption("denied");
  await expect(dialog.locator(".ci-warn")).toContainText("Enter the days it gives");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: disagreement" }).click();
  await expect(page.getByText('Drafted "Disagreement with claim decision: Corn"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("crop_insurance");
    const r = await T.run({ add_loss: { crop: "Cow-calf herd", cause: "death", discoveredOn: "2099-02-02", noticeHours: 72 } }, ctx);
    return { added: r.result.added, bad: (await T.run({ add_loss: { crop: "Wheat", cause: "aliens" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "crop-insurance").map(e => e.id).sort() };
  });
  expect(out.added).toBe("L2");
  expect(out.bad).toMatch(/^cause is one of hail/);
  expect(out.ids).toEqual(["cropins-notice-L1", "cropins-notice-L2"]);
});
