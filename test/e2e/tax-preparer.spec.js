// Tax preparer problems (#1033): preparer, returns with flags, notices, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("tax preparer: diverted refund, fees, notice, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openTaxPreparer(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Tax preparer problems" });
  const soon = await page.evaluate(() => new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
  await dialog.locator('[data-tpr-top="name"]').fill("Quick Tax");
  await dialog.locator('[data-tpr-top="name"]').press("Tab");
  await dialog.getByLabel("Tax year").fill("2025");
  await dialog.getByLabel("Fee", { exact: true }).fill("450");
  await dialog.getByLabel("Fee", { exact: true }).press("Enter");
  await expect(dialog.locator(".tpr-list").first()).toContainText("R1 Tax year 2025, fee $450.00");
  await expect(dialog.locator(".tpr-warn")).toContainText("must sign the return");
  await dialog.locator('[data-tpr-id="R1"][data-tpr-field="account"]').selectOption("other");
  await expect(dialog.locator(".tpr-list").first()).toContainText("refund not to you");
  await dialog.locator('[data-tpr-id="R1"][data-tpr-field="transfer"]').check();
  await expect(dialog.locator(".tpr-list").first()).toContainText("fees taken");
  await dialog.getByLabel("Notice number").fill("CP2000");
  await dialog.locator("#tprRespond").fill(soon);
  await dialog.locator(".tpr-add").nth(1).getByRole("button", { name: "Add" }).click();
  await expect(dialog.locator(".tpr-list").nth(1)).toContainText("N1 IRS CP2000");
  await expect(dialog.locator(".tpr-list").nth(1)).toContainText("respond soon");
  await dialog.getByLabel("Tax preparer documents").setInputFiles({ name: "return.txt", mimeType: "text/plain", buffer: Buffer.from("return") });
  await expect(dialog.locator(".tpr-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.taxPreparer).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: IRS complaint" }).click();
  await expect(page.getByText("Drafted \"IRS preparer complaint (Forms 14157, 14157-A)\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("tax_preparer");
    const r = await T.run({ update_return: { id: "R1", promised: "3000", received: "1000" }, draft: "demand" }, ctx);
    return { short: r.result.analysis.short, drafted: r.result.drafted, bad: (await T.run({ add_return: { year: "25" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "tax-preparer").map(e => e.id) };
  });
  expect(out).toEqual({ short: 200000, drafted: "Tax preparer demand", bad: expect.stringMatching(/tax year/), deadlines: ["tpr-N1-respond"] });
});
