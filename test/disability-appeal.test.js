const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/disability-appeal");
const DeadlineRules = require("../modules/deadline-rules");

test("validation, decisions and appeal deadlines", () => {
  const c = {};
  assert.match(D.set(c, { program: "x" }).error, /Program/);
  assert.match(D.addDecision(c, {}).error, /level/);
  assert.match(D.addDecision(c, { level: "x" }).error, /Level/);
  assert.match(D.addSource(c, {}).error, /Name/);
  D.addDecision(c, { level: "initial", noticeOn: "2026-01-10" });
  D.addDecision(c, { level: "reconsideration", noticeOn: "2026-05-01", receivedOn: "2026-05-04" });
  D.addDecision(c, { level: "court", decision: "denied" });
  const a = D.appeals(c);
  assert.deepEqual(a.map(x => [x.nextLevel, x.form, x.received, x.due]), [["reconsideration", "SSA-561", "2026-01-15", "2026-03-16"], ["hearing", "HA-501", "2026-05-04", "2026-07-03"]]);
});

test("evidence deadline counts business days back", () => {
  const c = {};
  D.set(c, { hearingOn: "2026-03-16" }); // Monday
  assert.equal(D.evidenceDue(c), "2026-03-09");
});

test("warnings", () => {
  const c = {};
  D.set(c, { onsetOn: "2025-06-01", lastInsuredOn: "2024-12-31", hearingOn: "2026-04-20" });
  D.addDecision(c, { level: "initial", noticeOn: "2026-01-01" });
  D.addDecision(c, { level: "reconsideration", noticeOn: "2026-02-01", appealedOn: "2026-02-10" });
  D.addSource(c, { name: "Dr. Lee" });
  D.addSource(c, { name: "City Hospital", kind: "hospital", requestedOn: "2026-01-01" });
  const w = D.warnings(c, { today: "2026-04-01" }).join(" | ");
  assert.match(w, /reconsideration request was due 2026-03-07/);
  assert.match(w, /after the date last insured/);
  assert.match(w, /Dr\. Lee: records not asked for yet/);
  assert.match(w, /City Hospital: asked 2026-01-01, nothing received/);
  assert.match(w, /Send all evidence by 2026-04-13 .* not sent yet: Dr\. Lee, City Hospital/);
  assert.doesNotMatch(w, /hearing request was due/);
});

test("letters and outline", () => {
  const c = {};
  D.set(c, { claimant: "Jane <Roe>", claimNumber: "123-45-6789", office: "Atlanta Hearing Office", hearingOn: "2026-04-20", conditions: "Back injury" });
  D.addSource(c, { name: "Dr. Lee", kind: "specialist", from: "2025-01-01", receivedOn: "2026-02-01", treats: "spine" });
  D.addSource(c, { name: "City Hospital" });
  assert.match(D.recordsRequestHtml(c, "M2"), /45 C\.F\.R\. § 164\.524/);
  const e = D.evidenceLetterHtml(c);
  assert.match(e, /Jane &lt;Roe&gt;, claim number ending 6789/);
  assert.match(e, /Dr\. Lee \(specialist\), January 1, 2025/);
  assert.match(e, /from City Hospital and have not received/);
  const o = D.hearingOutlineHtml(c);
  assert.match(o, /Back injury/);
  assert.match(o, /Dr\. Lee: spine/);
  assert.match(o, /How long can you sit/);
});

test("deadlines and case kind", () => {
  const c = {};
  D.addDecision(c, { level: "initial", noticeOn: "2099-01-01" });
  D.set(c, { hearingOn: "2099-06-15" });
  const e = DeadlineRules.list(c, { now: new Date("2099-01-02T12:00:00Z") }).filter(x => /^ssa-/.test(x.kind));
  assert.deepEqual(e.map(x => [x.kind, x.due]).sort(), [["ssa-appeal", "2099-03-07"], ["ssa-evidence", "2099-06-08"]]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "Social Security denied my disability claim" } }).id, "disability");
});
