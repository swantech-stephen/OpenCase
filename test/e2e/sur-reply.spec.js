// New points in their reply (#711): compare their motion with their reply, answer what's new, draft the motion for
// leave and the sur-reply, and the sur_reply tool's notice of supplemental authority.
const { test, expect, openApp } = require("./helpers");

const MOTION = `Defendant moves to dismiss the complaint for failure to state a claim. The complaint does not allege facts showing that the contract was breached, because the delivery schedule was never agreed in writing. The emails attached as Exhibit 1 show only negotiations about the delivery schedule.

Plaintiff's claim for fraud also fails because it is not pleaded with particularity, and the complaint never identifies who said what and when about the delivery schedule.`;
const REPLY = `Plaintiff's response repeats the complaint but does not cure the failure to allege the delivery schedule was agreed in writing.

For the first time, Defendant notes the statute of limitations expired before filing; the limitations period ran in March, two years after the alleged misrepresentation, and the discovery rule cannot toll it here.

The affidavit of the warehouse manager, attached as Exhibit 9, confirms that no shipment left the dock in January, so damages are speculative and unrecoverable.`;

test("sur-reply: find new points, answer, draft; supplemental authority via the tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { delete caseData.surReply; delete caseData.appeal; });

  page.evaluate(() => { openSurReply(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "New points in their reply" });
  await dialog.locator(".sr-paste summary").click();
  await dialog.locator('[data-sr-paste="motion"]').fill(MOTION);
  await dialog.locator('[data-sr-paste="reply"]').fill(REPLY);
  await dialog.locator("[data-sr-find]").click();
  await expect(dialog.locator(".sr-point.is-kept", { hasText: "Exhibit 9" })).toBeVisible();
  const lim = dialog.locator(".sr-point", { hasText: "statute of limitations" });
  await expect(lim).toBeVisible();
  await expect(dialog.locator(".sr-point", { hasText: "repeats the complaint" })).toHaveCount(0);
  await lim.locator("[data-sr-keep]").check();
  await lim.locator("[data-sr-answer]").fill("Limitations was not raised in the motion; the claim accrued in June.");
  await lim.locator("[data-sr-answer]").dispatchEvent("change");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft motion for leave and sur-reply" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Proposed sur-reply"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Proposed sur-reply").html)).toContain("accrued in June");
  expect(await page.evaluate(() => caseData.drafts.some(d => d.title === "Motion for leave to file a sur-reply"))).toBe(true);
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("sur_reply").run({ addAuthority: { cite: "Smith v. Jones, 999 F.4th 1 (11th Cir. 2026)", pages: "Response at 6", reason: "It holds the discovery rule tolls fraud claims." }, draft: "notice" }, ctx);
    return { drafted: r.result.drafted && r.result.drafted.title, html: caseData.drafts.find(d => d.title === "Notice of supplemental authority")?.html || "" };
  });
  expect(out.drafted).toBe("Notice of supplemental authority");
  expect(out.html).toContain("Smith v. Jones");
});
