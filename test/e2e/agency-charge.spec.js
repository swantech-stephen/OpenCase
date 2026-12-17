// Job discrimination charge (#780): add an act, see the deadline, draft the statement, and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("job discrimination charge: acts, deadlines, the statement and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openAgencyCharge(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Job discrimination" });
  await dialog.locator('[data-ac="employer"]').fill("Hollow Mills");
  await dialog.locator('[data-ac="employer"]').dispatchEvent("change");
  await dialog.locator('[data-ac-basis="retaliation"]').check();
  const recent = await page.evaluate(() => new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10));
  await dialog.locator('[data-ac-new="on"]').fill(recent);
  await dialog.locator('[data-ac-new="what"]').fill("Moved to night shift after I complained");
  await dialog.locator("[data-ac-add]").click();
  await expect(dialog.locator(".ac-acts li")).toHaveCount(1);
  await expect(dialog.locator(".ac-acts li")).toContainText("in time until");
  await expect(dialog.locator(".ac-warn")).toContainText("File the charge by");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator('[data-ac-draft="statement"]').click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Statement for the discrimination charge"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Statement for the discrimination charge").html);
  expect(html).toContain("Hollow Mills");
  expect(html).toContain("in retaliation");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => (await AgentTools.call("discrimination_charge", { rightToSueOn: "2026-12-01" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.deadlines.suitDue).toBe("2027-03-01");
  expect(out.acts.length).toBe(1);
});
