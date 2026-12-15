// A date as typed or read from a document becomes YYYY-MM-DD; anything unclear stays blank
const test = require("node:test");
const assert = require("node:assert/strict");
const { iso } = require("../modules/date-input");

test("the usual written forms", () => {
  assert.equal(iso("2026-03-03"), "2026-03-03");
  assert.equal(iso("2026-3-3"), "2026-03-03");
  assert.equal(iso("2026-03-03T10:00:00Z"), "2026-03-03");
  assert.equal(iso("3/3/2026"), "2026-03-03");
  assert.equal(iso("03-15-2026"), "2026-03-15");
  assert.equal(iso("March 3, 2026"), "2026-03-03");
  assert.equal(iso("Sept. 30, 2026"), "2026-09-30");
  assert.equal(iso("3rd March 2026"), "2026-03-03");
});

test("impossible or vague dates stay blank", () => {
  for (const v of ["", null, "soon", "2026-13-01", "2/30/2026", "31 April 2026", "Smarch 3, 2026", "3/3/26"]) assert.equal(iso(v), "", String(v));
});

test("a subpoena keeps a due date written out in full", () => {
  const Subpoenas = require("../modules/subpoenas");
  const c = {};
  const out = Subpoenas.add(c, { recipient: "Acme Bank", items: "Account statements", dueOn: "April 15, 2026", issuedOn: "4/1/2026" });
  const s = out.subpoena;
  assert.equal(s.dueOn, "2026-04-15");
  assert.equal(s.issuedOn, "2026-04-01");
});
