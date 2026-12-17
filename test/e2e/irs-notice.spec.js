// IRS notice (#871): the notice, what it means, documents, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("irs notice: record, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openIrsNotice(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "IRS notice" });
  const set = async (k, v) => { const i = dialog.locator(`[data-irs="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-irs="notice"]').selectOption("CP2000");
  await set("noticeDate", "2099-03-02");
  await expect(dialog.locator(".irs-due", { hasText: "Respond by 2099-04-01 (about)" })).toBeVisible();
  await expect(dialog.locator(".irs-warn", { hasText: "not a bill" })).toBeVisible();
  await set("taxYear", "2098");
  await set("amount", "1,234.56");
  await expect(dialog.locator('[data-irs="amount"]')).toHaveValue("1234.56");
  await dialog.locator('[data-irs="agree"]').selectOption("part");
  await set("changed", "the 1099-K counted personal sales");
  await dialog.locator('.irs-add [data-new="what"]').fill("Receipts for items sold at a loss");
  await dialog.getByRole("button", { name: "Add document" }).click();
  await expect(dialog.locator(".irs-list", { hasText: "Receipts for items" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: response letter" }).click();
  await expect(page.getByText('Drafted "Response to IRS notice"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Response to IRS notice").html)).toContain("Receipts for items sold at a loss");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("irs_notice", { set: { notice: "LT11", noticeDate: "2099-05-01", amount: 900 }, add: ["Pay stubs"], draft: "cdp" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { amount: r.result.record.amount, cdp: r.result.dates.cdpBy, docs: r.result.record.docs.length, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-02" }).some(d => d.id === "irs-cdp") };
  });
  expect(out).toEqual({ amount: "$900.00", cdp: "2099-05-31", docs: 2, drafted: "Worksheet: collection due process hearing request (Form 12153)", dl: true });
});
