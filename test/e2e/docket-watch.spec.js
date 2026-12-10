// Docket watch (#218): link a CourtListener docket; the next check puts the new motion and order in Actions
// required with their response deadlines and on the clerk calendar, and a free RECAP PDF goes to clerk filings.
const { test, expect, openApp } = require("./helpers");

test("docket watch: new entries show in Actions required with deadlines, nobody uploads them", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; saveCaseState(); });

  page.evaluate(() => { openDocketWatch(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Docket watch" });
  await expect(dialog).toContainText("Uniform Superior Court Rule 6.2");
  await dialog.locator("#docketUrl").fill("https://www.courtlistener.com/docket/4242/doe-v-acme-rentals-llc/");
  await dialog.getByRole("button", { name: "Link and check" }).click();
  await expect(page.locator(".toast, .notification").filter({ hasText: "Docket linked: 1 existing entry recorded" }).first()).toBeVisible();
  await expect(page.locator("#actionItemsList .docket-actions")).toHaveCount(0);

  // A day later the case opens again: the check runs by itself
  await page.evaluate(() => { caseData.docketWatch.lastChecked = new Date(Date.now() - 25 * 3600e3).toISOString(); autoCheckDocket(); });
  const card = page.locator("#actionItemsList .docket-actions");
  await expect(card).toContainText("2 new docket entries");
  const motion = card.locator('[data-docket="cl-2"]');
  await expect(motion).toContainText("MOTION to Dismiss by Acme Rentals LLC");
  await expect(motion.locator(".action-due")).toHaveText("Response due Jan 8, 2027");
  await expect(card.locator('[data-docket="cl-3"] .action-due')).toHaveText("Response due Jan 15, 2027");

  const events = await page.evaluate(() => caseData.clerkCalendarEvents.filter(e => e.docketKey).map(e => [e.type, e.date]));
  expect(events.sort()).toEqual([["Deadline", "2027-01-08"], ["Deadline", "2027-01-15"], ["Filing Date", "2026-12-09"], ["Order", "2026-12-09"]]);

  await motion.getByRole("button", { name: "Add PDF to clerk filings" }).click();
  await expect(motion).toContainText("Added to clerk filings");
  expect(await page.evaluate(() => caseData.clerkDocs.map(d => d.name || d.fileName || d.sourceFile).join("|"))).toContain("Docket 12 - Motion to Dismiss.pdf");

  await card.getByRole("button", { name: "Mark all 2 reviewed" }).click();
  await expect(page.locator("#actionItemsList .docket-actions")).toHaveCount(0);
});
