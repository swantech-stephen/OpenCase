// Vehicle repairs and lemon law (#793): visits, attempts against the state's numbers, the notice, the agent tool
const { test, expect, openApp } = require("./helpers");

test("vehicle claim: repair visits, the state's numbers and the notice", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.caseInfo = { jurisdiction: "FL", plaintiff: "Alex Roe" }; openVehicleClaim(); });
  const dialog = page.locator("dialog.app-dialog");
  const fill = async (label, v) => { const f = dialog.getByLabel(label, { exact: true }); await f.fill(v); await f.dispatchEvent("change"); };
  await fill("Make", "Ridgeway");
  await fill("Model", "Trail");
  await fill("Bought on", "2026-03-01");
  await fill("Manufacturer", "Ridgeway Motor Co.");
  await expect(dialog.getByLabel("State's law")).toHaveValue("FL");
  for (const [inOn, outOn, ro] of [["2026-04-01", "2026-04-03", "1001"], ["2026-05-10", "2026-05-15", "1044"], ["2026-06-20", "", ""]]) {
    await dialog.getByLabel("In", { exact: true }).fill(inOn);
    if (outOn) await dialog.getByLabel("Out", { exact: true }).fill(outOn);
    await dialog.getByLabel("Problem you reported").fill("Transmission slips");
    if (ro) await dialog.getByLabel("Repair order #").fill(ro);
    await dialog.getByRole("button", { name: "Add visit" }).click();
  }
  await expect(dialog.locator(".vc-visits tbody tr")).toHaveCount(3);
  await expect(dialog.locator(".vc-met")).toContainText("repaired 3 times in the period");
  await expect(dialog.locator(".vc-missing")).toHaveCount(1);
  await dialog.getByLabel("Date you got it back").fill("2026-06-24");
  await expect(dialog.locator(".vc-sum")).toContainText("3 visits, 14 days out of service");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the notice to the manufacturer" }).click();
  await expect(page.getByText('Drafted "Notice to Ridgeway Motor Co."')).toBeVisible();

  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    await AgentTools.call("vehicle_claim", { visit: { inOn: "2026-07-01", outOn: "2026-07-03", problem: "Radio", ro: "2001" } }, ctx);
    const bad = await AgentTools.call("vehicle_claim", { vehicle: { vin: "123" } }, ctx);
    return { visits: VehicleClaim.read(caseData).visits.length, bad: JSON.stringify(bad), kind: CaseKinds.suggest(caseData).id };
  });
  expect(r.visits).toBe(4);
  expect(r.bad).toMatch(/17/);
  expect(r.kind).toBe("vehicle");
});
