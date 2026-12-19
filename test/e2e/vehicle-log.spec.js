// Vehicle log (#1108): add a vehicle, repairs with odometer, repeat repairs, trips, totals, print, agent tool.
const { test, expect, openApp } = require("./helpers");

test("vehicle log: vehicle, repairs, trips, flags, print, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); caseData.equipment = []; normalizeCaseData(); saveCaseState(); renderAll(); openVehicleLog(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Vehicle log" });
  await expect(dialog.locator(".vl-empty").first()).toContainText("No vehicles yet");
  await dialog.getByLabel("New vehicle", { exact: true }).fill("2018 Ford F-150");
  await dialog.getByRole("button", { name: "Add vehicle" }).click();
  await expect(dialog.locator(".vl-warn")).toContainText("2018 Ford F-150: add the VIN");
  for (const [d, t, o] of [["2026-01-10", "Transmission slipping, replaced solenoid", "10100"], ["2026-03-10", "Transmission slipping again", "10900"]]) {
    await dialog.getByLabel("Service date").fill(d);
    await dialog.getByLabel("Service kind").selectOption("repair");
    await dialog.getByLabel("Work done").fill(t);
    await dialog.getByLabel("Odometer", { exact: true }).fill(o);
    await dialog.getByRole("button", { name: "Add to log" }).click();
  }
  await expect(dialog.locator(".vl-warn")).toContainText('repaired for "slipping" 2 times');
  await dialog.getByLabel("Trip date").fill("2026-02-01");
  await dialog.getByLabel("Start odometer").fill("10200");
  await dialog.getByLabel("End odometer").fill("10242");
  await dialog.getByLabel("Trip purpose").fill("Feed store");
  await dialog.getByLabel("Business").check();
  await dialog.getByRole("button", { name: "Add trip" }).click();
  await expect(dialog.locator(".vl-summary")).toContainText("1 trip · 42 miles (42 business, 0 personal)");
  await dialog.getByRole("button", { name: "2026", exact: true }).click();
  await expect(dialog.locator(".vl-summary")).toContainText("1 trip");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Print service history" }).click();
  await expect(page.getByText('Drafted "Service history: 2018 Ford F-150"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("vehicle_log");
    const r = await T.run({ log: [{ date: "2026-05-10", what: "repair", text: "Transmission rebuilt", odometer: "10,500" }], trips: [{ on: "2026-05-11", miles: 12, purpose: "Vet" }] }, ctx);
    return { rep: r.result.vehicle.repeatRepairs[0], warn: r.result.warnings.join(" "), bad: (await T.run({ trips: [{ on: "2026-05-12" }] }, ctx)).error };
  });
  expect(out.rep.word).toBe("transmission");
  expect(out.rep.entries.length).toBe(3);
  expect(out.warn).toContain("lower than 10900");
  expect(out.bad).toMatch(/miles/);
});
