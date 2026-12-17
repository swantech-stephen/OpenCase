const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/police-misconduct");
const DeadlineRules = require("../modules/deadline-rules");

test("record, officers and validation", () => {
  const c = { caseInfo: { jurisdiction: "GA" } };
  assert.ok(P.set(c, { happenedOn: "6/1/2026" }).error);
  assert.ok(P.set(c, { agencyKind: "army" }).error);
  P.set(c, { happenedOn: "2026-06-01", place: "Main St", agency: "Example Police Department", agencyKind: "city", force: true, bodycam: "on", narrative: "pushed to the ground" });
  assert.ok(P.addOfficer(c, {}).error);
  const { officer } = P.addOfficer(c, { name: "Officer Doe", badge: "1234", did: "pushed me" });
  P.addOfficer(c, { car: "57" });
  assert.strictEqual(P.read(c).officers.length, 2);
  assert.ok(P.removeOfficer(c, "nope").error);
  P.removeOfficer(c, officer.id);
  assert.deepStrictEqual(P.read(c).officers.map(o => o.car), ["57"]);
  assert.strictEqual(P.read(c).force, true);
  assert.strictEqual(P.read(c).bodycam, true);
});

test("the § 1983 period comes from the state's personal injury period", () => {
  const c = { caseInfo: { jurisdiction: "TN" }, policeMisconduct: { happenedOn: "2026-02-28" } };
  assert.deepStrictEqual(P.period(c), { years: 1, cite: "Tenn. Code § 28-3-104", typed: false });
  assert.strictEqual(P.dates(c).limitBy, "2027-02-28");
  P.set(c, { piYears: "3" });
  assert.strictEqual(P.dates(c).limitBy, "2029-02-28");
  assert.strictEqual(P.period({ caseInfo: { jurisdiction: "ZZ" } }).years, 0);
  assert.ok(P.warnings({ caseInfo: { jurisdiction: "ZZ" } }).some(w => /Enter your state's personal injury time limit/.test(w)));
});

test("warnings follow the facts", () => {
  const w = c => P.warnings(c, { today: "2026-06-05" }).join("\n");
  const base = { caseInfo: { jurisdiction: "GA" }, policeMisconduct: { happenedOn: "2026-06-01", bodycam: true, charged: "pending", agencyKind: "county", injured: true } };
  assert.match(w(base), /criminal defense lawyer/);
  assert.match(w(base), /preservation demand.*before 2026-07-01/);
  assert.match(w(base), /notice of claim/);
  assert.match(w(base), /2 years \(O\.C\.G\.A\. § 9-3-33; check the statute\).*2028-06-01/);
  assert.match(w(base), /Get medical care/);
  base.policeMisconduct.charged = "convicted";
  assert.match(w(base), /Heck v\. Humphrey/);
  base.policeMisconduct.agencyKind = "federal";
  assert.match(w(base), /Standard Form 95/);
  assert.match(w(base), /Information, not legal advice\./);
});

test("drafts and deadlines", () => {
  const c = { caseInfo: { jurisdiction: "GA" }, policeMisconduct: { happenedOn: "2026-06-01", place: "Main <St>", agency: "Example PD", narrative: "pushed", complaintTo: "board" } };
  P.addOfficer(c, { name: "Officer Doe", badge: "1234" });
  const h = P.complaintHtml(c, { name: "Pat", today: "2026-06-03" });
  assert.match(h, /Civilian review board/);
  assert.match(h, /Officer Doe, badge 1234/);
  assert.match(h, /Main &lt;St&gt;/);
  assert.match(P.recordsHtml(c, { today: "2026-06-03" }), /body-worn camera/);
  assert.match(P.preservationHtml(c, { today: "2026-06-03" }), /suspend any routine deletion/);
  const ids = DeadlineRules.list(c, { now: "2026-06-02" }).map(d => d.id);
  assert.ok(ids.includes("pmc-preserve") && ids.includes("pmc-limit"));
  P.set(c, { preservationSentOn: "2026-06-02" });
  assert.ok(!P.deadlineEntries(c, { today: "2026-06-02" }).some(d => d.id === "pmc-preserve"));
});
