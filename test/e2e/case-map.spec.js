// Case → Map (issue #215): geotagged photos and located facts in date order, linked to their facts, with a
// distance between two pins and a photo flagged for being far from the fact that cites it
const { test, expect, openApp } = require("./helpers");

test("geotagged photos show on the map in order, linked to their facts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const photo = (id, lat, lon, dateTaken) => ({ id, category: "evidence", description: `${id}: photo`, pages: [{ rawText: "" }], metadata: [{ fields: { dateTaken, gps: { latitude: lat, longitude: lon } } }] });
    caseData.timeline = [
      { date: "2026-03-05", event: "Water damage photographed in the kitchen #[Exhibit 2]" },
      { date: "2026-03-01", event: "Landlord visited the unit", location: "33.7490, -84.3880" },
      { date: "2026-03-03", event: "Leak reported #[Exhibit 1]", location: "33.7490, -84.3880" }
    ];
    caseData.documents = [photo("Exhibit 1", 33.80, -84.40, "2026-03-03T10:00:00-05:00"), photo("Exhibit 2", 33.7491, -84.3881, "2026-03-05T09:00:00-05:00")];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openCaseMap(); });
  const map = page.locator("#caseMap");
  await expect(map.locator(".leaflet-marker-icon.map-pin")).toHaveCount(5);
  await expect(map.locator(".map-list-item strong")).toHaveText(["Fact 2", "Fact 3", "Exhibit 1", "Fact 1", "Exhibit 2"]);
  await expect(map.locator(".map-flags li")).toHaveCount(1);
  await expect(map.locator(".map-flags li")).toContainText(/Exhibit 1, cited in Fact 3: taken 5\.\d km .* from the fact's location/);

  // Distance between two pins
  await map.locator(".map-pin", { hasText: "2" }).first().click();   // Fact 3
  await map.locator(".map-pin", { hasText: "3" }).first().click();   // Exhibit 1
  await expect(map.locator(".map-measure")).toContainText(/Fact 3 → Exhibit 1: 5\.\d km .* in a straight line, about \d+ min driving/);

  // The slider dims what hasn't happened yet
  await map.locator(".map-slider").fill("0");
  await expect(map.locator(".map-slider-date")).toHaveText("2026-03-01: Fact 2");
  expect(await map.locator(".map-pin").evaluateAll(els => els.map(e => Number(getComputedStyle(e).opacity) > 0.5))).toEqual([true, false, false, false, false]);
  await map.locator(".map-slider").fill("4");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // A pin opens its fact in the chronology
  await map.locator(".map-list-item", { hasText: "Fact 1" }).click();
  await map.locator(".map-popup", { hasText: "Fact 1" }).getByRole("button", { name: "Show in the chronology" }).click();
  await expect(map).toBeHidden();
});
