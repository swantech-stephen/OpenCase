// Storage unit lien sale (#914): the sale date, a notice, charges, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("storage lien: sale, notice, charges, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openStorageLien(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Storage unit lien sale" });
  await dialog.getByLabel("Facility", { exact: true }).fill("SafeBox Storage");
  await dialog.getByLabel("Unit number").fill("B12");
  await dialog.getByLabel("Sale date").fill("2099-01-20");
  await expect(dialog.locator(".stg-sale")).toContainText("pay by 2099-01-19");
  await dialog.getByLabel("Charge", { exact: true }).fill("December rent");
  await dialog.getByLabel("Amount", { exact: true }).fill("120");
  await dialog.getByLabel("I agree I owe this").check();
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await dialog.getByLabel("Charge", { exact: true }).fill("Lien fee");
  await dialog.getByLabel("Amount", { exact: true }).fill("75");
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await expect(dialog.locator(".stg-totals")).toContainText("Disputed $75.00");
  await dialog.getByLabel("Notice date").fill("2099-01-10");
  await dialog.getByLabel("How it came").selectOption("certified");
  await dialog.getByRole("button", { name: "Add notice" }).click();
  await expect(dialog.locator(".stg-list")).toContainText("Certified mail");
  await expect(dialog.getByLabel("Unit number")).toHaveValue("B12");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: ask for personal papers" }).click();
  await expect(page.getByText('Drafted "Request for personal papers and photos from the storage unit"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("storage_lien", { set: { military: true }, add_charges: [{ desc: "Ad fee", amount: 40 }], draft: "dispute" }, ctx);
    return { disputed: r.result.totals.disputed, drafted: r.result.drafted, mil: r.result.warnings.some(w => w.includes("3958")), dl: DeadlineRules.list(caseData, { now: "2099-01-12" }).some(x => x.id === "stg-sale") };
  });
  expect(out).toEqual({ disputed: 11500, drafted: "Dispute of storage unit charges", mil: true, dl: true });
});
