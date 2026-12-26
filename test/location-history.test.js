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

test("coordinates in the usual written forms; 0,0 and out-of-range values are rejected", () => {
  assert.deepEqual(L.latLng("33.7490°, -84.3880°"), { lat: 33.749, lon: -84.388 });
  assert.deepEqual(L.latLng("geo:33.749,-84.388"), { lat: 33.749, lon: -84.388 });
  assert.equal(L.latLng("0, 0"), null);
  assert.equal(L.latLng("91, 10"), null);
  assert.equal(L.latLng("no numbers"), null);
  // Atlanta to Savannah is about 350 km
  const km = L.distanceKm({ lat: 33.749, lon: -84.388 }, { lat: 32.0809, lon: -81.0912 });
  assert.ok(km > 340 && km < 360, km);
});

test("points become a stay only when they stay put long enough", () => {
  const t = m => new Date(Date.UTC(2025, 2, 1, 8, m)).toISOString();
  const here = m => ({ lat: 33.749, lon: -84.388, time: t(m) });
  assert.equal(L.stays([here(0), here(5)]).length, 0, "five minutes is too short");
  assert.equal(L.stays([here(0), here(12)]).length, 1);
  // Moving 2 km away ends the first stay and starts another
  const away = m => ({ lat: 33.767, lon: -84.388, time: t(m) });
  const s = L.stays([here(0), here(15), away(20), away(40)]);
  assert.equal(s.length, 2);
  assert.ok(s[1].lat > s[0].lat);
  // Unordered and bad points are handled
  assert.equal(L.stays([here(15), { lat: "x", lon: 1, time: t(1) }, here(0)]).length, 1);
});

test("duplicates are dropped and visits come back in time order", () => {
  const v = (s, name) => ({ placeVisit: { location: { latitudeE7: 337490000, longitudeE7: -843880000, name }, duration: { startTimestamp: s, endTimestamp: s } } });
  const r = L.parse(JSON.stringify({ timelineObjects: [v("2025-03-02T10:00:00Z", "B"), v("2025-03-01T10:00:00Z", "A"), v("2025-03-02T10:00:00Z", "B")] }));
  assert.deepEqual(r.visits.map(x => x.name), ["A", "B"]);
});

test("the Android Timeline export: paths fill only the hours visits don't cover", () => {
  const data = { semanticSegments: [
    { startTime: "2025-03-01T08:00:00Z", endTime: "2025-03-01T09:00:00Z", visit: { topCandidate: { placeLocation: { latLng: "33.749°, -84.388°" }, semanticType: "INFERRED_HOME" } } },
    { startTime: "2025-03-01T08:10:00Z", timelinePath: [{ point: "33.749°, -84.388°", time: "2025-03-01T08:10:00Z" }, { point: "33.749°, -84.388°", time: "2025-03-01T08:40:00Z" }] },
    { startTime: "2025-03-01T12:00:00Z", timelinePath: [{ point: "34.0°, -84.0°", durationMinutesOffsetFromStartTime: "0" }, { point: "34.0°, -84.0°", durationMinutesOffsetFromStartTime: "30" }] }
  ] };
  const r = L.parse(JSON.stringify(data));
  assert.match(r.format, /Timeline/);
  assert.equal(r.visits.length, 2, "the path inside the home visit isn't counted twice");
  assert.equal(r.visits[0].name, "inferred home");
  assert.equal(r.visits[1].lat, 34);
});

test("filtering by dates and by place name", () => {
  const at = (day, hour) => new Date(2025, 2, day, hour).toISOString();   // moments, on this computer's clock
  const visits = [
    { start: at(1, 8), end: at(1, 9), name: "Office", address: "" },
    { start: at(3, 8), end: at(3, 9), name: "Gym", address: "5 Elm St" },
    { start: at(5, 23), end: at(6, 1), name: "Bar", address: "" }
  ];
  assert.deepEqual(L.inRange(visits, { from: "2025-03-02" }).map(v => v.name), ["Gym", "Bar"]);
  assert.deepEqual(L.inRange(visits, { to: "2025-03-03" }).map(v => v.name), ["Office", "Gym"]);
  assert.deepEqual(L.inRange(visits, { from: "2025-03-06" }).map(v => v.name), ["Bar"], "a visit running past midnight counts for the next day");
  assert.deepEqual(L.inRange(visits, { search: "elm" }).map(v => v.name), ["Gym"]);
});

test("a fact with a time is checked against that hour, and maxKm sets how far is too far", () => {
  const at = hour => new Date(2025, 2, 1, hour).toISOString();   // the phone's history keeps moments; the fact's time is local
  const visits = [
    { start: at(8), end: at(9), lat: 33.749, lon: -84.388, name: "Office", address: "" },
    { start: at(18), end: at(19), lat: 34.0, lon: -84.0, name: "Home", address: "" }
  ];
  const caseData = { documents: [{ id: "Exhibit 2", tags: ["evidence"], pages: [], locationHistory: { visits } }], timeline: [
    { date: "2025-03-01T08:30", event: "At the office.", location: "33.749, -84.388" },
    { date: "2025-03-01T18:30", event: "At the office again.", location: "33.749, -84.388" },
    { date: "2025-03-01", event: "No location given." }
  ] };
  const c = L.conflicts(caseData);
  assert.deepEqual(c.map(x => x.fact), ["Fact 2"]);
  assert.match(c[0].text, /around that time shows Home \(18:00–19:00\)/);
  assert.deepEqual(L.conflicts(caseData, { maxKm: 100 }), []);
  assert.deepEqual(L.conflicts({ documents: [], timeline: caseData.timeline }), [], "no history, nothing to compare");
});

test("a visit's day and time are shown on this computer's clock, not UTC's", () => {
  const evening = new Date(2025, 4, 12, 21, 30);   // 9:30 pm local on May 12
  const v = { start: evening.toISOString(), end: new Date(2025, 4, 12, 22, 15).toISOString(), lat: 1, lon: 2, name: "Diner", address: "" };
  assert.equal(L.dayOf(v.start), "2025-05-12");
  assert.equal(L.spanOf(v), "21:30–22:15");
  assert.equal(L.dayOf("2025-05-12T21:30"), "2025-05-12", "a time with no zone is kept as written");
  assert.equal(L.dayOf("2025-05-12"), "2025-05-12");
  assert.equal(L.spanOf({ start: "2025-03-01T08:00:00-05:00", end: "2025-03-01T17:00:00-05:00" }), "08:00–17:00", "a time with its own offset is the clock where the phone was");
});
