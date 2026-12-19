// Customer chargebacks (#1088): add a dispute, fill it in, pick suggested evidence, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("chargebacks: dispute, suggested evidence, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openMerchantChargeback(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Customer chargebacks" });
  await expect(dialog.locator(".cb-warn")).toContainText("Add the dispute");
  await dialog.getByLabel("Business", { exact: true }).fill("Hill Farm Supply");
  await dialog.getByLabel("Business", { exact: true }).blur();
  await dialog.getByLabel("Customer name").fill("Kim Lee");
  await dialog.getByLabel("Amount disputed").fill("80");
  await dialog.getByLabel("Respond by date").fill("2099-03-30");
  await dialog.getByRole("button", { name: "Add dispute" }).click();
  await expect(dialog.locator(".cb-list")).toContainText("$80.00");
  await expect(dialog.locator(".cb-editor h4").first()).toHaveText("Kim Lee");
  await expect(dialog.locator(".cb-warn")).toContainText("proof of delivery");
  await dialog.getByLabel("Tracking number").fill("1Z999");
  await dialog.getByLabel("Tracking number").blur();
  await expect(dialog.locator(".cb-warn")).not.toContainText("proof of delivery decides");
  await dialog.getByLabel("Chargeback evidence").setInputFiles({ name: "UPS delivery photo.txt", mimeType: "text/plain", buffer: Buffer.from("delivered") });
  await expect(dialog.locator(".cb-evidence input:checked")).toHaveCount(1);
  await expect(dialog.locator(".cb-needs li.cb-met")).toHaveCount(1);
  await expect(dialog.locator(".cb-warn")).not.toContainText("no evidence picked");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the response" }).click();
  await expect(page.getByText('Drafted "Chargeback response: Kim Lee"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("merchant_chargeback");
    const r = await T.run({ add: { customer: "Pat", amount: 25, reason: "duplicate", respondBy: "2099-04-10" } }, ctx);
    const s = await T.run({ suggest: r.result.added }, ctx);
    return { added: r.result.added, needs: s.result.suggestion.needs.length, bad: (await T.run({ pick_evidence: { id: "D2", exhibits: ["nope"] } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "chargeback").map(e => e.id).sort() };
  });
  expect(out).toEqual({ added: "D2", needs: 2, bad: "Unknown exhibit nope. Use suggest to see exhibit uids.", ids: ["cb-respond-D1", "cb-respond-D2"] });
});
