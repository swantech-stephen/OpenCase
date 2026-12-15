const test = require("node:test");
const assert = require("node:assert");
const L = require("../modules/location-history");

test("reads Takeout Records.json into stays, and Semantic Location History into visits", () => {
  const t = m => new Date(Date.UTC(2025, 2, 1, 8, m)).toISOString();
  const records = { locations: [0, 5, 12, 20].map(m => ({ latitudeE7: 337490000, longitudeE7: -843880000, timestamp: t(m) })).concat([{ latitudeE7: 340000000, longitudeE7: -840000000, timestamp: t(40) }]) };
  const r = L.parse(JSON.stringify(records), "Records.json");
  assert.equal(r.visits.length, 1);
  assert.deepEqual([r.visits[0].lat, r.visits[0].lon], [33.749, -84.388]);
  const semantic = { timelineObjects: [{ placeVisit: { location: { latitudeE7: 337490000, longitudeE7: -843880000, name: "Home Depot", address: "1 Main St\nAtlanta" }, duration: { startTimestamp: "2025-03-02T14:00:00Z", endTimestamp: "2025-03-02T15:10:00Z" } } }, { activitySegment: {} }] };
  const s = L.parse(JSON.stringify(semantic));
  assert.equal(s.visits[0].name, "Home Depot");
  assert.equal(s.visits[0].address, "1 Main St Atlanta");
});

test("reads the phone's Timeline export, GPX and KML", () => {
  const ios = [{ startTime: "2025-03-01T08:00:00.000-05:00", endTime: "2025-03-01T09:00:00.000-05:00", visit: { topCandidate: { placeLocation: "geo:33.749000,-84.388000", semanticType: "Work" } } }];
  assert.equal(L.parse(JSON.stringify(ios)).visits[0].name, "work");
  const gpx = `<gpx><wpt lat="33.7" lon="-84.3"><time>2025-03-01T10:00:00Z</time><name>Gym</name></wpt></gpx>`;
  assert.equal(L.parse(gpx).visits[0].name, "Gym");
  const kml = `<kml><Placemark><name>Office</name><Point><coordinates>-84.3,33.7,0</coordinates></Point><TimeSpan><begin>2025-03-01T10:00:00Z</begin><end>2025-03-01T11:00:00Z</end></TimeSpan></Placemark></kml>`;
  assert.deepEqual(L.parse(kml).visits.map(v => [v.name, v.lat, v.lon]), [["Office", 33.7, -84.3]]);
  assert.throws(() => L.parse("hello", "notes.txt"), /isn't a location history/);
});

test("a page per day, facts cite the day's page, and conflicts flag facts the history places elsewhere", () => {
  const visits = [
    { start: "2025-03-01T08:00:00-05:00", end: "2025-03-01T17:00:00-05:00", lat: 33.749, lon: -84.388, name: "Office", address: "" },
    { start: "2025-03-02T09:00:00-05:00", end: "2025-03-02T10:00:00-05:00", lat: 34.0, lon: -84.0, name: "", address: "" }
  ];
  const pages = L.pages(visits, "Timeline.json");
  assert.equal(pages.length, 2);
  assert.match(pages[0], /08:00–17:00  Office/);
  const fact = L.toFact(visits[1], "Exhibit 3");
  assert.equal(fact.event, "Location history puts the phone at 34, -84 (09:00–10:00). #[Exhibit 3, Pg 2]");
  const caseData = {
    documents: [{ id: "Exhibit 1", tags: ["evidence"], pages: [], locationHistory: { visits } }],
    timeline: [
      { date: "2025-03-01", event: "I was at the office.", location: "33.7491, -84.3881" },
      { date: "2025-03-02", event: "I was home all day.", location: "33.749, -84.388" },
      { date: "2025-03-05", event: "No history that day.", location: "1, 1" }
    ]
  };
  const c = L.conflicts(caseData);
  assert.deepEqual(c.map(x => x.fact), ["Fact 2"]);
  assert.match(c[0].text, /that day shows 34, -84/);
  assert.equal(c[0].nearest.exhibit, "Exhibit 1");
});
