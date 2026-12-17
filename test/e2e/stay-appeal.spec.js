// Stay during appeal (#683): the judgment from collection, the automatic pause, the bond estimate, the motion,
// the creditor's side, and the agent's stay_pending_appeal tool.
const { test, expect, openApp } = require("./helpers");

test("stay during appeal: dates, bond and motions", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; caseData.partyRole = "defendant"; caseData.judgment = { amount: 1000000, costs: 50000, enteredOn: "2027-03-01", rate: 4 }; });

  page.evaluate(() => { openStayAppeal(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Stay during appeal" });
  await expect(dialog.locator('[data-sa="amount"]')).toHaveValue("10000.00");
  await expect(dialog.locator(".sa-due")).toContainText("Mar 31, 2027");
  await expect(dialog.locator(".sa-total")).toContainText("$11,100.00");
  await dialog.locator('[data-sa="months"]').fill("12");
  await dialog.locator('[data-sa="months"]').dispatchEvent("change");
  await expect(dialog.locator(".sa-total")).toContainText("$10,900.00");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft motion to stay" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to stay pending appeal"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to stay pending appeal").html)).toContain("supersedeas bond of $10,900.00");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.locator('input[name="sa-security"][value="none"]').check();
  await expect(dialog.locator(".sa-warn", { hasText: "without a bond is the exception" })).toBeVisible();
  await dialog.locator('input[name="sa-side"][value="creditor"]').check();
  await expect(dialog.getByRole("button", { name: "Draft motion to require a bond" })).toBeVisible();

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("stay_pending_appeal").run({ side: "debtor", amount: "5,000" }, ctx);
  });
  expect(out.result.bond.judgment).toBe("$5,000.00");
  expect(out.result.autoStayEnds).toBe("2027-03-31");
});
