// Property tax appeal (#948): the notice, appeal date, a record error, comparable sales, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

test("property tax: notice, record error, comparables, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPropertyTax(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Property tax appeal" });
  await dialog.getByLabel("Property address").fill("10 Elm St");
  await dialog.getByLabel("Property address").blur();
  await dialog.getByLabel("Notice dated").fill("2099-06-01");
  await dialog.getByLabel("Days to appeal (on the notice)").fill("45");
  await dialog.getByLabel("Days to appeal (on the notice)").blur();
  await expect(dialog.locator(".ptx-due")).toContainText("Appeal due 2099-07-16");
  await dialog.getByLabel("Market value on the notice ($)").fill("450000");
  await dialog.getByLabel("Market value on the notice ($)").blur();
  await dialog.getByLabel("Living area on the record (sq ft)").fill("2000");
  await dialog.getByLabel("Living area on the record (sq ft)").blur();
  await dialog.getByLabel("What's wrong").selectOption("sqft");
  await dialog.getByLabel("Record says").fill("2000");
  await dialog.getByLabel("Actually").fill("1800");
  await dialog.getByRole("button", { name: "Add error" }).click();
  await expect(dialog.locator(".ptx-list li")).toContainText("record says 2000, actually 1800");
  for (const [a, d, p, s] of [["1 A St", "2099-03-01", "360000", "1750"], ["2 B St", "2099-01-10", "390000", "1900"], ["3 C St", "2099-02-01", "340000", "1700"]]) {
    await dialog.getByLabel("Comparable address").fill(a);
    await dialog.getByLabel("Comparable sold on").fill(d);
    await dialog.getByLabel("Comparable price").fill(p);
    await dialog.getByLabel("Comparable square feet").fill(s);
    await dialog.getByRole("button", { name: "Add sale" }).click();
  }
  await expect(dialog.locator(".ptx-table tbody tr")).toHaveCount(3);
  await expect(dialog.locator(".ptx-info")).toContainText("Sales point to about $369,468");
  await expect(dialog.locator(".ptx-warn")).toContainText("$80,532 below the notice");
  await dialog.getByLabel("Homestead (your main home)").selectOption("missing");
  await expect(dialog.locator(".ptx-warn")).toContainText("Exemption not on the notice: Homestead");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: appeal letter" }).click();
  await expect(page.getByText('Drafted "Property tax appeal: 10 Elm St"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("property_tax");
    const r = await T.run({ set: { parcel: "14-0001", hearingOn: "2099-09-10" }, add_comps: [{ address: "4 D St", saleOn: "2099-04-01", price: 355000, sqft: 1800 }], draft: "hearing" }, ctx);
    return { comps: r.result.record.comps.length, drafted: r.result.drafted, due: r.result.appealDue, bad: (await T.run({ add_errors: [{ field: "roof", actual: "new" }] }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "property-tax").length };
  });
  expect(out).toEqual({ comps: 4, drafted: "Property tax hearing summary: parcel 14-0001", due: "2099-07-16", bad: "field is one of sqft, beds, baths, yearBuilt, lot, condition, garage, pool, basement, other.", deadlines: 2 });
});
