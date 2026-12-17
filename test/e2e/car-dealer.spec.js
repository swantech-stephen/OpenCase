// Car dealer problems: problems, the deal, a contact, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("car dealer: problems, deal, contact, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openCarDealer(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Car dealer problems" });
  await dialog.getByLabel("No title or registration", { exact: false }).check();
  await dialog.getByLabel("Dealer", { exact: true }).fill("Main St Autos");
  await dialog.getByLabel("Bought on").fill("2099-01-01");
  await expect(dialog.locator(".cdl-dates")).toContainText("2099-01-31");
  await dialog.getByLabel("Financed through the dealer").check();
  await dialog.getByLabel("Lender").fill("Easy Credit");
  await dialog.getByLabel("Contact date").fill("2099-01-10");
  await dialog.getByLabel("Who").fill("Sales manager");
  await dialog.getByRole("button", { name: "Add contact" }).click();
  await expect(dialog.locator(".cdl-list")).toContainText("Sales manager");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: letter to the lender" }).click();
  await expect(page.getByText('Drafted "Letter to the lender: claims against the dealer"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("car_dealer", { set: { problems: ["odometer"], odometerStated: 60000, odometerActual: 90000 }, draft: "demand" }, ctx);
    return { miles: r.result.dates.milesOff, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-02" }).some(x => x.id === "cdl-odometer") };
  });
  expect(out).toEqual({ miles: 30000, drafted: "Demand to the car dealer", dl: true });
});
