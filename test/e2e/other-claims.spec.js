// Bring in another party (#692, #693): a third-party complaint with the no-leave window and the leave motion, a
// cross-claim, the warnings, and the agent's third_party_or_cross_claim tool.
const { test, expect, openApp } = require("./helpers");

test("bring in another party: third-party, leave, cross-claim, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; });

  page.evaluate(() => { openOtherClaims(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Bring in another party" });
  await dialog.locator('[data-oc-new="kind"]').selectOption("third-party");
  await dialog.locator('[data-oc-new="against"]').fill("Beta Supply");
  await dialog.locator('[data-oc-new="basis"]').selectOption("solely-them");
  await dialog.locator("[data-oc-add]").click();
  await expect(dialog.locator(".oc-warn", { hasText: "defense to raise in the answer" })).toBeVisible();
  await dialog.locator('[data-oc="basis"]').selectOption("warranty");
  await dialog.locator('[data-oc="facts"]').fill("Beta sold the feed that made the pigs sick.");
  await dialog.locator('[data-oc="facts"]').dispatchEvent("change");
  await dialog.locator("[data-oc-answer]").fill("2020-01-01");
  await dialog.locator("[data-oc-answer]").dispatchEvent("change");
  await expect(dialog.locator(".oc-by")).toContainText("Jan 15, 2020");
  await expect(dialog.locator(".oc-warn", { hasText: "motion for leave" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft motion for leave" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => /Motion for leave: third-party complaint against Beta Supply/.test(d.title)));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByRole("button", { name: "Draft the third-party complaint" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Third-party complaint against Beta Supply"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Third-party complaint against Beta Supply").html)).toContain("under a warranty that was breached");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("third_party_or_cross_claim").run({ add: { kind: "cross-claim", against: "Someone New", basis: "contribution", facts: "They ran the farm." }, draft: "pleading" }, ctx);
  });
  expect(out.result.drafted.title).toBe("Cross-claim against Someone New");
  expect(out.result.claims[1].warnings.some(w => /isn't listed as a party/.test(w))).toBe(true);
});
