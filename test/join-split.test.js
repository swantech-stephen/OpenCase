const test = require("node:test");
const assert = require("node:assert");
const JoinSplit = require("../modules/join-split");

test("consolidation warnings: other court, far-apart stages, different judges", () => {
  const c = {};
  assert.ok(JoinSplit.addRelated(c, {}).error);
  JoinSplit.addRelated(c, { caseNumber: "26-CV-2", court: "Superior Court of DeKalb County", caption: "Doe v. Acme", stage: "Ready for trial", judge: "Judge Smith" });
  const w = JoinSplit.warnings(c, { law: "GA", court: "Superior Court of Cobb County", stage: "Pleadings", judge: "Judge Jones" });
  assert.ok(w.some(x => /transferred first/.test(x)));
  assert.ok(w.some(x => /different stage/.test(x)));
  assert.ok(w.some(x => /Different judges/.test(x)));
  assert.ok(w.some(x => /cases share/.test(x)));
  JoinSplit.set(c, { common: ["Whether the dam failed"], related: [{ caseNumber: "26-CV-2", court: "Cobb County Superior Court", stage: "Discovery" }] });
  const w2 = JoinSplit.warnings(c, { law: "GA", court: "Superior Court of Cobb County", stage: "Pleadings" });
  assert.ok(!w2.some(x => /transferred first|different stage/.test(x)));
});

test("the three motions and the related-case notice", () => {
  const c = {};
  JoinSplit.set(c, { related: [{ caseNumber: "26-CV-2", caption: "Doe v. Acme", court: "N.D. Ga." }], common: ["Whether the recall notice was adequate"] });
  const m = JoinSplit.motionHtml(c, { law: "US", caseNumber: "26-CV-1" });
  assert.match(m, /42\(a\).*No\. 26-CV-1.*Doe v\. Acme, No\. 26-CV-2/s);
  assert.match(m, /1\. Whether the recall notice was adequate/);
  assert.match(JoinSplit.relatedNoticeHtml(c), /Doe v\. Acme, No\. 26-CV-2, N\.D\. Ga\./);
  JoinSplit.set(c, { kind: "sever", target: "the claims against Beta LLC", reasons: ["They arise from a separate 2024 contract."] });
  assert.match(JoinSplit.motionHtml(c, { law: "GA" }), /9-11-21.*9-11-20\(a\).*separate 2024 contract/s);
  JoinSplit.set(c, { kind: "separate", issues: ["Liability", "Damages"], reasons: ["Damages evidence would prejudice the liability question."] });
  assert.match(JoinSplit.motionHtml(c), /42\(b\).*1\. Liability.*2\. Damages/s);
  assert.ok(JoinSplit.warnings(c).some(x => /two juries/.test(x)));
});
