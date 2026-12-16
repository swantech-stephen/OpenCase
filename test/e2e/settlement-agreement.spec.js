// Settlement agreement (#523): accepted offer → agreement drafted → dates in the End the case checklist; check theirs
const { test, expect, openApp } = require("./helpers");

test("draft the agreement from the latest offer and check theirs", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Jane Roe"; caseData.caseInfo.defendant = "Acme Roofing, LLC";
    Settlement.addOffer(caseData, { date: "2026-02-01", from: "them", amount: "$5,000", terms: "Mutual release" });
    renderAll(); openSettlement();
  });
  await page.locator("dialog[open]").getByRole("button", { name: "Settlement agreement" }).click();
  const dlg = page.locator("dialog.app-dialog", { hasText: "Write ours" });
  await expect(dlg.locator("[name=amount]")).toHaveValue("$5,000.00");
  await expect(dlg.locator("[name=payer]")).toHaveValue("Acme Roofing, LLC");
  await dlg.locator("[name=payBy]").fill("2026-03-02");
  await page.screenshot({ path: info.outputPath("agreement-write.png") });
  await dlg.getByRole("button", { name: "Draft the agreement" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "settlement-agreement");
  const dates = await page.evaluate(() => { const c = EndCase.checklist(caseData); return [c.find(i => i.key === "payment").due, c.find(i => i.key === "dismissal").due]; });
  expect(dates).toEqual(["2026-03-02", "2026-03-07"]);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  await page.evaluate(() => openSettlementAgreement());
  const d2 = page.locator("dialog.app-dialog", { hasText: "Check theirs" });
  await d2.getByRole("tab", { name: "Check theirs" }).click();
  await d2.locator(".sa-theirs").fill("Plaintiff releases Defendant from all claims, known or unknown. This release is effective upon execution. Defendant shall pay the sum of $5,000. Plaintiff shall indemnify Defendant.");
  await d2.getByRole("button", { name: "Check it" }).click();
  await expect(d2.locator(".sa-flag-list li")).toHaveCount(5);
  await page.screenshot({ path: info.outputPath("agreement-check.png") });
  const r = await page.evaluate(async () => AgentTools.get("check_settlement_agreement").run({ text: "Defendant shall pay $1. Plaintiff shall hold Defendant harmless." }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.flags.map(f => f.id)).toContain("indemnity");
});
