const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/judicial-notice");

const exhibits = [
  { id: "Exhibit 1", name: "Photo of the roof.jpg", pages: [{ rawText: "" }] },
  { id: "Exhibit 2", name: "Web capture weather.gov.pdf", capture: { url: "https://www.weather.gov/climate", finalUrl: "https://www.weather.gov/climate", at: "2026-04-03T12:00:00.000Z",
    files: [{ name: "a.pdf", sha256: "ab12" }, { name: "record.txt", sha256: "cd34", manifest: true }] } },
  { id: "Exhibit 3", name: "Docket.pdf", pages: [{ rawText: "Fulton County Superior Court Case Summary. Docket entries." }] },
  { id: "Exhibit 4", name: "Company filing", capture: { finalUrl: "https://ecorp.sos.ga.gov/BusinessSearch", at: "2026-04-01T00:00:00Z", files: [] } },
  { id: "Exhibit 5", name: "Map", sourceUrl: "https://www.google.com/maps/dir/A/B" }
];

test("suggests weather, court, government and map sources, not a photo", () => {
  const s = J.suggestions({}, exhibits);
  assert.deepEqual(s.map(x => [x.exhibit, x.kind]), [["Exhibit 2", "weather"], ["Exhibit 3", "court"], ["Exhibit 4", "government"], ["Exhibit 5", "map"]]);
  assert.equal(s[0].sha256, "ab12");
});

test("adding a fact marks the chronology facts it covers; removing clears them", () => {
  const c = { timeline: [{ date: "2026-04-02", event: "It rained 2.1 inches #[Exhibit 2]" }, { date: "2026-04-03", event: "Water came through the ceiling" }] };
  assert.deepEqual(J.factsCiting(c, "Exhibit 2"), [0]);
  assert.ok(J.add(c, { text: "" }).error);
  const { fact } = J.add(c, { text: "On April 2, 2026, 2.1 inches of rain fell in Atlanta", exhibit: "Exhibit 2", kind: "weather", factIndexes: [0, 9] });
  assert.equal(fact.id, "JN1");
  assert.deepEqual(fact.factIndexes, [0]);
  assert.equal(c.timeline[0].judicialNotice, "JN1");
  assert.equal(c.timeline[1].judicialNotice, undefined);
  J.remove(c, "JN1");
  assert.equal(c.timeline[0].judicialNotice, undefined);
});

test("the request cites each source with its address, capture time and hash, and the rule", () => {
  const c = { timeline: [] };
  J.add(c, { text: "On April 2, 2026, 2.1 inches of rain fell in Atlanta", exhibit: "Exhibit 2", kind: "weather" });
  J.add(c, { text: "Case No. 2025CV1 was filed on May 1, 2025", exhibit: "Exhibit 3", kind: "court" });
  const html = J.requestBody(c, { law: "US", filer: "Plaintiff", exhibits });
  assert.match(html, /Fed\. R\. Evid\. 201/);
  assert.match(html, /retrieved from https:\/\/www\.weather\.gov\/climate, captured 2026-04-03 12:00:00 UTC, SHA-256 ab12/);
  assert.match(html, /Attached:<\/strong> Exhibit 2, Exhibit 3/);
  assert.match(html, /not the truth of any other matter/);
  assert.match(J.requestBody(c, { law: "GA", exhibits }), /24-2-201/);
});
