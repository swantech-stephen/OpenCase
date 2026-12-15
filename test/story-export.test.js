const test = require("node:test");
const assert = require("node:assert");
const StoryExport = require("../modules/story-export");

const gpsRecord = (latitude, longitude) => ({ kind: "image", fields: { gps: { latitude, longitude } } });
const exhibit = (id, metadata) => ({ id, tags: ["evidence"], pages: [{ pageLabel: `${id}, Pg 1`, rawText: "" }], metadata });
const caseWith = (timeline, documents = []) => ({ caseInfo: { plaintiff: "Jack", defendant: "Giant" }, documents, timeline });

test("parseLocation reads coordinates and Google Maps links", () => {
  const p = StoryExport.parseLocation;
  assert.deepStrictEqual(p("33.7490, -84.3880"), { lat: 33.749, lon: -84.388 });
  assert.deepStrictEqual(p("33.7490 -84.3880"), { lat: 33.749, lon: -84.388 });
  assert.deepStrictEqual(p("https://www.google.com/maps/@33.749,-84.388,15z"), { lat: 33.749, lon: -84.388 });
  assert.deepStrictEqual(p("https://maps.google.com/?q=33.749,-84.388"), { lat: 33.749, lon: -84.388 });
  assert.deepStrictEqual(p("https://www.google.com/maps/place/X/@1,2,3z/data=!3d33.7491!4d-84.3881"), { lat: 33.7491, lon: -84.3881 });
  for (const bad of ["", "Atlanta, GA", "95, 10", "10, 200", "0, 0", null]) assert.strictEqual(p(bad), null, String(bad));
});

test("eventLocation prefers the event's own Location, then a cited photo's GPS", () => {
  const c = caseWith([], [exhibit("Exhibit 1"), exhibit("Exhibit 2", [gpsRecord(51.5, -0.12)])]);
  assert.deepStrictEqual(StoryExport.eventLocation({ event: "Beans traded #[Exhibit 2]", location: "40, -75" }, c), { lat: 40, lon: -75, source: "manual" });
  assert.deepStrictEqual(StoryExport.eventLocation({ event: "Beans #[Exhibit 1] traded #[Exhibit 2, Pg 1]" }, c), { lat: 51.5, lon: -0.12, source: "photo", exhibit: "Exhibit 2" });
  assert.strictEqual(StoryExport.eventLocation({ event: "Beans #[Exhibit 1]" }, c), null);
});

test("buildStory writes a version 7 scene with one shot per event; unplaced events borrow a neighbour's place", () => {
  const c = caseWith([
    { date: "May 1", event: "Cow sold #[Exhibit 1]" },
    { date: "May 2", event: "Beanstalk grew", location: "10, 20" },
    { date: "", event: "Climbed it" },
  ], [exhibit("Exhibit 1")]);
  const { document, summary } = StoryExport.buildStory(c, { now: new Date("2026-12-08T00:00:00Z") });
  assert.deepStrictEqual(Object.keys(document), ["version", "createdAt", "updatedAt", "scenes"]);
  assert.strictEqual(document.version, 7);
  const [scene] = document.scenes;
  assert.strictEqual(scene.title, "Jack v. Giant");
  assert.strictEqual(scene.stories, true);
  assert.deepStrictEqual(scene.shots.map(s => s.title), ["May 1 — Cow sold", "May 2 — Beanstalk grew", "Climbed it"]);
  assert.deepStrictEqual(scene.shots.map(s => [s.camera.lat, s.camera.lon]), [[10, 20], [10, 20], [10, 20]]);
  for (const s of scene.shots) {
    assert.deepStrictEqual(Object.keys(s).sort(), ["camera", "durationSec", "holdSec", "id", "title"]);
    assert.strictEqual(s.camera.altitudeReference, "ellipsoid");
    assert.ok(s.camera.pitch >= -90 && s.camera.pitch <= 90);
  }
  assert.deepStrictEqual(summary, { events: 3, manual: 1, photo: 0, borrowed: 2 });
});

test("buildStory explains what is missing", () => {
  assert.throws(() => StoryExport.buildStory(caseWith([])), /chronology is empty/);
  assert.throws(() => StoryExport.buildStory(caseWith([{ date: "May 1", event: "x" }])), /No event has a place/);
});

test("shot titles are capped at the scene format's 4096 characters", () => {
  assert.strictEqual(StoryExport.shotTitle({ date: "", event: "a".repeat(5000) }).length, 4096);
});

test("the story runs in date order; an undated event stays after the one before it", () => {
  const c = caseWith([
    { date: "2025-03-05", event: "Third", location: "10, 20" },
    { date: "", event: "Right after third" },
    { date: "March 1, 2025", event: "First", location: "11, 21" },
    { date: "2025-03-02", event: "Second", location: "12, 22" },
  ], []);
  const { document } = StoryExport.buildStory(c);
  assert.deepStrictEqual(document.scenes[0].shots.map(s => s.title.replace(/^.* — /, "")), ["First", "Second", "Third", "Right after third"]);
});
