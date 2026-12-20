// Utility bills (#1214): read power bills and a water bill, see usage by month with what stands out, the
// disconnection date on the calendar, and hand the water bill to Utility shutoff.
const { test, expect, openApp } = require("./helpers");

const power = (date, from, to, prev, cur, type) => `Prairie Electric Cooperative\nAccount Number: 0042-118-552\nBill Date: ${date}\nService Period: ${from} - ${to}\nPrevious Reading: ${prev}\nCurrent Reading: ${cur}\n${type} Reading\nTotal Usage: ${(cur - prev).toLocaleString("en-US")} kWh\nEnergy Charge   $${((cur - prev) * 0.12).toFixed(2)}\nCustomer Charge   $25.00\nAmount Due: $${((cur - prev) * 0.12 + 25).toFixed(2)}`;
const WATER = `Town of Elm Creek Water Department\nAccount #: 7781\nStatement Date: 03/02/2027\nService from 01/30/2027 to 02/28/2027\nUsage: 4,200 gallons\nWater Service   $38.40\nPast Due Amount: $122.00\nTotal Amount Due: $201.50\nDue Date: 03/20/2027\nYour service will be disconnected on or after March 27, 2099 if the past due amount is not paid.`;
const DOCS = [["Power Jan", power("01/05/2027", "12/03/2026", "01/02/2027", 52100, 52900, "Actual")], ["Power Feb", power("02/05/2027", "01/02/2027", "02/02/2027", 52900, 53700, "Estimated")],
  ["Power Mar", power("03/05/2027", "02/02/2027", "03/02/2027", 53700, 55300, "Estimated")], ["Water", WATER]];

test("utility bills: read all, usage by month, disconnection on the calendar, to Utility shutoff", async ({ page }) => {
  await openApp(page);
  await page.evaluate(docs => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), ...docs.map(([d, t]) => ({ id: "X", userDescription: d, pages: [{ rawText: t }] }))];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openUtilityBills();
  }, DOCS);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Utility bills" });
  await dialog.getByRole("button", { name: "Read all 4" }).click();
  await expect(dialog.locator(".ub-account")).toHaveCount(2);
  const pw = dialog.locator(".ub-account", { hasText: "Prairie Electric Cooperative" });
  await expect(pw.locator("tbody tr")).toHaveCount(3);
  await expect(pw.locator(".ub-est")).toHaveCount(2);
  await expect(pw.locator(".ub-points li")).toHaveCount(2);
  await expect(pw.locator(".ub-points")).toContainText("100% more than the average");
  await expect(pw.locator(".ub-points")).toContainText("estimated 2 months in a row");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  const cal = await page.evaluate(() => DeadlineRules.list(caseData).filter(e => e.id.startsWith("ub-")).map(e => e.due));
  expect(cal).toEqual(["2099-03-27"]);
  await dialog.getByRole("button", { name: "Use in Utility shutoff" }).click();
  const u = await page.evaluate(() => [caseData.utilityShutoff.utility, caseData.utilityShutoff.service, caseData.utilityShutoff.shutoffOn, caseData.utilityShutoff.pastDue, DeadlineRules.list(caseData).filter(e => e.due === "2099-03-27").length]);
  expect(u).toEqual(["Town of Elm Creek Water Department", "water", "2099-03-27", 12200, 1]);

  const r = await page.evaluate(async () => (await AgentTools.call("utility_bills", {}, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(r.accounts).toHaveLength(2);
});
