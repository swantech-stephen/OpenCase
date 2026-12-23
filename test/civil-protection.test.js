const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/civil-protection");
const DR = require("../modules/deadline-rules");

const journal = () => [
  { id: "j1", at: "2026-11-02T21:15", text: "He followed me home and said he would hurt me.", where: "Elm St", who: ["Neighbor"], exhibits: ["ex-1"] },
  { id: "j2", at: "2026-10-01T08:00", text: "Forty calls in one night.", where: "", who: [], exhibits: [] }
];

test("state is read-only; set keeps only journal ids and known relief", () => {
  const c = { journal: journal() };
  assert.equal(C.state(c).kind, "family");
  assert.equal(c.civilProtection, undefined);
  C.set(c, { kind: "stalking", incidents: ["j1", "nope"], relief: ["noContact", "bogus"], hearingOn: "bad" });
  assert.deepEqual(c.civilProtection.incidents, ["j1"]);
  assert.deepEqual(c.civilProtection.relief, ["noContact"]);
  assert.equal(c.civilProtection.hearingOn, "");
  C.toggle(c, "incidents", "j2", true);
  assert.deepEqual(C.incidents(c).map(e => e.id), ["j2", "j1"]);
  assert.ok(!C.reliefFor("stalking").includes("custody"));
  assert.ok(C.reliefFor("family").includes("custody"));
});

test("warnings: relationship, relief, pattern, hearing, service, extension", () => {
  const c = { journal: journal() };
  C.set(c, { kind: "family", relationship: "other" });
  let w = C.warnings(c, { law: "GA", today: "2026-11-10" });
  assert.match(w[0], /call 911/);
  assert.ok(w.some(x => /stalking order may fit/.test(x)));
  assert.ok(w.some(x => /Pick the incidents/.test(x)));
  C.set(c, { kind: "stalking", relief: ["custody"], incidents: ["j1"], filedOn: "2026-11-05" });
  w = C.warnings(c, { law: "GA", today: "2026-11-10" });
  assert.ok(w.some(x => /Temporary custody.*only available with a family violence order/.test(x)));
  assert.ok(w.some(x => /pattern/.test(x)));
  assert.ok(w.some(x => /within 30 days of filing \(by 2026-12-05\)/.test(x)));
  C.set(c, { hearingOn: "2026-11-20" });
  assert.ok(C.warnings(c, { today: "2026-11-10" }).some(x => /must be served/.test(x)));
  C.set(c, { outcome: "granted", expiresOn: "2026-12-01" });
  assert.ok(C.warnings(c, { today: "2026-11-21" }).some(x => /ends on 2026-12-01\. To extend/.test(x)));
  assert.ok(C.resources({ law: "GA" }).some(r => /33-HAVEN/.test(r.contact)));
  assert.ok(!C.resources().some(r => /33-HAVEN/.test(r.contact)));
});

test("petition lists incidents oldest first with exhibits; deadlines", () => {
  const c = { journal: journal(), caseInfo: { jurisdiction: "GA" } };
  C.set(c, { kind: "family", relationship: "spouse", respondent: "Sam Roe", incidents: ["j1", "j2"], relief: ["stayAway", "residence"], filedOn: "2026-11-05" });
  const html = C.petitionHtml(c, { law: "GA", labelOf: id => (id === "ex-1" ? "Exhibit 4" : id) });
  assert.match(html, /against Sam Roe under O\.C\.G\.A\. § 19-13-1/);
  assert.ok(html.indexOf("Forty calls") < html.indexOf("followed me home"));
  assert.match(html, /at Elm St: He followed me home.*Present: Neighbor\. \(See Exhibit 4\.\)/);
  assert.match(html, /\(1\) stay at least .* \(2\) vacate the shared residence/);
  let d = C.deadlineEntries(c, { law: "GA" });
  assert.deepEqual(d.map(x => [x.id, x.due]), [["cpo-hearing", "2026-12-05"]]);
  C.set(c, { hearingOn: "2026-11-25", outcome: "granted", expiresOn: "2027-11-25" });
  d = C.deadlineEntries(c, { law: "GA" });
  assert.deepEqual(d.map(x => [x.id, x.due]), [["cpo-hearing", "2026-11-25"], ["cpo-extend", "2027-11-11"]]);
  assert.deepEqual(C.deadlineEntries({}), []);
  assert.ok(DR.list(c, { now: "2026-11-21" }).some(x => /Protective order ends/.test(x.title)));
});

test("incidents are picked from Testify notes (the journal is part of Testify); archived notes are not offered", () => {
  const c = { testify: [
    { id: "T1", text: "He came to the door", at: "2026-05-02T21:15", where: "12 Elm St", who: ["Dana Reyes"], files: ["ex-1"], createdAt: "2026-05-03T01:20:00.000Z" },
    { id: "T2", text: "Shopping list", createdAt: "2026-05-04T10:00:00.000Z", archived: true },
    { id: "T3", text: "Forty texts in an hour", createdAt: "2026-04-30T12:00:00.000Z" }] };
  assert.deepStrictEqual(C.notes(c).map(n => n.id), ["T1", "T3"]);
  C.set(c, { incidents: ["T1", "T2", "T3", "J9"] });
  assert.deepStrictEqual(C.state(c).incidents, ["T1", "T3"]);
  const picked = C.incidents(c);
  assert.deepStrictEqual(picked.map(n => n.id), ["T3", "T1"]);   // oldest first; a note with no "when" goes by when it was written
  assert.deepStrictEqual([picked[1].where, picked[1].who, picked[1].exhibits], ["12 Elm St", ["Dana Reyes"], ["ex-1"]]);
});
