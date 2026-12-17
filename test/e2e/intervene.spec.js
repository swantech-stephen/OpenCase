// Ask to join a case (#684): the warnings, switching basis, the motion with the attached pleading, and the agent's
// intervene tool.
const { test, expect, openApp } = require("./helpers");

test("ask to join a case: warnings, motion, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openIntervene(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Ask to join a case" });
  await expect(dialog.locator(".iv-warn", { hasText: "Name who is asking" })).toBeVisible();
  await dialog.locator('[data-iv="movant"]').fill("Acme Lenders");
  await dialog.locator('[data-iv="movant"]').dispatchEvent("change");
  await dialog.locator('input[name="iv-kind"][value="right"]').check();
  await expect(dialog.locator('[data-iv="common"]')).toHaveCount(0);
  for (const [k, v] of [["interest", "Acme holds a deed to secure debt on the farm."], ["impairment", "Quieting title would erase the lien."], ["inadequacy", "Neither party has a reason to protect the lender."], ["pleading", "Answer in intervention\nAcme answers the complaint."]]) {
    await dialog.locator(`[data-iv="${k}"]`).fill(v);
    await dialog.locator(`[data-iv="${k}"]`).dispatchEvent("change");
  }
  await dialog.locator('[data-iv="stage"]').selectOption("Trial");
  await expect(dialog.locator(".iv-warn", { hasText: "rarely allowed" })).toBeVisible();
  await expect(dialog.locator(".iv-warn", { hasText: "presume" })).toHaveCount(0);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to intervene"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to intervene").html);
  expect(html).toContain("EXHIBIT A: PROPOSED PLEADING");
  expect(html).toContain("Quieting title would erase the lien.");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("intervene").run({ kind: "permission", common: "Who holds title to the farm." }, ctx);
  });
  expect(out.result.kind).toBe("permission");
  expect(out.result.warnings.some(w => /rarely allowed/.test(w))).toBe(true);
});
