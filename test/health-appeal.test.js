// Health insurance denial (#860): record, windows by plan kind, warnings, drafts and deadlines.
const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/health-appeal");
const DeadlineRules = require("../modules/deadline-rules");

test("set validates and reads back", () => {
  const c = {};
  assert.equal(H.read(c).planKind, "");
  assert.equal(c.healthAppeal, undefined);
  assert.match(H.set(c, { denialOn: "June 1" }).error, /YYYY-MM-DD/);
  assert.match(H.set(c, { planKind: "vision" }).error, /employer/);
  assert.match(H.set(c, { internalResult: "maybe" }).error, /approved or denied/);
  H.set(c, { planKind: "employer", request: "preService", item: "MRI", urgent: "on", denialOn: "2026-01-10" });
  assert.equal(H.read(c).urgent, true);
});

test("windows: job plan, Medicaid managed care, Medicare Advantage drug", () => {
  const c = {};
  H.set(c, { planKind: "employer", request: "claim", denialOn: "2026-01-10" });
  assert.equal(H.dates(c).appealBy, "2026-07-09", "180 days");
  H.set(c, { internalFiledOn: "2026-02-01" });
  assert.equal(H.dates(c).answerBy, "2026-04-02", "60 days for a claim");
  H.set(c, { urgent: true });
  assert.equal(H.dates(c).answerBy, "2026-02-04", "72 hours when urgent");
  H.set(c, { internalDecisionOn: "2026-02-03", internalResult: "denied" });
  assert.equal(H.dates(c).answerBy, "");
  assert.equal(H.dates(c).nextBy, "2026-06-03", "external review within 4 months");

  const m = {};
  H.set(m, { planKind: "medicaid", denialOn: "2026-03-01" });
  assert.equal(H.dates(m).appealBy, "2026-04-30", "60 days");
  assert.equal(H.dates(m).keepServiceBy, "2026-03-11");
  H.set(m, { internalFiledOn: "2026-03-05", internalDecisionOn: "2026-03-20", internalResult: "denied" });
  assert.equal(H.dates(m).nextBy, "2026-07-18", "fair hearing within 120 days");

  const d = {};
  H.set(d, { planKind: "medicareAdvantage", request: "drug", denialOn: "2026-05-01", internalFiledOn: "2026-05-02" });
  assert.equal(H.dates(d).appealBy, "2026-07-05", "65 days");
  assert.equal(H.dates(d).answerBy, "2026-05-09", "7 days for a Part D drug");
  H.set(d, { request: "preService", internalDecisionOn: "2026-05-20", internalResult: "denied" });
  assert.equal(H.dates(d).nextBy, "", "the plan forwards a medical service itself");
});

test("warnings", () => {
  const c = {};
  assert.ok(H.warnings(c).some(w => /kind of plan/.test(w)));
  H.set(c, { planKind: "marketplace", denialOn: "2025-01-01", urgent: true });
  const w = H.warnings(c, { today: "2026-01-01" });
  assert.ok(w.some(x => /ended 2025-06-30/.test(x)));
  assert.ok(w.some(x => /expedited external review at the same time/.test(x)));
  assert.ok(w.some(x => /claim file/.test(x)));
  assert.ok(w.some(x => /doctor/.test(x)));
  assert.ok(w.some(x => /156\.122/.test(x)));
  assert.ok(w.some(x => /not legal advice/.test(x)));
  H.set(c, { internalFiledOn: "2025-02-01", internalDecisionOn: "2025-02-03", internalResult: "denied" });
  assert.ok(H.warnings(c, { today: "2025-03-01" }).some(x => /Next: external review by an independent reviewer, by 2025-06-03/.test(x)));
});

test("drafts", () => {
  const c = {};
  H.set(c, { planKind: "employer", plan: "Acme Health", memberId: "X1", item: "lumbar MRI", provider: "Dr. Lee", reason: "Not medically necessary", denialOn: "2026-01-10", urgent: true });
  const f = H.fileRequestHtml(c, { name: "Pat Doe", today: "2026-01-12" });
  assert.match(f, /free of charge/);
  assert.match(f, /lumbar MRI from Dr\. Lee/);
  const a = H.appealHtml(c, { name: "Pat Doe" });
  assert.match(a, /EXPEDITED Appeal/);
  assert.match(a, /"Not medically necessary\."/);
  assert.match(a, /72 hours/);
  H.set(c, { internalDecisionOn: "2026-02-01", internalResult: "denied" });
  assert.match(H.externalReviewHtml(c), /Request for external review/);
  H.set(c, { planKind: "medicaid" });
  assert.match(H.externalReviewHtml(c), /state fair hearing/);
});

test("deadlines", () => {
  const c = {};
  H.set(c, { planKind: "medicaid", denialOn: "2026-03-01" });
  assert.deepEqual(H.deadlineEntries(c, { today: "2026-03-02" }).map(e => e.id), ["hap-appeal", "hap-continue"]);
  H.set(c, { internalFiledOn: "2026-03-05" });
  assert.deepEqual(H.deadlineEntries(c, { today: "2026-03-06" }).map(e => e.id), ["hap-answer"]);
  assert.ok(DeadlineRules.list(c, { now: "2026-03-06" }).some(e => e.id === "hap-answer"));
  assert.deepEqual(H.deadlineEntries({}), []);
});

test("case kind: a health plan denial, not a property insurance claim", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "My health insurance denied prior authorization for surgery." } }).id, "healthappeal");
  assert.equal(K.suggest({ caseInfo: { summary: "The adjuster lowballed my roof claim under the policy." } }).id, "insurance");
});
