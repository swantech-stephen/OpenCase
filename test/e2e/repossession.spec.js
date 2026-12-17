// Car repossession (#804): figures, warnings, the not-peaceful note, letters and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("repossession: deficiency figures, warnings, letters, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openRepossession(); });
  const d = page.locator("dialog.app-dialog .repossession");
  const fill = async (k, v) => { await d.locator(`[data-rp="${k}"]`).fill(v); await d.locator(`[data-rp="${k}"]`).press("Tab"); };
  await fill("lender", "Fast Auto Credit");
  await fill("balanceAtRepo", "12000");
  await fill("repoExpenses", "800");
  await fill("salePrice", "5000");
  await fill("valuation", "11000");
  await fill("deficiencyClaimed", "9100");
  await d.locator('[data-rp="saleOn"]').fill("2026-02-20");
  await expect(d.locator(".rp-total")).toContainText("$7,800.00");
  await expect(d.locator(".rp-total")).toContainText("45% of value");
  await expect(d.locator(".rp-warn")).toContainText("No notice of the sale");
  await d.locator('[data-rp-flag="breachOfPeace"]').check();
  await expect(d.locator('[data-rp="breachNote"]')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-rp-letter="dispute"]').click();
  await expect(page.getByText('Drafted "Deficiency dispute to Fast Auto Credit"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const ok = await AgentTools.call("repossession", { set: { noticeOn: "2026-02-15" }, letter: "accounting" }, ctx);
    const bad = await AgentTools.call("repossession", { set: { saleKind: "garage" } }, ctx);
    return { noticeDays: ok.result.figures.noticeDays, drafted: ok.result.drafted, bad: JSON.stringify(bad) };
  });
  expect(r.noticeDays).toBe(5);
  expect(r.drafted).toBe("Deficiency explanation request to Fast Auto Credit");
  expect(r.bad).toMatch(/private, public or unknown/);
});
