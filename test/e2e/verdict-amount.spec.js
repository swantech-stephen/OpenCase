// Verdict too high or too low (#747): fill from the damages table, enter the award, see the additur amount, add it to
// the motion for new trial, and the verdict_amount tool.
const { test, expect, openApp } = require("./helpers");

test("verdict amount: compare, ask, new trial ground, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    delete caseData.verdictAmount; delete caseData.reconsideration;
    caseData.partyRole = "Plaintiff";
    caseData.caseInfo = { ...(caseData.caseInfo || {}), jurisdiction: "GA" };
    caseData.damages = { lines: [{ id: "d1", category: "Repair and replacement", description: "Fence", amount: 400000, date: "2099-01-02", cite: "Exhibit 1, Pg 1" }], interest: { rate: 0, from: "", to: "" } };
  });

  page.evaluate(() => { openVerdictAmount(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Verdict too high or too low" });
  await dialog.getByRole("button", { name: "Fill from the damages table" }).click();
  const row = dialog.locator('[data-va="V1"]');
  await expect(row.locator('[data-va-f="proved"]')).toHaveValue("4000.00");
  await row.locator('[data-va-f="awarded"]').fill("1500");
  await row.locator('[data-va-f="awarded"]').dispatchEvent("change");
  await expect(dialog.locator(".va-sum")).toContainText("ask for additur to $4,000.00");
  await dialog.locator('[data-va-set="judgmentOn"]').fill("2099-04-01");
  await dialog.locator('[data-va-set="judgmentOn"]').dispatchEvent("change");
  await expect(dialog.locator(".va-due")).toContainText("Due 2099-05-01");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Add to the motion for new trial" }).click();
  await page.waitForFunction(() => (caseData.reconsideration?.motions || []).some(m => m.kind === "new-trial" && m.grounds.length === 1));
  await page.keyboard.press("Escape");

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const t = AgentTools.get("verdict_amount");
    const r = await t.run({ lines: [{ label: "Lost wages", awarded: 0, proved: 1200 }], draft: true }, ctx);
    const caseNow = JSON.stringify(caseData);
    caseData.caseInfo.jurisdiction = "US";
    const fed = await t.run({}, ctx);
    return { target: r.result.targetText, drafted: !!r.result.drafted && caseNow.includes("MOTION FOR ADDITUR"), fedAvailable: fed.result.available };
  });
  expect(out).toEqual({ target: "$5,200.00", drafted: true, fedAvailable: false });
});
