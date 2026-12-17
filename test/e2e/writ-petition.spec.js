// The court won't act (#696): a motion left undecided, the request for a ruling first, then the petition; and the
// agent's writ_petition tool.
const { test, expect, openApp } = require("./helpers");

test("writ petition: request for a ruling, petition, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; delete caseData.writ; });

  page.evaluate(() => { openWritPetition(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "The court won't act" });
  await dialog.locator('[data-wp="what"]').fill("Plaintiff's motion to compel");
  await dialog.locator('[data-wp="what"]').dispatchEvent("change");
  await dialog.locator('[data-wp="pendingSince"]').fill("2025-01-02");
  await dialog.locator('[data-wp="pendingSince"]').dispatchEvent("change");
  await expect(dialog.locator(".wp-warn", { hasText: "28 U.S.C. § 476" })).toBeVisible();
  await expect(dialog.locator(".wp-warn", { hasText: "polite request for a ruling" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft a request for a ruling" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Request for a ruling"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Request for a ruling").html)).toContain("is fully briefed and ready for decision");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("writ_petition").run({ requestedOn: "2025-09-01", appeal: "no", draft: "petition" }, ctx);
  });
  expect(out.result.writ).toBe("mandamus");
  expect(out.result.forum.rule).toContain("Fed. R. App. P. 21");
  expect(out.result.drafted.title).toBe("Petition for a writ of mandamus");
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Petition for a writ of mandamus").html)).toContain("No appeal lies from this failure to act");
});
