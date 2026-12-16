const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/reconsideration");

test("deadlines by law and kind, rolled to a court day, with the appeal note", () => {
  const ga = { caseInfo: { jurisdiction: "GA" } };
  const m = R.add(ga, { kind: "new-trial", ruling: { title: "Final Judgment", date: "2026-06-01" } });
  const d = R.deadline(ga, m);
  assert.strictEqual(d.due, "2026-07-01");
  assert.match(d.cite, /5-5-40/);
  assert.match(d.appeal, /5-6-38/);
  const r = R.add(ga, { kind: "reconsider", ruling: { title: "Order", date: "2026-06-01" } });
  assert.strictEqual(R.deadline(ga, r).missing, "days");
  R.update(ga, r.id, { days: 10 });
  assert.strictEqual(R.deadline(ga, r).due, "2026-06-11");
  const us = { caseInfo: { jurisdiction: "US" } };
  const f = R.add(us, { kind: "alter-amend", ruling: { date: "2026-06-06" } });   // +28 = Sat 2026-07-04 → Mon 07-06
  assert.strictEqual(R.lawFor(us), "US");
  const fd = R.deadline(us, f);
  assert.strictEqual(fd.due, "2026-07-06");
  assert.ok(fd.rolled);
  assert.strictEqual(R.deadlineEntries(us)[0].due, "2026-07-06");
  R.update(us, f.id, { filedOn: "2026-06-20" });
  assert.strictEqual(R.deadlineEntries(us)[0].done, true);
});

test("grounds fit the kind; check flags what's missing; the body cites the ruling and the record", () => {
  const c = { caseInfo: { jurisdiction: "US" } };
  assert.ok(R.groundsFor("new-trial").some(g => g.id === "weight-of-evidence"));
  assert.ok(!R.groundsFor("relief").some(g => g.id === "weight-of-evidence"));
  const m = R.add(c, { kind: "reconsider" });
  const before = R.check(c, m).map(x => x.text).join(" ");
  assert.match(before, /Name the ruling/);
  assert.match(before, /at least one ground/);
  R.update(c, m.id, { ruling: { title: "Order Denying Motion to Compel", date: "2026-05-01", quote: "Plaintiff never asked for the texts." } });
  assert.strictEqual(R.addGround(c, m.id, { kind: "nope" }), null);
  R.addGround(c, m.id, { kind: "clear-error", text: "Plaintiff asked for the texts in RFP 4.", cites: "Exhibit 3; Tr. 12:4-9" });
  R.addGround(c, m.id, { kind: "weight-of-evidence", text: "x", cites: [] });
  const after = R.check(c, m);
  assert.ok(after.some(x => /isn't usually a ground/.test(x.text)));
  assert.ok(after.some(x => /cite the record/.test(x.text)));
  const html = R.body(c, m, { filer: "Jane Doe" });
  assert.match(html, /Plaintiff never asked for the texts/);
  assert.match(html, /Exhibit 3; Tr\. 12:4-9/);
  assert.match(html, /Fed\. R\. Civ\. P\. 54\(b\)/);
  assert.match(R.proposedOrder(c, m), /GRANTED/);
  assert.ok(R.removeGround(c, m.id, "G2"));
  assert.ok(R.remove(c, m.id));
  assert.strictEqual(R.list(c).length, 0);
});
