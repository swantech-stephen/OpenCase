// Keep the case moving (#672): the five-year warning from the last order, the status report, the renewal window
// after a dismissal, and the agent's case_activity tool.
const { test, expect, openApp } = require("./helpers");

test("case activity: dormant warning, status report and renewal", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  const dormantOn = await page.evaluate(() => {
    caseData.caseInfo.jurisdiction = "GA";
    const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 5); d.setUTCDate(d.getUTCDate() + 60);
    const order = d.toISOString().slice(0, 10);
    caseData.rulings = [];
    caseData.docketWatch = { entries: [{ date: "2019-01-02", text: "COMPLAINT filed" }, { date: order, text: "ORDER granting extension" }] };
    return CaseActivity.status(caseData, { law: "GA" }).dormantOn;
  });
  expect(dormantOn).toBeTruthy();

  page.evaluate(() => { openCaseActivity(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Keep the case moving" });
  await expect(dialog.locator(".ca-warnings")).toContainText("automatic dismissal");
  await expect(dialog.locator(".ca-warnings")).toContainText("9-2-60(b)");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.locator("[data-ca-plans]").fill("Plaintiff will notice the defendant's deposition next month.");
  await dialog.getByRole("button", { name: "Draft status report" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Status report"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Status report").html)).toContain("notice the defendant's deposition");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  await dialog.locator(".ca-dismissed summary").click();
  const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
  await dialog.locator('[data-ca="dismissedOn"]').fill(today);
  await dialog.locator('[data-ca="dismissedOn"]').dispatchEvent("change");
  await expect(dialog.locator(".ca-dismissed")).toContainText("Renew by");
  await dialog.getByRole("button", { name: "Draft renewed complaint" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Renewed complaint"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Renewed complaint").html)).toContain("9-2-61");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("case_activity").run({}, ctx);
  });
  expect(out.result.renewalBy).toBeTruthy();
});
