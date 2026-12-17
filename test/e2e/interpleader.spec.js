// Money several people claim (#698): the fund and claimants, the statutory-interpleader check, the complaint, and the
// agent's interpleader tool drafting a claimant's answer.
const { test, expect, openApp } = require("./helpers");

test("interpleader: claimants, warnings, drafts, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; delete caseData.interpleader; });

  page.evaluate(() => { openInterpleader(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Money several people claim" });
  await dialog.locator('[data-ip="fund"]').fill("life insurance proceeds on policy 123");
  await dialog.locator('[data-ip="fund"]').dispatchEvent("change");
  await dialog.locator('[data-ip="amount"]').fill("50000");
  await dialog.locator('[data-ip="amount"]').dispatchEvent("change");
  for (const [name, st, amt, basis] of [["Ann Lee", "GA", "50000", "named beneficiary"], ["Bo Lee", "FL", "25000", "beneficiary change was forged"]]) {
    await dialog.locator('[data-ip-new="name"]').fill(name);
    await dialog.locator('[data-ip-new="state"]').fill(st);
    await dialog.locator('[data-ip-new="amount"]').fill(amt);
    await dialog.locator('[data-ip-new="basis"]').fill(basis);
    await dialog.locator("[data-ip-add]").click();
  }
  await expect(dialog.locator(".ip-claimants li")).toHaveCount(2);
  await expect(dialog.locator(".ip-warn", { hasText: "fits statutory interpleader" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the complaint" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Complaint in interpleader"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Complaint in interpleader").html)).toContain("Defendant Bo Lee, a citizen of FL");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("interpleader").run({ role: "claimant", addClaimants: [{ name: "Cam Diaz", me: true, basis: "I am the contingent beneficiary" }], draft: "answer" }, ctx);
  });
  expect(out.result.claimants.length).toBe(3);
  expect(out.result.drafted.title).toBe("Answer and claim to the interpleaded fund");
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Answer and claim to the interpleaded fund").html)).toContain("I am the contingent beneficiary");
});
