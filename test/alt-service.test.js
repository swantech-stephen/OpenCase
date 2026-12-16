// Service another way (#554): tries, searches, the diligence check, the deadline and the drafts
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../modules/alt-service");
const R = require("../modules/deadline-rules");

const base = (jurisdiction = "US") => ({ partyRole: "plaintiff", caseInfo: { plaintiff: "Pat Lee", defendant: "Bob Ray a/k/a Bobby R", jurisdiction }, service: [] });
const tries = c => [["2026-01-10", "09:15", "no-answer"], ["2026-01-14", "18:40", "not-home"], ["2026-01-21", "11:00", "evaded"]]
  .map(([on, time, result]) => A.addAttempt(c, { party: "Bob Ray", on, time, where: "12 Oak St, Macon", by: "Sam Server", result }));

test("tries and searches are kept in date order with ids; bad input is refused", () => {
  const c = base();
  assert.equal(A.addAttempt(c, { party: "", on: "2026-01-10" }).error, "Name who the server tried to serve.");
  assert.equal(A.addAttempt(c, { party: "Bob Ray", on: "" }).error, "Give the date of the try.");
  A.addAttempt(c, { party: "Bob Ray", on: "1/20/2026", time: "7:05", result: "bogus" });
  A.addAttempt(c, { party: "Bob Ray", on: "2026-01-10" });
  assert.deepEqual(c.altService.attempts.map(a => [a.id, a.on, a.time, a.result]), [["A2", "2026-01-10", "", "other"], ["A1", "2026-01-20", "07:05", "other"]]);
  assert.equal(A.addSearch(c, { what: "" }).error.startsWith("Say what you searched"), true);
  assert.equal(A.addSearch(c, { what: "county property records" }).search.id, "Q1");
  assert.equal(A.remove(c, "A1"), true);
  assert.equal(A.remove(c, "Q1"), true);
  assert.equal(A.remove(c, "Z9"), false);
});

test("the diligence check names what's missing until the tries look diligent", () => {
  const c = base();
  assert.deepEqual(A.parties(c), ["Bob Ray"], "a/k/a names are one party");
  const before = JSON.stringify(c);
  assert.equal(A.diligence(c, "Bob Ray").ready, false);
  assert.equal(JSON.stringify(c), before, "checking doesn't change the case");
  tries(c);
  let d = A.diligence(c, "Bob Ray");
  assert.deepEqual(d.checks.filter(x => !x.ok).map(x => x.id), ["search"]);
  A.addSearch(c, { what: "the post office for a forwarding address", on: "2026-01-22", found: "none on file" });
  d = A.diligence(c, "Bob Ray");
  assert.equal(d.ready, true);
  assert.equal(d.attempts.length, 3);
  assert.equal(A.diligence(c, "Someone Else").attempts.length, 0);
});

test("federal: the 90-day deadline joins the deadline list and is done once served", () => {
  const c = base();
  A.set(c, { complaintFiledOn: "2026-01-05" });
  const entry = R.list(c, { now: "2026-02-01" }).find(e => e.type === "service");
  assert.deepEqual([entry.title, entry.due, entry.rule, entry.done], ["Serve Bob Ray with the summons and complaint", "2026-04-05", "Fed. R. Civ. P. 4(m)", false]);
  c.service.push({ id: "S1", direction: "by-us", kind: "complaint", party: "Bob Ray", on: "2026-03-01" });
  assert.equal(A.deadlineEntries(c)[0].done, true);
  assert.equal(A.diligence(c, "Bob Ray").served, true);
  const ga = base("GA");
  A.set(ga, { complaintFiledOn: "2026-01-05" });
  assert.deepEqual(A.deadlineEntries(ga), [], "Georgia has no fixed day count");
});

test("the motion, declaration and order: the tries listed, the rule by court, slots elsewhere, escaped", () => {
  const c = base("GA");
  tries(c);
  c.altService.attempts[0].note = "Neighbor said <he> moved & left";
  const m = A.motionBody(c, { method: "publication", filer: "Pat Lee" });
  assert.match(m, /Pat Lee asks the Court for leave to serve Bob Ray by publication of the summons/);
  assert.match(m, /On January 10, 2026 at 9:15 a\.m\., Sam Server tried to serve Bob Ray at 12 Oak St, Macon\. No one answered\. Neighbor said &lt;he&gt; moved &amp; left/);
  assert.match(m, /O\.C\.G\.A\. § 9-11-4\(f\)\(1\)\(A\)/);
  assert.doesNotMatch(m, /4\(m\)/);
  const us = base("US"); tries(us);
  assert.match(A.motionBody(us, { method: "email", filer: "Pat Lee" }), /Fed\. R\. Civ\. P\. 4\(e\)\(1\).*\[The state rule/s);
  assert.match(A.motionBody(base("XX"), { method: "other" }), /\[The rule in your court/);
  const dec = A.declarationBody(c, { role: "Plaintiff", signer: "Pat Lee" });
  assert.match(dec, /I, Pat Lee, declare:/);
  assert.match(dec, /I am the Plaintiff in this case\./);
  assert.match(dec, /under penalty of perjury/);
  const order = A.proposedOrderBody(us, { method: "email", filer: "Pat Lee" });
  assert.match(order, /GRANTED\. Pat Lee may serve Bob Ray by email or text message/);
  assert.match(order, /time to serve is extended/);
});
