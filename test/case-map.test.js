// The case map (issue #215): points in date order, distances, and photos that don't fit their facts
const test = require("node:test");
const assert = require("node:assert");
const CaseMap = require("../modules/case-map");

const photo = (id, lat, lon, dateTaken) => ({ id, category: "evidence", description: `${id} photo`, pages: [{ rawText: "" }], metadata: [{ fields: { dateTaken, gps: { latitude: lat, longitude: lon } } }] });
const caseData = () => ({
  timeline: [
    { date: "2026-03-05", event: "Water damage photographed in the kitchen #[Exhibit 2]" },
    { date: "2026-03-01", event: "Landlord visited the unit", location: "33.7490, -84.3880" },
    { date: "2026-03-03", event: "Leak reported #[Exhibit 1]", location: "33.7490, -84.3880" }
  ],
  documents: [photo("Exhibit 1", 33.80, -84.40, "2026-03-03T10:00:00-05:00"), photo("Exhibit 2", 33.7491, -84.3881, "2026-03-05T09:00:00-05:00")]
});

test("facts with a place and geotagged photos come out in date order", () => {
  const pts = CaseMap.points(caseData());
  assert.deepStrictEqual(pts.map(p => p.ref), ["Fact 2", "Fact 3", "Exhibit 1", "Fact 1", "Exhibit 2"]);
  // Fact 1 has no Location, so it takes the GPS of the photo it cites
  assert.deepStrictEqual([pts[3].lat, pts[3].source], [33.7491, "photo"]);
});

test("distances and rough travel times", () => {
  const km = CaseMap.distanceKm({ lat: 33.749, lon: -84.388 }, { lat: 33.8, lon: -84.4 });
  assert.ok(km > 5.5 && km < 6, km);
  assert.deepStrictEqual(CaseMap.travel(10), { walk: 120, drive: 16 });
  assert.strictEqual(CaseMap.fmtKm(0.25), "250 m");
});

test("a photo taken far from the fact it's cited for is flagged", () => {
  const out = CaseMap.mismatches(caseData());
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].fact, "Fact 3");
  assert.strictEqual(out[0].photo, "Exhibit 1");
  assert.match(out[0].problems[0], /taken 5\.\d km .* from the fact's location/);
  // and one taken days before
  const c = caseData();
  c.timeline[2].location = "";
  c.documents[0].metadata[0].fields.dateTaken = "2026-02-20T10:00:00Z";
  assert.match(CaseMap.mismatches(c)[0].problems[0], /taken 11 days before the fact's date/);
});
