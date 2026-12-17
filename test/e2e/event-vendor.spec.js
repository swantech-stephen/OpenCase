// Wedding or event vendor (#970): contract, payments, problem, refund to ask for, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("event vendor: contract, payments, refund, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openEventVendor(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Wedding or event vendor" });
  await dialog.getByLabel("Vendor", { exact: true }).fill("Snap Studio");
  await dialog.getByLabel("Vendor", { exact: true }).blur();
  await dialog.getByLabel("Service").selectOption("photo");
  await dialog.getByLabel("Event date").fill("2099-06-12");
  await dialog.getByLabel("Event date").blur();
  for (const [a, on, m] of [["1500", "2098-09-01", "card"], ["500", "2099-05-01", "app"]]) {
    await dialog.getByLabel("Payment amount").fill(a);
    await dialog.getByLabel("Paid on").fill(on);
    await dialog.getByLabel("Paid by").selectOption(m);
    await dialog.getByRole("button", { name: "Add payment" }).click();
  }
  await dialog.getByLabel("Problem").selectOption("noshow");
  await expect(dialog.locator(".evt-info")).toContainText("ask for $2,000.00");
  await expect(dialog.locator(".evt-warn")).toContainText("$500.00 was paid by app");
  await dialog.getByLabel("Event vendor documents").setInputFiles({ name: "contract.txt", mimeType: "text/plain", buffer: Buffer.from("Photography contract") });
  await expect(dialog.locator(".evt-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.eventVendor?.vendor === "Snap Studio").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: refund demand" }).click();
  await expect(page.getByText('Drafted "Refund demand: Snap Studio"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("event_vendor");
    const r = await T.run({ set: { demandSentOn: "2099-06-20" }, draft: "card" }, ctx);
    return { ask: r.result.analysis.ask, drafted: r.result.drafted, bad: (await T.run({ add_payment: { amount: "5", method: "gold" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "event-vendor").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ ask: 200000, drafted: "Card dispute statement: Snap Studio", bad: "method is one of card, debit, transfer, app, check, cash.", deadlines: [["evt-respond", "2099-07-04"]] });
});
