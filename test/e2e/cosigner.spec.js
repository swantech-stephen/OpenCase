// Co-signed a loan or lease (#982): account, payments, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("cosigner: account, payments, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openCosigner(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Co-signed a loan or lease" });
  await dialog.locator('select[data-csg="kind"]').selectOption("car");
  for (const [l, v] of [["Lender", "Big Bank"], ["Borrower", "Kim"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Status").selectOption("behind");
  await expect(dialog.getByLabel("Behind since")).toBeVisible();
  await expect(dialog.locator(".csg-warn")).toContainText("no co-signer release");
  await dialog.getByLabel("Payment date").fill("2099-03-01");
  await dialog.getByLabel("Payment amount ($)").fill("400");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(dialog.locator(".csg-total")).toContainText("$400.00");
  await dialog.getByLabel("Co-signer documents").setInputFiles({ name: "statement.txt", mimeType: "text/plain", buffer: Buffer.from("Past due") });
  await expect(dialog.locator(".csg-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.cosigner?.lender === "Big Bank").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: letter to the borrower" }).click();
  await expect(page.getByText('Drafted "Letter to Kim"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("cosigner");
    const r = await T.run({ set: { historyAskedOn: "2099-04-01" }, add_payment: { on: "2099-04-01", amount: "100" }, draft: "history" }, ctx);
    return { paid: r.result.analysis.paidByMe, drafted: r.result.drafted, bad: (await T.run({ set: { kind: "boat" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "cosigner").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ paid: 50000, drafted: "Payment history request: Big Bank", bad: "kind is one of student, car, personal, card, mortgage, lease, other.", deadlines: [["csg-history", "2099-05-01"]] });
});
