const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/content-takedown");

test("items: add, update, status and totals", () => {
  const c = {};
  assert.ok(C.addItem(c, {}).error);
  assert.ok(C.addItem(c, { url: "https://a.example", kind: "spam" }).error);
  const a = C.addItem(c, { url: "https://a.example/1", platform: "Site A", kind: "impersonation" }).item;
  assert.strictEqual(C.status(a), "found");
  C.updateItem(c, a.id, { capturedOn: "2026-12-01" });
  assert.strictEqual(C.status(C.read(c).items[0], "2026-12-02"), "captured");
  C.updateItem(c, a.id, { reportedOn: "2026-12-02" });
  assert.strictEqual(C.followUpBy(C.read(c).items[0]), "2026-12-09");
  assert.strictEqual(C.status(C.read(c).items[0], "2026-12-05"), "reported");
  assert.strictEqual(C.status(C.read(c).items[0], "2026-12-10"), "overdue");
  C.updateItem(c, a.id, { removedOn: "2026-12-11" });
  assert.deepStrictEqual(C.totals(c, { today: "2026-12-17" }), { found: 0, captured: 0, reported: 0, overdue: 0, removed: 1, count: 1 });
  assert.ok(C.removeItem(c, a.id).ok);
});

test("follow-ups: 48 hours for intimate images, in Deadlines until removed", () => {
  const c = {};
  const i = C.addItem(c, { url: "https://b.example/x", kind: "intimate", reportedOn: "2026-12-16" }).item;
  assert.deepStrictEqual(C.deadlineEntries(c, { today: "2026-12-17" }).map(e => [e.id, e.due]), [[`ct-follow-${i.id}`, "2026-12-18"]]);
  C.updateItem(c, i.id, { removedOn: "2026-12-17" });
  assert.deepStrictEqual(C.deadlineEntries(c, { today: "2026-12-17" }), []);
});

test("warnings: minors, capture first, perjury, overdue, report numbers", () => {
  const c = {};
  C.addItem(c, { url: "https://c.example/1", kind: "intimate", minor: true });
  C.addItem(c, { url: "https://c.example/2", kind: "copyright", reportedOn: "2026-11-01" });
  const w = C.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /CyberTipline/);
  assert.match(w, /Do not download, copy or send the image/);
  assert.match(w, /Capture first/);
  assert.match(w, /penalty of perjury/);
  assert.match(w, /still up past the usual wait/);
  assert.match(w, /confirmation number/);
});

test("drafts: DMCA has the six elements; others list the links", () => {
  const c = {};
  C.set(c, { name: "Pat Doe", email: "pat@example.com", address: "1 Main St" });
  C.addItem(c, { url: "https://d.example/copy", platform: "Site D", kind: "copyright", workDescription: "My photo of the lake", workUrl: "https://my.example/lake" });
  const fake = C.addItem(c, { url: "https://e.example/fakepat", kind: "impersonation", reportedOn: "2026-12-01", reportRef: "R-77" }).item;
  C.addItem(c, { url: "https://f.example/v", kind: "intimate" });
  const d = C.dmcaHtml(c);
  ["My photo of the lake", "https://d.example/copy", "pat@example.com", "good faith belief", "penalty of perjury", "/Pat Doe/"].forEach(s => assert.ok(d.includes(s), s));
  assert.match(C.impersonationHtml(c), /https:\/\/e\.example\/fakepat/);
  assert.match(C.intimateHtml(c), /https:\/\/f\.example\/v[\s\S]*48 hours/);
  assert.match(C.followUpHtml(c, { iid: fake.id }), /R-77/);
});
