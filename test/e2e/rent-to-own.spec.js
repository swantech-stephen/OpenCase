// Rent-to-own agreement (#1032): the agreement and its flags, payments and contacts, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("rent-to-own: cost, fees, reinstatement, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openRentToOwn(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Rent-to-own agreement" });
  const missed = await page.evaluate(() => new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10));
  const field = k => dialog.locator(`[data-rto-field="${k}"]`);
  await field("store").fill("RentCo");
  await field("store").press("Tab");
  await field("payment").fill("30");
  await field("payment").press("Tab");
  await field("count").fill("78");
  await field("count").press("Tab");
  await field("cashPrice").fill("900");
  await field("cashPrice").press("Tab");
  await field("reinstateDays").fill("7");
  await field("reinstateDays").press("Tab");
  await field("missedOn").fill(missed);
  await field("missedOn").press("Tab");
  await expect(dialog.locator(".rto-total")).toContainText("$2,340.00");
  await expect(dialog.locator(".rto-warn")).toContainText("2.6 times");
  await expect(dialog.locator(".rto-warn")).toContainText("you can usually reinstate by");
  await dialog.locator('[data-rto-shown="cash"]').check();
  await expect(dialog.locator(".rto-warn")).not.toContainText("didn't show: cash price");
  await dialog.locator("#rtoPayDate").fill("2026-06-01");
  await dialog.getByLabel("Paid", { exact: true }).fill("30");
  await dialog.getByLabel("Fee", { exact: true }).fill("10");
  await dialog.getByLabel("Fee", { exact: true }).press("Enter");
  await expect(dialog.locator(".rto-list").first()).toContainText("P1 2026-06-01: $30.00, fee $10.00 high fee");
  await dialog.locator("#rtoContactDate").fill(missed);
  await dialog.locator("#rtoContactKind").selectOption("threat");
  await dialog.getByLabel("Who and what was said").fill("Manager said police");
  await dialog.locator(".rto-add").nth(1).getByRole("button", { name: "Add" }).click();
  await expect(dialog.locator(".rto-list").nth(1)).toContainText("write it down");
  await dialog.getByLabel("Rent-to-own documents").setInputFiles({ name: "agreement.txt", mimeType: "text/plain", buffer: Buffer.from("agreement") });
  await expect(dialog.locator(".rto-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.rentToOwn).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: fee dispute" }).click();
  await expect(page.getByText("Drafted \"Rent-to-own fee dispute\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("rent_to_own");
    const r = await T.run({ add_payment: { date: "2026-06-08", amount: "30" }, draft: "complaint" }, ctx);
    return { paid: r.result.analysis.paid, drafted: r.result.drafted, bad: (await T.run({ set: { frequency: "daily" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "rent-to-own").map(e => e.id) };
  });
  expect(out).toEqual({ paid: 6000, drafted: "Rent-to-own complaint", bad: expect.stringMatching(/frequency is one of/), deadlines: ["rto-reinstate"] });
});
