// Procedural history (#458): built from the docket, filings, court dates and service log, each step cited; steps
// with nothing filed behind them are marked; the same text goes into a motion and the agent tool returns it
const { test, expect, openApp } = require("./helpers");

test("the procedural history cites each step and marks the ones with no filing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1" });
    caseData.docketWatch = { url: "", kind: "", entries: [
      { key: "a", number: "1", date: "2025-03-03", text: "COMPLAINT against Bob Ray filed by Ann Lee." },
      { key: "b", number: "14", date: "2025-06-10", text: "MOTION to Compel Discovery filed by Ann Lee" }] };
    caseData.filings = [{ id: "f1", title: "Motion to Compel Discovery", filedAt: "2025-06-10", envelope: "9988" }];
    caseData.clerkCalendarEvents = [{ title: "Status conference", date: "2025-08-01", type: "Conference" }];
    caseData.service = [{ id: "s1", kind: "complaint", party: "Bob Ray", direction: "by-us", method: "personal", on: "2025-03-10" }];
    renderAll();
  });
  await page.locator("button.menu-item", { hasText: "Procedural history" }).evaluate(b => b.click());
  const dlg = page.locator("dialog[open] .ph-dialog");
  await expect(dlg.locator(".ph-steps li")).toHaveCount(4);
  await expect(dlg.locator(".ph-steps li").nth(0)).toContainText("On March 3, 2025: Complaint against Bob Ray filed by Ann Lee. (Doc. 1.)");
  await expect(dlg.locator(".ph-steps li").nth(2)).toContainText("(Doc. 14; Filed June 10, 2025, Envelope 9988.)");
  await expect(dlg.locator(".ph-steps li.is-missing")).toHaveCount(2);
  await expect(dlg.locator(".ph-warn")).toContainText("2 steps have nothing filed behind them yet");
  if (process.env.SHOT) await page.locator("dialog[open]").screenshot({ path: process.env.SHOT });
  await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();

  const tool = await page.evaluate(() => AgentTools.get("procedural_history").run({ cited_only: true }, {}));
  expect(tool.result).toContain("(Doc. 1.)");
  expect(tool.result).not.toContain("[add the filing");
  const html = await page.evaluate(() => ProceduralHistory.html(caseData, proceduralHistoryOpts({ esc })));
  expect(html).toContain("PROCEDURAL HISTORY");
  expect(html).toContain("[attach the return of service]");
});
