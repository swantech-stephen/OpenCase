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
