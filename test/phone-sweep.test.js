// Phone sweep companion app: picking what's in the case's dates, dating photos, and the custody note.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const C = require("../modules/companion-apps");
const T = require("../modules/phone-triage");

test("the sweep app is listed and its page script is served", () => {
  const app = C.find("sweep");
  assert.ok(app);
  assert.equal(app.maxFiles, C.SWEEP_BATCH);
  assert.ok(C.scripts().includes("companion-sweep.js"));
});

test("exifDate reads the date a photo was taken", () => {
  const jpg = fs.readFileSync(path.join(__dirname, "fixtures", "exif-sample.jpg"));
  assert.match(C.exifDate(jpg), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/);
  assert.equal(C.exifDate(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), "");
  assert.equal(C.exifDate(Buffer.from("not a jpeg")), "");
  assert.equal(C.exifDate(null), "");
});

test("sweepPick keeps what falls in the case's dates", () => {
  const files = [
    { name: "a.jpg", at: "2025-03-01T10:00:00" },
    { name: "b.jpg", at: "2024-01-01T10:00:00" },
    { name: "c.jpg", at: "" },
    { name: "d.jpg", at: "2025-06-30T23:00:00" }
  ];
  const picked = C.sweepPick(files, { from: "2025-01-01", to: "2025-06-30" }).map(f => f.name);
  assert.ok(picked.includes("a.jpg"));
  assert.ok(picked.includes("d.jpg"), "the whole last day counts");
  assert.ok(!picked.includes("b.jpg"));
  assert.equal(C.sweepPick(files, { from: "2025-01-01", to: "2025-06-30", all: true }).length, 4);
});

test("sweepType names a file's type from its extension", () => {
  assert.equal(C.sweepType("IMG_1.HEIC", ""), "image/heic");
  assert.equal(C.sweepType("sms.xml", ""), "text/xml");
  assert.equal(C.sweepType("x.jpg", "image/jpeg"), "image/jpeg");
});

test("the sweep settings are cleaned", () => {
  const c = C.cleanConfig("sweep", { from: "2025-01-01", to: "2025-06-30", people: ["Dana", "Dana", "Lee"], junk: 1 });
  assert.equal(c.from, "2025-01-01");
  assert.deepEqual(c.people, ["Dana", "Lee"]);
  assert.equal(c.junk, undefined);
});

test("a sweep batch is accepted with its batch details", () => {
  const out = C.cleanItem("sweep", { kind: "sweep", title: "Phone sweep 1 of 2", text: JSON.stringify({ times: [] }), files: [1, 2], meta: { sweepKey: "sw-1", part: 1, batch: 1, batches: 2, picked: 30, other: "x" } });
  assert.ok(out.item, out.error);
  assert.equal(out.item.meta.sweepKey, "sw-1");
  assert.equal(out.item.meta.batches, 2);
  assert.equal(out.item.meta.other, undefined);
  assert.ok(C.cleanItem("sweep", { kind: "sweep", files: Array.from({ length: C.SWEEP_BATCH + 1 }, (_, i) => i + 1) }).error);
});

test("the custody note says the Phone sweep app sent it", () => {
  const note = T.custodyNote({ kind: "phoneapp", name: "Phone sweep", date: "2025-07-01T12:00:00" }, { path: "IMG_1.jpg" });
  assert.match(note, /Phone sweep app/);
  assert.match(note, /IMG_1\.jpg/);
});
