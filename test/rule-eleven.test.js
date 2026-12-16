const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/rule-eleven");
const Correspondence = require("../modules/correspondence");

test("self-check flags uncited facts and requests with no rule", () => {
  const html = `<p>On March 3, 2025, the defendant sent the plaintiff a text message. (Ex. 3.)</p>
    <p>The defendant never returned the deposit.</p>
    <p>On information and belief, the defendant kept the money.</p>
    <p>The plaintiff asks the Court to compel the responses.</p>
    <p>The plaintiff asks the Court to award fees under O.C.G.A. § 9-15-14.</p>`;
  const r = R.selfCheck(html, { law: "GA" });
  const bad = r.items.filter(i => !i.ok).map(i => i.text);
  assert.ok(bad.some(t => /never returned/.test(t)));
  assert.ok(bad.some(t => /compel/.test(t)));
  assert.ok(!bad.some(t => /text message|information and belief|9-15-14/.test(t)));
  assert.ok(r.duty);
});

test("safe harbor is 21 days under Rule 11 and none under Georgia's statute", () => {
  const c = { caseInfo: {} };
  const us = R.add(c, { law: "US", filing: "Motion to Dismiss", reasons: ["facts"] }).notice;
  const ga = R.add(c, { law: "GA", filing: "Answer", reasons: ["denials"] }).notice;
  assert.equal(us.id, "S1"); assert.equal(ga.id, "S2");
  assert.ok(R.add(c, { filing: "", reasons: ["facts"] }).error);
  assert.ok(R.add(c, { filing: "X", reasons: [] }).error);
  const out = R.markServed(c, "S1", { date: "2026-03-02", correspondence: Correspondence });
  assert.equal(out.fileAfter, "2026-03-23");
  R.markServed(c, "S1", { date: "2026-03-02", correspondence: Correspondence });
  assert.equal((c.correspondence || []).length, 1, "logged once");
  assert.ok((c.clerkCalendarEvents || []).some(e => e.date === "2026-03-23"));
  R.markServed(c, "S2", { date: "2026-03-02" });
  assert.equal(R.fileAfter(R.find(c, "S2")), "");
  R.setWithdrawn(c, "S1", true);
  assert.ok(!(c.clerkCalendarEvents || []).some(e => e.date === "2026-03-23" && !e.done && /S1/.test(e.title || "")) || R.find(c, "S1").withdrawn);
});

test("letter and motion name the filing", () => {
  const c = {};
  const e = R.add(c, { law: "US", filing: "Motion to Dismiss", reasons: ["law"], details: "Cites a repealed statute." }).notice;
  assert.match(R.letterHtml(e, { to: "Defendant", from: "Plaintiff" }), /Motion to Dismiss/);
  assert.match(R.motionBody(e, {}), /Motion to Dismiss/);
});
