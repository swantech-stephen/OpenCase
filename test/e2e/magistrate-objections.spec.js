// Magistrate judge's recommendation (#709): the 14-day deadline, specific objections, the drafted objections, and the
// agent's magistrate_objections tool putting the response deadline on Deadlines.
const { test, expect, openApp } = require("./helpers");

test("magistrate objections: deadline, findings, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; delete caseData.magistrateRR; });

  page.evaluate(() => { openMagistrateObjections(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Magistrate judge's recommendation" });
  await dialog.locator('[data-mo="title"]').fill("Defendant's motion to dismiss");
  await dialog.locator('[data-mo="title"]').dispatchEvent("change");
  await dialog.locator('[data-mo="servedOn"]').fill("2027-03-01");
  await dialog.locator('[data-mo="servedOn"]').dispatchEvent("change");
  await expect(dialog.locator(".mo-due", { hasText: "Objections due 2027-03-15" })).toBeVisible();
  await dialog.locator("[data-mo-new]").fill("Plaintiff did not exhaust administrative remedies.");
  await dialog.locator("[data-mo-add]").click();
  await expect(dialog.locator(".mo-warn", { hasText: "1 objection has no reason" })).toBeVisible();
  await dialog.locator('[data-mo-f="why"]').fill("The EEOC issued a right-to-sue letter on May 1.");
  await dialog.locator('[data-mo-f="why"]').dispatchEvent("change");
  await dialog.locator('[data-mo-f="cites"]').fill("Ex. 4 at 2");
  await dialog.locator('[data-mo-f="cites"]').dispatchEvent("change");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the objections" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Objections to the report and recommendation"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Objections to the report and recommendation").html)).toContain("See Ex. 4 at 2.");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("magistrate_objections").run({ objectionsFiledOn: "2027-03-12", theirObjectionsServedOn: "2027-03-15" }, ctx);
    const list = DeadlineRules.list(caseData, { now: "2027-03-16" });
    return { r, obj: list.find(e => e.id === "rr-objections")?.done, resp: list.find(e => e.id === "rr-response")?.due };
  });
  expect(out.r.result.findings.length).toBe(1);
  expect(out.obj).toBe(true);
  expect(out.resp).toBe("2027-03-29");
});
