// Evidence → Import location history (issue #351): a phone Timeline export becomes an exhibit with a page per day,
// a ticked visit becomes a fact citing its page, the map shows the places, and a fact the history contradicts is
// flagged; the agent tool reads the same.
const { test, expect, openApp } = require("./helpers");

test("import location history, add a visit as a fact, and see a conflict on the map", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.timeline = [{ date: "2025-03-02", event: "I was home all day.", location: "33.749, -84.388", status: "Pending" }];
    saveCaseState(); renderAll();
  });
  const timeline = [
    { startTime: "2025-03-01T08:00:00.000-05:00", endTime: "2025-03-01T17:00:00.000-05:00", visit: { topCandidate: { placeLocation: { latLng: "33.7490°, -84.3880°" }, semanticType: "HOME" } } },
    { startTime: "2025-03-02T09:00:00.000-05:00", endTime: "2025-03-02T11:30:00.000-05:00", visit: { topCandidate: { placeLocation: { latLng: "33.9000°, -84.2000°" }, semanticType: "UNKNOWN" } } }
  ];
  await page.locator("summary", { hasText: /^Evidence$/ }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Import location history/ }).click();
  await (await chooser).setFiles({ name: "Timeline.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ semanticSegments: timeline })) });
  const box = page.locator(".location-import");
  await expect(box).toContainText("2 visits from 2025-03-01 to 2025-03-02");
  await expect(box.locator(".location-import-count")).toHaveText("2 visits in these dates.");
  await box.locator("[data-visit]").nth(1).check();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.locator(".toast-region").filter({ hasText: /Imported Exhibit 1: 2 visits, 1 added to the chronology\. 1 fact disagree/ }).first()).toBeVisible();

  const state = await page.evaluate(() => ({ pages: caseData.documents[0].pages.length, fact: caseData.timeline[1].event, kept: caseData.documents[0].locationHistory.visits.length }));
  expect(state).toEqual({ pages: 2, fact: "Location history puts the phone at 33.9, -84.2 (09:00–11:30). #[Exhibit 1, Pg 2]", kept: 2 });

  await page.evaluate(() => { openCaseMap(); });
  const map = page.locator("#caseMap");
  await expect(map.locator(".map-history-flags li")).toHaveCount(1);
  await expect(map.locator(".map-history-flags li")).toContainText(/Fact 1: the history that day shows 33\.9, -84\.2 \(09:00–11:30\), 2\d km from the fact's Location/);
  await expect(map.locator("path.leaflet-interactive")).not.toHaveCount(0);
  await map.getByRole("button", { name: "Close the map" }).click();

  const r = await page.evaluate(() => AgentTools.get("location_history").run({ action: "visits", from: "2025-03-01", to: "2025-03-01" }, { claimEdit() {}, fail: e => ({ error: e }) }));
  expect(r.result.visits).toEqual([{ key: "2025-03-01T08:00:00.000-05:00|33.749|-84.388", day: "2025-03-01", time: "08:00–17:00", place: "home", source: "Exhibit 1, Pg 1" }]);
});

test("the default range covers chronology dates written out, like Oct 12, 2025", async ({ page }) => {
  await openApp(page);
  const range = await page.evaluate(() => {
    caseData.timeline = [{ date: "Oct 12, 2025", event: "A" }, { date: "2025-11-01", event: "B" }];
    return locationDefaultRange();
  });
  expect(range).toEqual({ from: "2025-08-28", to: "2025-12-16" });
});
