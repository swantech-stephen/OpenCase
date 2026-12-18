// Overdraft and bank fees (#1019): fees with flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("overdraft fees: no opt-in and repeat fees flagged, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openOverdraftFees(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Overdraft and bank fees" });
  await dialog.getByLabel("Bank", { exact: true }).fill("Big Bank"); await dialog.getByLabel("Bank", { exact: true }).blur();
  await dialog.getByLabel("Opted in to overdraft on debit card and ATM?").selectOption("no");
  const add = async (date, payee, amt, channel, type = "overdraft") => {
    await dialog.getByLabel("Fee date").fill(date);
    await dialog.getByLabel("Fee amount").fill("35");
    await dialog.locator("#odfType").selectOption(type);
    await dialog.locator("#odfChannel").selectOption(channel);
    await dialog.getByLabel("Payee").fill(payee);
    await dialog.getByLabel("Payment amount").fill(amt);
    await dialog.locator('[data-odf-act="fee"]').click();
  };
  await add("2026-11-03", "Cafe", "4.50", "debit");
  await add("2026-11-02", "Gym", "50", "ach", "nsf");
  await add("2026-11-06", "Gym", "50", "ach", "nsf");
  await expect(dialog.locator(".odf-list li").first()).toContainText("repeat fee");
  await expect(dialog.locator(".odf-list li").nth(1)).toContainText("no opt-in");
  await expect(dialog.locator(".odf-total")).toContainText("$105.00");
  await dialog.locator('[data-odf-id="F1"][data-odf-field="refunded"]').fill("35");
  await dialog.locator('[data-odf-id="F1"][data-odf-field="refunded"]').blur();
  await expect(dialog.locator(".odf-total")).toContainText("still owed $70.00");
  await dialog.getByLabel("Bank fee documents").setInputFiles({ name: "statement.txt", mimeType: "text/plain", buffer: Buffer.from("Statement") });
  await expect(dialog.locator(".odf-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.overdraftFees?.bank === "Big Bank").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: refund request" }).click();
  await expect(page.getByText("Drafted \"Fee refund request: Big Bank\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("overdraft_fees");
    const r = await T.run({ add_fee: { date: "2099-01-03", amount: 35, channel: "atm", merchant: "ATM", txnAmount: 20, statementOn: "2099-01-31" }, draft: "error" }, ctx);
    return { noOptIn: r.result.analysis.noOptIn, drafted: r.result.drafted, bad: (await T.run({ add_fee: { date: "2099-01-04", amount: 35, type: "late" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "overdraft-fees").map(e => e.id) };
  });
  expect(out).toEqual({ noOptIn: ["F4"], drafted: "Notice of error: Big Bank", bad: expect.stringMatching(/type is one of/), deadlines: ["odf-error-2099-04-01"] });
});
