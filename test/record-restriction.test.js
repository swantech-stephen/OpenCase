const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/record-restriction");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and records", () => {
  const c = {};
  assert.match(R.set(c, { state: "ZZ" }).error, /State/);
  assert.match(R.addRecord(c, {}).error, /charge/);
  assert.match(R.addRecord(c, { charge: "x", outcome: "maybe" }).error, /Outcome/);
  assert.match(R.addRecord(c, { charge: "x", arrestOn: "1/2/2020" }).error, /arrestOn/);
  const a = R.addRecord(c, { charge: "Theft by taking" }).arrest;
  assert.equal(a.outcome, "pending");
  assert.match(R.addRequest(c, { recordId: "A9" }).error, /No record/);
  const q = R.addRequest(c, { recordId: "A1", sentOn: "2026-01-02" }).request;
  assert.equal(q.status, "pending");
  R.remove(c, "records", "A1");
  assert.equal(R.read(c).requests.length, 0);
});

test("Georgia: dismissal now, misdemeanor after 4 years, felony not", () => {
  const c = {};
  R.set(c, { state: "GA", name: "Jane Roe" });
  R.addRecord(c, { charge: "Possession", outcome: "dismissed", dispositionOn: "2024-05-01", caseNumber: "24-1" });
  R.addRecord(c, { charge: "Shoplifting", outcome: "convicted", level: "misdemeanor", dispositionOn: "2022-01-10", sentenceDoneOn: "2023-01-10", caseNumber: "22-9" });
  R.addRecord(c, { charge: "Burglary", outcome: "convicted", level: "felony" });
  const rv = R.review(c, { today: "2026-06-01" });
  assert.deepEqual(rv.map(x => [x.earliest, x.ready]), [["2024-05-01", true], ["2027-01-10", false], ["", null]]);
  assert.match(rv[2].note, /Felony convictions are generally not eligible/);
  assert.deepEqual(rv[2].missing, ["the disposition date", "the date the sentence was finished", "the case number"]);
  const w = R.warnings(c, { today: "2026-06-01" }).join(" | ");
  assert.match(w, /Shoplifting: the waiting period may not end until 2027-01-10/);
  assert.match(w, /Burglary: still need/);
  assert.match(w, /O\.C\.G\.A\. § 35-3-37/);
  assert.match(w, /certified disposition/);
});

test("warnings: no state, pending case, granted order", () => {
  const c = {};
  R.addRecord(c, { charge: "DUI" });
  R.addRequest(c, { kind: "court", status: "granted", decidedOn: "2026-01-01" });
  const w = R.warnings(c).join(" | ");
  assert.match(w, /Pick the state/);
  assert.match(w, /pending case usually blocks/);
  assert.match(w, /background check companies may still have/);
});

test("letters", () => {
  const c = {};
  R.set(c, { state: "FL", name: "Jane <Roe>", dob: "1990-03-04" });
  R.addRecord(c, { charge: "Trespass", agency: "Orlando PD", arrestOn: "2025-01-01", outcome: "nolle", dispositionOn: "2025-03-01", caseNumber: "25-MM-1" });
  R.addRequest(c, { recordId: "A1", kind: "court", status: "granted", decidedOn: "2026-02-01" });
  const r = R.requestHtml(c, { to: "State Attorney", today: "2026-01-05" });
  assert.match(r, /Jane &lt;Roe&gt;, date of birth March 4, 1990/);
  assert.match(r, /Trespass, case no\. 25-MM-1, arrested by Orlando PD on January 1, 2025; nolle prossed \/ dropped on March 1, 2025/);
  assert.match(r, /§ 943\.0585/);
  const p = R.petitionOutlineHtml(c);
  assert.match(p, /Trespass: on or after March 1, 2025/);
  assert.match(p, /Information, not legal advice/);
  const b = R.backgroundDisputeHtml(c, { company: "CheckCo" });
  assert.match(b, /order dated February 1, 2026/);
  assert.match(b, /15 U\.S\.C\. § 1681i/);
});

test("deadlines and case kind", () => {
  const c = {};
  R.set(c, { state: "NC" });
  R.addRecord(c, { charge: "Larceny", outcome: "convicted", level: "misdemeanor", dispositionOn: "2097-01-01", sentenceDoneOn: "2098-06-01", caseNumber: "1" });
  R.addRequest(c, { kind: "background", to: "CheckCo", sentOn: "2099-01-01" });
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => /^record-/.test(x.kind));
  assert.deepEqual(e.map(x => [x.kind, x.due]).sort(), [["record-dispute", "2099-01-31"], ["record-eligible", "2103-06-01"]]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I want to get my old arrest expunged" } }).id, "record");
});
