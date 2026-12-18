// Car add-on refunds (#1002): deal, add-ons with refund estimates, refund paid, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("car add-ons: pro rata refunds, not agreed, refund paid, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openCarAddons(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Car add-on refunds" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Dealer", "Auto Mart");
  await fill("Bought on", "2026-01-01");
  await dialog.locator('select[data-cad="endReason"]').selectOption("payoff");
  await fill("Ended on", "2027-01-01");
  await dialog.locator("#cadKind").selectOption("service");
  await dialog.getByLabel("Product name").fill("Shield Plus");
  await dialog.getByLabel("Price", { exact: true }).fill("2000");
  await dialog.getByLabel("Term in months").fill("48");
  await dialog.getByLabel("Cancellation fee").fill("50");
  await dialog.locator('[data-cad-act="addon"]').click();
  await expect(dialog.locator(".cad-list")).toContainText("Refund about");
  await dialog.locator("#cadKind").selectOption("theft");
  await dialog.getByLabel("Price", { exact: true }).fill("300");
  await dialog.locator("#cadAgreed").selectOption("no");
  await dialog.locator('[data-cad-act="addon"]').click();
  await expect(dialog.locator(".cad-list")).toContainText("not agreed to");
  await expect(dialog.locator(".cad-list")).toContainText("$300.00 (full price, not");
  await dialog.locator('[data-cad-id="A2"][data-cad-field="refunded"]').fill("300");
  await dialog.locator('[data-cad-id="A2"][data-cad-field="refunded"]').blur();
  await expect(dialog.locator(".cad-total")).toContainText("paid $300.00");
  await dialog.getByLabel("Car add-on documents").setInputFiles({ name: "buyers-order.txt", mimeType: "text/plain", buffer: Buffer.from("Buyer's order") });
  await expect(dialog.locator(".cad-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.carAddons?.dealer === "Auto Mart").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: cancel and refund" }).click();
  await expect(page.getByText("Drafted \"Add-on cancellation and refund: Auto Mart\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("car_addons");
    const r = await T.run({ set: { requestedOn: "2099-01-05" }, add_addon: { kind: "gap", price: 800, months: 60 }, draft: "ag" }, ctx);
    return { ids: r.result.record.addons.map(x => x.id), drafted: r.result.drafted, bad: (await T.run({ update_addon: { id: "A9" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "car-addons").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ ids: ["A1", "A2", "A3"], drafted: "Attorney general complaint: Auto Mart add-ons", bad: "No add-on A9.", deadlines: [["cad-refund", "2099-02-04"]] });
});
