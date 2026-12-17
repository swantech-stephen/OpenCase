// Traffic ticket (#854): record, choices, warnings, drafts and deadlines.
const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/traffic-ticket");
const DeadlineRules = require("../modules/deadline-rules");

test("set validates and reads back", () => {
  const c = {};
  assert.equal(T.read(c).method, "");
  assert.equal(c.trafficTicket, undefined, "reading doesn't add the record");
  assert.match(T.set(c, { courtDate: "next week" }).error, /YYYY-MM-DD/);
  assert.match(T.set(c, { method: "guess" }).error, /radar/);
  const r = T.set(c, { number: "A123", fine: "$185.50", points: "4", speed: "52", limit: "35", method: "radar", cdl: "on", courtDate: "2027-02-01" });
  assert.equal(r.ticket.fine, 18550);
  assert.equal(r.ticket.points, 4);
  assert.equal(r.ticket.cdl, true);
  assert.match(T.addEvidence(c, { kind: "photo" }).error, /Describe/);
  const e = T.addEvidence(c, { kind: "photo", note: "Speed limit sign hidden by a tree" }).evidence;
  assert.equal(T.read(c).evidence.length, 1);
  assert.equal(T.removeEvidence(c, e.id), true);
  assert.equal(T.read(c).evidence.length, 0);
});

test("warnings and choices", () => {
  const c = {};
  assert.ok(T.warnings(c).some(w => /court date/.test(w)));
  T.set(c, { answerBy: "2027-01-05", cdl: true, choice: "notGuilty", method: "lidar", speed: "80", limit: "55" });
  const w = T.warnings(c, { today: "2027-01-10" });
  assert.ok(w.some(x => /has passed/.test(x)));
  assert.ok(w.some(x => /384\.226/.test(x)));
  assert.ok(w.some(x => /officer's records/.test(x)));
  assert.ok(w.some(x => /25 mph over/.test(x)));
  assert.ok(w.some(x => /not legal advice/.test(x)));
  T.set(c, { licenseStatus: "suspended", licenseReason: "fines" });
  assert.ok(T.warnings(c).some(x => /Court fines and fees/.test(x)));
  assert.ok(T.warnings(c).some(x => /separate offense/.test(x)));
  const o = T.options(c);
  assert.deepEqual(o.map(x => x.id), ["pay", "notGuilty", "school", "noContest", "time"]);
  assert.equal(o.find(x => x.picked).id, "notGuilty");
});

test("drafts", () => {
  const c = {};
  T.set(c, { number: "A123", offense: "Speeding", statute: "O.C.G.A. § 40-6-181", court: "Municipal Court of Decatur", issuedOn: "2026-12-01", method: "radar", officer: "Ofc. Lane", courtDate: "2027-01-05", missedOn: "2027-01-05", missedReason: "the notice went to my old address", speed: "52", limit: "35" });
  T.addEvidence(c, { kind: "diagram", note: "Where the patrol car was parked" });
  const plea = T.notGuiltyPleaHtml(c, { name: "Pat Doe" });
  assert.match(plea, /pleads not guilty to Speeding \(O\.C\.G\.A\. § 40-6-181\), cited on December 1, 2026/);
  assert.match(plea, /STATE v\. Pat Doe/);
  assert.match(plea, /MUNICIPAL COURT OF DECATUR/);
  const rec = T.recordsRequestHtml(c, { name: "Pat Doe" });
  assert.match(rec, /tuning-fork/);
  assert.match(rec, /Ofc\. Lane/);
  assert.match(T.resetMotionHtml(c), /old address/);
  const out = T.trialOutlineHtml(c);
  assert.match(out, /going 52 in a 35 zone, measured by radar/);
  assert.match(out, /Where the patrol car was parked/);
  assert.match(out, /tuning forks/);
});

test("deadlines", () => {
  const c = {};
  T.set(c, { answerBy: "2027-01-05", courtDate: "2027-01-20", trialOn: "2027-03-01" });
  assert.deepEqual(T.deadlineEntries(c, { today: "2027-01-01" }).map(e => e.id), ["trf-answer", "trf-court", "trf-trial"]);
  T.set(c, { pleaFiledOn: "2027-01-02" });
  assert.deepEqual(T.deadlineEntries(c, { today: "2027-01-10" }).map(e => e.id), ["trf-court", "trf-trial"]);
  assert.ok(DeadlineRules.list(c, { now: "2027-01-10" }).some(d => d.id === "trf-court"));
  assert.deepEqual(T.deadlineEntries({}), []);
});

test("case kind: a ticket to fight, unpaid fines still go to Court fines", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I got a speeding ticket and the officer used radar." } }).id, "traffic");
  assert.equal(K.suggest({ caseInfo: { summary: "I can't pay my traffic ticket and my license suspended, need a payment plan." } }).id, "courtdebt");
});

test("the fine stays the same across saves", () => {
  const c = {};
  T.set(c, { fine: "185" });
  T.set(c, { number: "B1" });
  T.set(c, { points: 2 });
  assert.equal(T.read(c).fine, 18500);
  assert.equal(T.read({ trafficTicket: { fine: "40.25" } }).fine, 4025, "an older record typed in dollars");
});
