// HOA dispute (#800): notices, the ledger, sections, the records and hearing letters, and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("hoa dispute: notices, ledger, letters, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openHoaDispute(); });
  const d = page.locator("dialog.app-dialog .hoa-dispute");
  await d.locator('[data-hoa="association"]').fill("Lakeview HOA");
  await d.locator('[data-hoa="association"]').press("Tab");
  await d.locator('[data-hoa="state"]').selectOption("FL");
  await d.locator('[data-hoa-n="on"]').fill("2099-03-01");
  await d.locator('[data-hoa-n="kind"]').selectOption("fine");
  await d.locator('[data-hoa-n="amount"]').fill("200");
  await d.locator('[data-hoa-add="notice"]').click();
  await expect(d.locator(".hoa-warn")).toContainText("fine has no hearing marked");
  await d.locator('[data-hoa-l="on"]').fill("2099-01-01");
  await d.locator('[data-hoa-l="amount"]').fill("450");
  await d.locator('[data-hoa-add="entry"]').click();
  await expect(d.locator(".hoa-total")).toContainText("balance $450.00");
  await d.locator('[data-hoa-s="section"]').fill("7.3");
  await d.locator('[data-hoa-s="says"]').fill("Trash cans out of sight from the street");
  await d.locator('[data-hoa-add="section"]').click();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-hoa-hearing="N1"]').click();
  await expect(page.getByText('Drafted "Hearing request to Lakeview HOA"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("hoa_dispute", { entry: { on: "2099-02-01", kind: "late-fee", amount: 25 }, draft: "records" }, ctx);
    const bad = await AgentTools.call("hoa_dispute", { draft: "hearing", noticeId: "N9" }, ctx);
    return { balance: ok.result.totals.balance, drafted: ok.result.drafted, bad: JSON.stringify(bad) };
  });
  expect(r.balance).toBe(47500);
  expect(r.drafted).toBe("Records request to Lakeview HOA");
  expect(r.bad).toMatch(/No notice N9/);
});
