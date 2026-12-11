// The chronology and discovery lists show the newest first under the add form, and a Sort menu changes the order
// on screen only (the stored order numbers the requests in generated documents).
const { test, expect, openApp } = require("./helpers");

test("newest first by default, add form on top, Sort by date and by number", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.timeline = [
      { date: "March 8, 2026", event: "Second fact.", status: "Pending", servedBy: "PLAINTIFF" },
      { date: "March 6, 2026", event: "First fact.", status: "Pending", servedBy: "PLAINTIFF" },
      { date: "", event: "Undated fact.", status: "Pending", servedBy: "PLAINTIFF" }
    ];
    caseData.interrogatories = [
      { id: newDiscoveryId(), text: "Interrogatory A.", number: 2, servedBy: "PLAINTIFF", response: "", status: "Pending" },
      { id: newDiscoveryId(), text: "Interrogatory B.", number: 1, servedBy: "PLAINTIFF", response: "", status: "Pending" }
    ];
    renderAll();
  });
  const events = page.locator("#timelineList .timeline-event");
  await expect(events).toHaveText(["Undated fact.", "First fact.", "Second fact."]);

  // Moving "up" on screen in newest-first order moves it later in the stored list
  await page.locator("#timelineList .timeline-item", { hasText: "First fact." }).getByRole("button", { name: "Move event up" }).click();
  await expect(events).toHaveText(["First fact.", "Undated fact.", "Second fact."]);
  expect(await page.evaluate(() => caseData.timeline.map(t => t.event))).toEqual(["Second fact.", "Undated fact.", "First fact."]);

  await page.locator("#timelineList .list-order-select").selectOption("date-asc");
  await expect(events).toHaveText(["First fact.", "Second fact.", "Undated fact."]);
  await expect(page.locator("#timelineList").getByRole("button", { name: "Move event up" })).toHaveCount(0);
  expect(await page.evaluate(() => caseData.timeline.map(t => t.event))).toEqual(["Second fact.", "Undated fact.", "First fact."]);

  // Discovery: the add form is above the list, newest first, then by number
  const rogs = page.locator(`#${await page.evaluate(() => DISCOVERY_SETS.interrogatories.containerId)}`);
  const addBox = await rogs.locator(".discovery-add-box").boundingBox();
  const firstItem = await rogs.locator(".discovery-text").first().boundingBox();
  expect(addBox.y).toBeLessThan(firstItem.y);
  await expect(rogs.locator(".discovery-text")).toHaveText(["Interrogatory B.", "Interrogatory A."]);
  await rogs.locator(".list-order-select").selectOption("number-desc");
  await expect(rogs.locator(".discovery-text")).toHaveText(["Interrogatory A.", "Interrogatory B."]);

  // The choice is kept after a reload
  await page.reload();
  await page.waitForFunction(() => typeof listOrderOf === "function");
  expect(await page.evaluate(() => [listOrderOf("timeline"), listOrderOf("interrogatories")])).toEqual(["date-asc", "number-desc"]);
});
