// Funeral home charges (#937): arrangements, flags, charges against the price list, the refund total, drafts, agent tool.
const { test, expect, openApp } = require("./helpers");

test("funeral home: flags, charges, refund total, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openFuneralHome(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Funeral home charges" });
  await dialog.getByLabel("Funeral home", { exact: true }).fill("Acme Funeral");
  await dialog.getByLabel("General Price List").selectOption("no");
  await expect(dialog.locator(".fnh-warn")).toContainText("453.2(b)(4)");
  await dialog.getByLabel("They required a casket for a direct cremation").check();
  await expect(dialog.locator(".fnh-warn")).toContainText("alternative container");
  await dialog.getByLabel("New item", { exact: true }).fill("Embalming");
  await dialog.getByLabel("New item charged").fill("795");
  await dialog.getByLabel("We didn't choose it").check();
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await dialog.getByLabel("New item", { exact: true }).fill("Casket");
  await dialog.getByLabel("New item quoted").fill("2000");
  await dialog.getByLabel("New item charged").fill("2400");
  await dialog.getByRole("button", { name: "Add charge" }).click();
  await expect(dialog.locator(".fnh-table tbody tr")).toHaveCount(2);
  await expect(dialog.locator(".fnh-table tr.fnh-bad")).toHaveCount(2);
  await expect(dialog.locator(".fnh-info")).toContainText("To ask back $1,195.00");
  await dialog.getByLabel("Embalming: we chose it").check();
  await expect(dialog.locator(".fnh-info")).toContainText("To ask back $400.00");
  await expect(dialog.getByLabel("Funeral home", { exact: true })).toHaveValue("Acme Funeral");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: request and refund" }).click();
  await expect(page.getByText('Drafted "Request for itemized statement and refund: Acme Funeral"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("funeral_home").run({ set: { handlingFee: 95, flags: { outsideCasket: true } }, add_items: [{ label: "Flowers", charged: 300, cashAdvance: true }], draft: "board" }, ctx);
    return { items: r.result.record.items.length, refund: r.result.refund.length, drafted: r.result.drafted, bad: (await AgentTools.get("funeral_home").run({ set: { gpl: "maybe" } }, ctx)).error };
  });
  expect(out).toEqual({ items: 3, refund: 2, drafted: "Funeral board complaint: Acme Funeral", bad: "gpl is one of yes, late, no." });
});
