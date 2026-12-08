// Chronology story export for God's Eye View (issue #83)
const { test, expect, openApp, readFixture } = require("./helpers");

test("a chronology event's Location goes into the exported story", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async legacy => { await idbKeyval.set(caseStorageKey, { caseData: legacy }); }, readFixture("legacy-case.json"));
  await openApp(page);

  // Without any place, the export explains what to add
  await page.evaluate(() => exportGodsEyeStory());
  await expect(page.locator("body")).toContainText("No event has a place yet");

  await page.click('#timelineList .timeline-item[data-timeline-index="0"] button[title="Edit"]');
  await page.fill("#edit-tl-location", "https://www.google.com/maps/@33.749,-84.388,15z");
  await page.click("#timelineList .is-editing .btn-primary");
  await expect(page.locator("#timelineList .timeline-location")).toHaveText("Location: 33.749, -84.388");

  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportGodsEyeStory())]);
  const story = JSON.parse(require("fs").readFileSync(await download.path(), "utf8"));
  expect(story.version).toBe(7);
  expect(story.scenes[0].title).toBe("Legacy Plaintiff v. Old Defendant");
  expect(story.scenes[0].shots).toHaveLength(1);
  expect(story.scenes[0].shots[0]).toMatchObject({ title: "2026-01-05 — Lease signed, roof leak, answer, rogs", camera: { lat: 33.749, lon: -84.388 } });

  // The Location is kept when the event is edited again without touching it, and after a reload
  await page.click('#timelineList .timeline-item[data-timeline-index="0"] button[title="Edit"]');
  await page.click("#timelineList .is-editing .btn-primary");
  expect(await page.evaluate(() => caseData.timeline[0].location)).toBe("https://www.google.com/maps/@33.749,-84.388,15z");
  await page.waitForTimeout(1000); // the browser copy is saved shortly after a change
  await openApp(page);
  expect(await page.evaluate(() => caseData.timeline[0].location)).toBe("https://www.google.com/maps/@33.749,-84.388,15z");
});
