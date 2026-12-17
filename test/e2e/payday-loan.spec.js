// Payday or title loan (#930): APR, the stop-payment day, the log, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("payday loan: APR, stop-by day, bounced pulls, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openPaydayLoan(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Payday or title loan" });
  await dialog.getByLabel("Lender", { exact: true }).fill("QuickCash");
  await dialog.getByLabel("Borrowed ($)").fill("500");
  await dialog.getByLabel("Fee each term ($)").fill("75");
  await dialog.getByLabel("Days until due").fill("14");
  await dialog.getByLabel("Times rolled over").fill("3");
  await dialog.getByLabel("Next pull scheduled").fill("2099-12-28");
  await expect(dialog.locator(".pdl-apr")).toContainText("391%");
  // Mon Dec 28 2099: Christmas (Fri 25) and the weekend don't count
  await expect(dialog.locator(".pdl-due")).toContainText("2099-12-22");
  await expect(dialog.getByLabel("Lender", { exact: true })).toHaveValue("QuickCash");
  await dialog.getByLabel(/on active duty/).check();
  await expect(dialog.locator(".pdl-warn")).toContainText("Military Lending Act");
  for (const d of ["2099-11-01", "2099-11-03"]) {
    await dialog.getByLabel("Entry date").fill(d);
    await dialog.getByLabel("Entry type").selectOption("failed");
    await dialog.getByRole("button", { name: "Add to log" }).click();
  }
  await expect(dialog.locator(".pdl-list li")).toHaveCount(2);
  await expect(dialog.locator(".pdl-warn")).toContainText("2 pulls in a row");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: stop payment (bank)" }).click();
  await expect(page.getByText('Drafted "Stop-payment request to my bank"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("payday_loan", { set: { kind: "title" }, add_log: [{ date: "2099-11-10", type: "payment", amount: 100 }], draft: "revoke" }, ctx);
    return { paid: r.result.totals.paid, stopBy: r.result.stopBy, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-12-01" }).some(x => x.id === "pdl-stop") };
  });
  expect(out).toEqual({ paid: 10000, stopBy: "2099-12-22", drafted: "Revocation of permission to withdraw from my account", dl: true });
});
