const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/photo-forensics");

test("an edited photo shows the date conflict and the editing software", () => {
  const w = F.warnings({ dateTaken: "2024-03-01T10:00:00", dateModified: "2024-03-09T18:30:00", software: "Adobe Photoshop 25.0 (Windows)", make: "Apple", model: "iPhone 14" });
  assert.deepStrictEqual(w.map(x => `${x.kind}/${x.level}`), ["date-conflict/high", "software/high", "no-gps/info"]);
  assert.match(w[0].text, /8 days later/);
  assert.match(w[1].text, /Photoshop/);
});

test("camera firmware is not flagged; stripped metadata is", () => {
  const ok = F.warnings({ dateTaken: "2024-03-01T10:00:00", dateModified: "2024-03-01T10:00:00", software: "17.2.1", make: "Apple", model: "iPhone 14", gps: { lat: 1, lng: 2 } });
  assert.deepStrictEqual(ok.map(x => `${x.kind}/${x.level}`), ["software/info"]);
  const bare = F.warnings({}, { fileName: "IMG-20240301-WA0003.jpg" });
  assert.strictEqual(bare[0].kind, "stripped");
  assert.match(bare[0].text, /Whatsapp|WhatsApp|messaging/i);
});

test("ELA differences, search links, frame captions, saved records", () => {
  const a = new Uint8ClampedArray([10, 10, 10, 255, 100, 100, 100, 255]);
  const b = new Uint8ClampedArray([10, 10, 10, 255, 90, 100, 110, 255]);
  const d = F.elaDiff(a, b, 10);
  assert.deepStrictEqual([...d.pixels], [0, 0, 0, 255, 100, 0, 100, 255]);
  assert.ok(Math.abs(d.mean - 10 / 3) < 1e-9);
  assert.deepStrictEqual(F.searchLinks().map(l => l.name), ["Google Lens", "Bing Visual Search", "TinEye", "Yandex Images"]);
  assert.match(F.searchLinks("https://x.test/a.jpg")[2].url, /tineye\.com\/search\?url=https%3A/);
  assert.strictEqual(F.frameCaption(65.4, "clip.mp4"), "Frame at 1:05 of clip.mp4");
  const ex = {};
  F.record(ex, { page: 0, file: "a.jpg", warnings: [{ kind: "software", level: "high", text: "x" }], ela: { quality: 0.9, mean: 3.14159 }, versions: { exifr: "7.1.3" }, at: "T1" });
  F.record(ex, { page: 0, file: "a.jpg", at: "T2" });
  assert.strictEqual(ex.forensics.length, 1);
  assert.strictEqual(ex.forensics[0].at, "T2");
  F.record(ex, { page: 1, warnings: [{ kind: "software", level: "high", text: "Saved by Photoshop" }], ela: { quality: 0.9, mean: 3.14159 }, versions: { exifr: "7.1.3" }, at: "T3" });
  const r = F.report(ex, "Exhibit 4");
  assert.match(r, /Exhibit 4, Pg 2: checked T3/);
  assert.match(r, /\[high\] Saved by Photoshop/);
  assert.match(r, /mean difference 3\.14/);
  assert.match(r, /opencase 1, exifr 7\.1\.3/);
});

test("a gap under a day is in hours; an hour or less isn't flagged; a file older than the photo is", () => {
  const hours = F.warnings({ dateTaken: "2024-03-01T10:00:00Z", dateModified: "2024-03-01T05:00:00Z", make: "Canon" });
  assert.match(hours[0].text, /5 hours earlier/);
  const close = F.warnings({ dateTaken: "2024-03-01T10:00:00Z", dateModified: "2024-03-01T10:45:00Z", make: "Canon", gps: {} });
  assert.deepStrictEqual(close.map(x => x.kind), []);
  const older = F.warnings({ dateTaken: "2024-03-10T10:00:00Z", make: "Canon", gps: {} }, { fileModified: "2024-03-01T00:00:00Z" });
  assert.deepStrictEqual(older.map(x => x.kind), ["date-conflict"]);
  assert.match(older[0].text, /earlier than the date the photo says it was taken/);
  assert.match(F.warnings({ dateTaken: "2024-03-01T00:00:00Z", dateModified: "2024-03-02T00:00:00Z", make: "Canon", gps: {} })[0].text, /1 day later/);
});

test("missing pieces: no camera with a date, a camera with no date, unreadable dates", () => {
  assert.deepStrictEqual(F.warnings({ dateTaken: "2024-03-01T10:00:00Z" }).map(x => `${x.kind}/${x.level}`), ["stripped/info"]);
  assert.deepStrictEqual(F.warnings({ model: "Pixel 8", gps: {} }).map(x => `${x.kind}/${x.level}`), ["stripped/medium"]);
  assert.deepStrictEqual(F.warnings({ dateTaken: "not a date", dateModified: "also not", make: "Canon", gps: {} }).map(x => x.kind), ["stripped"]);
  assert.match(F.warnings(null, { fileName: "photo.jpg" })[0].text, /a messaging or social media app/);
  assert.match(F.warnings({}, { fileName: "FB_IMG_1712345.jpg" })[0].text, /saved from Facebook/);
  assert.match(F.warnings({}, { fileName: "IMG-20240301-WA0003.jpg" })[0].text, /saved from WhatsApp/);
  assert.match(F.warnings({}, { fileName: "received_from_facebook.jpg" })[0].text, /saved from Facebook/);
});

test("editors are found by name in any case; unknown software isn't an editor", () => {
  assert.strictEqual(F.editorOf("GIMP 2.10"), "gimp");
  assert.strictEqual(F.editorOf("Snapseed"), "snapseed");
  assert.strictEqual(F.editorOf("HDR+ 1.0.540104767zd"), "");
  assert.strictEqual(F.editorOf(null), "");
});

test("ELA on arrays of different lengths, an empty image, and bright differences capped at 255", () => {
  const d = F.elaDiff(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]), new Uint8ClampedArray([200, 0, 0, 255]));
  assert.deepStrictEqual([...d.pixels], [255, 0, 0, 255]);
  assert.strictEqual(F.elaDiff(new Uint8ClampedArray(0), new Uint8ClampedArray(0)).mean, 0);
});

test("frame captions past an hour, bad times, a non-web image URL, and the empty report", () => {
  assert.strictEqual(F.frameCaption(3725, "long.mov"), "Frame at 1:02:05 of long.mov");
  assert.strictEqual(F.frameCaption("x"), "Frame at 0:00 of the recording");
  assert.strictEqual(F.frameCaption(-5, "a.mp4"), "Frame at 0:00 of a.mp4");
  assert.strictEqual(F.searchLinks("data:image/png;base64,AAA")[0].url, "https://lens.google.com/");
  assert.strictEqual(F.report({}), "");
  assert.strictEqual(F.record(null, {}), null);
  const ex = {};
  F.record(ex, { page: 2, at: "T" });
  assert.match(F.report(ex), /Exhibit, Pg 3: checked T\n- No warnings\.\nTools: opencase 1$/);
});
