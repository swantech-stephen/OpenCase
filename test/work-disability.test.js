// Disability benefits through work (#1000)
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../modules/work-disability");

const base = () => { const c = {}; W.set(c, { plan: "Acme LTD Plan", administrator: "Big Insurer", claimNo: "123", denialOn: "2026-10-01", reason: "review", lastWorked: "2026-03-15" }); return c; };

test("set validates", () => {
  const c = base();
  assert.match(W.set(c, { kind: "forever" }).error, /ltd, std, both/);
  assert.match(W.set(c, { reason: "nope" }).error, /reason is one of/);
  assert.match(W.set(c, { result: "maybe" }).error, /approved or denied/);
  assert.match(W.set(c, { denialOn: "10/1/2026" }).error, /YYYY-MM-DD/);
  assert.equal(W.set(c, { monthly: "$3,200.50" }).record.monthly, 320050);
  assert.equal(W.set(c, { extended: "on" }).record.extended, true);
  assert.equal(W.read({ workDisability: { kind: "x", ssdi: "y" } }).kind, "ltd");
});

test("stages and dates follow the claim rules", () => {
  const c = base();
  let A = W.analysis(c, { today: "2026-11-01" });
  assert.equal(A.stage, "denied"); assert.equal(A.appealDue, "2027-03-30"); assert.equal(A.appealLate, false);
  assert.equal(W.analysis(c, { today: "2027-04-01" }).appealLate, true);
  W.set(c, { appealBy: "2027-04-15" });
  assert.equal(W.analysis(c).appealDue, "2027-04-15");
  W.set(c, { appealedOn: "2027-03-01" });
  A = W.analysis(c, { today: "2027-03-10" });
  assert.equal(A.stage, "appealed"); assert.equal(A.decisionDue, "2027-04-15");
  W.set(c, { extended: true });
  assert.equal(W.analysis(c).decisionDue, "2027-05-30");
  assert.equal(W.analysis(c, { today: "2027-06-01" }).decisionLate, true);
  W.set(c, { result: "denied", suitBy: "2029-01-01" });
  assert.equal(W.analysis(c).stage, "final");
  assert.match(W.warnings(c).join(" "), /filed by 2029-01-01/);
});

test("evidence: add, mark sent, remove", () => {
  const c = base();
  assert.match(W.addEvidence(c, {}).error, /Say what/);
  assert.match(W.addEvidence(c, { what: "x", dated: "soon" }).error, /dated/);
  W.addEvidence(c, { what: "Letter on limits", source: "Dr. Lin", dated: "2026-11-01" });
  W.addEvidence(c, { what: "FCE" });
  assert.deepEqual(W.analysis(c).unsent, ["E1", "E2"]);
  assert.match(W.markSent(c, "E1", "").error, /YYYY-MM-DD/);
  W.markSent(c, "E1", "2026-12-01");
  assert.deepEqual(W.analysis(c).unsent, ["E2"]);
  assert.match(W.warnings(c, { today: "2026-11-01" }).join(" "), /not yet sent to the plan: E2/);
  assert.equal(W.removeEvidence(c, "E2").removed, "E2");
  assert.match(W.removeEvidence(c, "E9").error, /No evidence/);
});

test("warnings", () => {
  const c = base(); W.set(c, { ssdi: "approved" });
  const w = W.warnings(c, { today: "2026-11-01" }).join("\n");
  assert.match(w, /governed by ERISA/); assert.match(w, /Appeal by 2027-03-30/); assert.match(w, /claim file/); assert.match(w, /never examined you/); assert.match(w, /Social Security found you disabled/);
  W.set(c, { fileAskedOn: "2026-10-05" });
  assert.match(W.warnings(c, { today: "2026-11-01" }).join(" "), /1132\(c\)/);
  assert.equal(W.warnings({}).at(-1), "Information, not legal advice.");
});

test("drafts list evidence and escape", () => {
  const c = base(); W.set(c, { plan: "<i>Acme</i>", ssdi: "approved" });
  W.addEvidence(c, { what: "Letter on limits", source: "Dr. Lin", dated: "2026-11-01" });
  const a = W.appealHtml(c, { name: "Pat", today: "2026-12-01" });
  assert.match(a, /&lt;i&gt;Acme/); assert.doesNotMatch(a, /<i>Acme/);
  assert.match(a, /Letter on limits<\/strong>|Letter on limits, from Dr\. Lin, dated November 1, 2026/);
  assert.match(a, /Social Security Administration has found me disabled/);
  assert.match(a, /paper review by the plan's doctor|based on: paper review/);
  assert.match(W.fileHtml(c, {}), /2560\.503-1\(h\)\(2\)\(iii\)/);
  assert.match(W.extensionHtml(c, { today: "2026-12-01" }), /due March 30, 2027/);
});

test("deadline entries", () => {
  const c = base();
  assert.deepEqual(W.deadlineEntries(c).map(d => [d.id, d.due]), [["wdc-appeal", "2027-03-30"]]);
  W.set(c, { appealedOn: "2027-03-01" });
  assert.deepEqual(W.deadlineEntries(c).map(d => [d.id, d.due]), [["wdc-decision", "2027-04-15"]]);
  W.set(c, { result: "denied", suitBy: "2029-01-01" });
  assert.deepEqual(W.deadlineEntries(c).map(d => d.id), ["wdc-suit"]);
});
