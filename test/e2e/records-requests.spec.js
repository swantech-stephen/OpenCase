// Public records requests (#459): a suggestion from the chronology becomes a request, it's sent and tracked, and the
// records received are filed as evidence tagged with the request and shown in their chain of custody
const { test, expect, openApp } = require("./helpers");

test("request police records suggested by the chronology and file what comes back", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo.jurisdiction = "GA";
    caseData.timeline = [{ date: "2025-03-02", event: "Officer Diaz took incident report no. 25-1234 after the fence fell.", status: "Pending", servedBy: "PLAINTIFF" }];
    saveCaseState(); renderAll();
    openRecordsRequests();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Public records requests" });
  const idea = dlg.locator(".prq-ideas li", { hasText: "Police department" });
  await expect(idea).toContainText("Chronology 1");
  await idea.getByRole("button", { name: "Use" }).click();
  const form = dlg.locator(".prq-form");
  await expect(form.locator('[name="law"]')).toHaveValue("GA");
  await expect(form.locator('[name="reportNumbers"]')).toHaveValue("25-1234");
  await form.locator('[name="agency"]').fill("Atlanta Police Department");
  await form.getByRole("button", { name: "Add request" }).click();
  await expect(dlg.locator(".prq-ideas")).toHaveCount(0);
  const entry = dlg.locator(".prq-entry", { hasText: "PR1" });
  await expect(entry).toContainText("Not sent yet");

  await entry.getByRole("button", { name: "Sent today" }).click();
  await expect(dlg.locator(".prq-entry", { hasText: "PR1" })).toContainText("3 business days");
  expect(await page.evaluate(() => DeadlineRules.list(caseData).some(d => d.title === "Atlanta Police Department's reply to records request PR1"))).toBe(true);
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  // The agent sees the same request
  const tool = await page.evaluate(() => AgentTools.get("list_records_requests").run({}, {}));
  expect(tool.result.requests[0].agency).toBe("Atlanta Police Department");

  await dlg.locator(".prq-entry", { hasText: "PR1" }).locator(".prq-files").setInputFiles({ name: "incident-report.txt", mimeType: "text/plain", buffer: Buffer.from("INCIDENT REPORT 25-1234") });
  await page.waitForFunction(() => (caseData.recordsRequests[0].received || []).length === 1, null, { timeout: 20_000 });
  const filed = await page.evaluate(() => {
    const ex = CaseDocs.exhibits(caseData).find(x => x.recordsRequest);
    return { tags: CaseDocs.tagsOf ? CaseDocs.tagsOf(ex) : ex.tags, custody: Custody.events(caseData, ex).map(e => e.what) };
  });
  expect(JSON.stringify(filed.tags)).toContain("Records request PR1");
  expect(filed.custody).toContain("Received from a public agency (records request)");
});
