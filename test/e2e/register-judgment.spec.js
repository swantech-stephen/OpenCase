// Register a judgment elsewhere (#727): route, names and addresses, the Georgia waiting period, the checklist, the
// drafts, the hand-off to Collect a judgment, and the register_judgment tool.
const { test, expect, openApp } = require("./helpers");

test("register a judgment: route, wait, checklist, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { delete caseData.registerJudgment; caseData.judgment = { amount: 1250000, enteredOn: "2099-02-01", against: "Pat Debtor", payments: [], steps: {} }; });

  page.evaluate(() => { openRegisterJudgment(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Register a judgment elsewhere" });
  await expect(dialog.locator('[data-rj="amount"]')).toHaveValue("12500.00");
  await expect(dialog.locator('[data-rj="debtorName"]')).toHaveValue("Pat Debtor");
  await dialog.locator('[data-rj="intoLaw"]').selectOption("GA");
  for (const [k, v] of [["into", "Superior Court of Fulton County"], ["debtorAddress", "1 Main St"], ["creditorName", "Sam Creditor"], ["creditorAddress", "2 Oak Ave"], ["filedOn", "2099-04-01"]]) {
    await dialog.locator(`[data-rj="${k}"]`).fill(v);
    await dialog.locator(`[data-rj="${k}"]`).dispatchEvent("change");
  }
  await expect(dialog.locator(".rj-clocks")).toContainText("2099-05-01");
  await dialog.locator('[data-rj-check="copy"]').check();
  await expect(dialog.locator('[data-rj-check="copy"]')).toBeChecked();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the affidavit and notice" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Notice of filing foreign judgment"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Affidavit for filing a foreign judgment").html)).toContain("Pat Debtor, 1 Main St");

  await dialog.locator('[data-rj="outcome"]').selectOption("registered");
  await dialog.getByRole("button", { name: "Open Collect a judgment" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Collect a judgment" }).first()).toBeVisible();

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("register_judgment").run({ route: "federal", orderedOn: "2099-02-10", draft: true }, ctx);
    return { on: r.result.dates.canRegisterOn, drafted: r.result.drafted.title };
  });
  expect(out).toEqual({ on: "2099-02-10", drafted: "Request to register judgment in another district" });
});
