// Medical records paperwork (#646): a subpoena to a hospital gets the HIPAA panel; choose notice to the patient,
// watch the objection period, then draft the papers. The agent tool sees the same record.
const { test, expect, openApp } = require("./helpers");

test("a hospital subpoena: choose a HIPAA route, track notice and draft the papers", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1" });
    Subpoenas.add(caseData, { recipient: "First Bank", kind: "documents", items: "Statements" });
    Subpoenas.add(caseData, { recipient: "Northside Hospital", kind: "documents", items: "Emergency room records\nBilling records" });
    saveCaseState(); renderAll();
    openSubpoenas();
  });
  const sp = page.locator("dialog[open] .sp");
  await expect(sp.locator(".sp-entry").nth(0).locator(".mr-panel")).toHaveCount(0);
  const entry = sp.locator(".sp-entry").nth(1);
  await entry.locator(".mr-toggle").click();
  await expect(entry.locator(".mr-status")).toContainText("Choose how");
  await entry.locator("input[name=route][value=notice]").check();
  const body = entry.locator(".mr-body");
  await expect(body.locator("[name=noticeSentOn]")).toBeVisible();
  await body.locator("[name=patient]").fill("Bob Ray");
  const sent = await page.evaluate(() => new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10));
  await body.locator("[name=noticeSentOn]").fill(sent);
  await body.getByRole("button", { name: "Save" }).click();
  await expect(entry.locator(".mr-status")).toContainText("can object until");
  if (process.env.SHOT) await entry.screenshot({ path: process.env.SHOT });
  await entry.getByRole("button", { name: "Draft the papers" }).click();
  const types = await page.evaluate(() => caseData.drafts.map(d => d.type).sort());
  expect(types).toEqual(["custodian-certification", "hipaa-assurance", "hipaa-notice"]);
  const notice = await page.evaluate(() => caseData.drafts.find(d => d.type === "hipaa-notice").html);
  expect(notice).toContain("Bob Ray");
  expect(notice).toContain("Emergency room records");

  const list = await page.evaluate(async () => (await AgentTools.call("prepare_medical_records_request", {}, {})).result);
  expect(list.subpoenas.map(s => s.id)).toEqual(["SP2"]);
  const out = await page.evaluate(async () => (await AgentTools.call("prepare_medical_records_request", { subpoena: "SP2", route: "authorization", draft: true }, { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) })).result);
  expect(out.drafted).toEqual(["authorization", "certification"]);
  const auth = await page.evaluate(() => caseData.drafts.find(d => d.type === "hipaa-authorization").html);
  expect(await page.evaluate(h => MedicalRecords.missingElements(h), auth)).toEqual([]);
});
