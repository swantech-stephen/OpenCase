// Tax-time packet (#1117): year totals, missing list, zip download, cover draft, open an area, agent tool.
const { test, expect, openApp } = require("./helpers");

test("tax-time packet: totals, missing, zip, draft, open area, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    Payments.add(caseData, [{ date: "2025-03-01", description: "Feed store", amount: 12000, kind: "payment" }, { date: "2025-03-05", description: "Hog sale", amount: 500000, kind: "deposit" }]);
    const t = Equipment.add(caseData, { name: "Truck", kind: "vehicle" }).item;
    VehicleLog.addTrip(caseData, { vehicleId: t.id, on: "2025-07-01", miles: 30, business: true });
    saveCaseState(); renderAll(); openTaxPacket();
  });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Tax-time packet" });
  await dialog.getByLabel("Year").selectOption("2025");
  await expect(dialog.locator(".tp-table")).toContainText("in $5,000.00 · out $120.00 · 1 not sorted");
  await expect(dialog.locator(".tp-table")).toContainText("Truck: 30 mi");
  await expect(dialog.locator(".tp-missing")).toContainText("no category yet");
  await dialog.getByLabel("Name on the cover").fill("Hill Farm");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  const dl = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download files (.zip)" }).click();
  expect((await dl).suggestedFilename()).toBe("records-2025.zip");
  await dialog.getByRole("button", { name: "Cover page to draft" }).click();
  await expect(page.getByText('Drafted "Records for 2025"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.taxPacket)).toEqual({ owner: "Hill Farm" });
  await dialog.getByRole("button", { name: "Open Mileage" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Vehicle log" })).toBeVisible();
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("tax_packet");
    const r = await T.run({ year: "2025" }, ctx), bad = await T.run({ year: "x" }, ctx);
    return { files: r.result.files, income: r.result.money.income, bad: bad.error };
  });
  expect(out.files).toContain("mileage-2025.csv");
  expect(out.income).toBe(500000);
  expect(out.bad).toContain("Choose a year");
});
