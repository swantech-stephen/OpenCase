// The case workspace in tabs (one section group at a time), kept per browser; jumps switch to the right tab
const { test, expect, openApp } = require("./helpers");

test("workspace tabs show one group of sections, remember the choice, and jumps switch tabs", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    const data = createEmptyCase();
    data.timeline = [{ date: "Mar 3, 2026", event: "Defendant paid the invoice.", status: "Pending" }];
    data.documentRequests = [{ id: newDiscoveryId(), text: "Produce all invoices.", response: "", servedBy: "DEFENDANT", status: "Pending" }];
    await idbKeyval.set(caseStorageKey, { caseData: data });
    localStorage.removeItem(WORKSPACE_TAB_KEY);
  });
  await openApp(page);

  const tabs = page.locator("#workspaceTabs [role=tab]");
  await expect(tabs).toHaveText(["Overview", "Chronology 1", "Claims & relief", "Discovery 1", "Court & clerk", "All"]);
  await expect(page.locator('#workspaceTabs [aria-selected="true"]')).toHaveText("Overview");
  await expect(page.locator("#caseInfoContainer")).toBeVisible();
  await expect(page.locator("#timelineList")).toBeHidden();
  await expect(page.locator("#documentRequestsList")).toBeHidden();

  await tabs.filter({ hasText: "Discovery" }).click();
  await expect(page.locator("#documentRequestsList")).toBeVisible();
  await expect(page.locator("#caseInfoContainer")).toBeHidden();
  // Arrow keys move between tabs
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator('#workspaceTabs [aria-selected="true"]')).toHaveText(/^Claims/);
  await expect(page.locator("#countsList")).toBeVisible();

  // A jump to a fact on a hidden tab switches to it
  await page.evaluate(() => goToTimelineEvent(0));
  await expect(page.locator('#workspaceTabs [aria-selected="true"]')).toHaveText(/^Chronology/);
  await expect(page.locator("#timelineList .timeline-item").first()).toBeVisible();

  // Remembered after a reload; All shows everything
  await openApp(page);
  await expect(page.locator('#workspaceTabs [aria-selected="true"]')).toHaveText(/^Chronology/);
  await page.locator("#workspaceTabs [data-tab=all]").click();
  for (const id of ["#caseInfoContainer", "#timelineList", "#countsList", "#documentRequestsList", "#clerkCalendarList"]) await expect(page.locator(id)).toBeVisible();
});
