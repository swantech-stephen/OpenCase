// Deadlines calendar export and court-day due dates (issue #96)
const { test, expect, openApp } = require("./helpers");

test("a response due on a weekend shows the moved date, and the calendar export includes it", async ({ page }) => {
  await openApp(page);
  // Served June 4, 2026 + 30 days = Saturday, July 4: due Monday, July 6
  await page.evaluate(() => {
    startEmptyCase();
    caseData.caseInfo.plaintiff = "Jack";
    caseData.caseInfo.defendant = "Giant";
    caseData.interrogatories = [{ id: "r1", text: "State where the beans came from.", servedBy: caseData.partyRole === "PLAINTIFF" ? "DEFENDANT" : "PLAINTIFF", status: "Pending", response: "", servedOn: "2026-06-04" }];
    caseData.clerkCalendarEvents = [{ title: "Motion hearing", date: "2026-07-15", time: "09:30", type: "Hearing", notes: "" }];
    renderAllNow();
  });
  await expect(page.locator("body")).toContainText("moved from Jul 4, 2026, a Saturday");

  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportCaseCalendar())]);
  expect(download.suggestedFilename()).toMatch(/^opencase-calendar-\d{4}-\d{2}-\d{2}\.ics$/);
  const ics = require("fs").readFileSync(await download.path(), "utf8");
  expect(ics).toContain("DTSTART;VALUE=DATE:20260706");
  expect(ics).toContain("SUMMARY:Response due: 1 interrogatory");
  expect(ics).toContain("DTSTART:20260715T093000");
  await expect(page.locator("body")).toContainText("Exported 1 response deadline and 1 clerk calendar date");
});
