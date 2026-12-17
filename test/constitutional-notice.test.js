const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/constitutional-notice");
const DeadlineRules = require("../modules/deadline-rules");

test("finds drafts that attack a statute; reading adds nothing", () => {
  const c = { drafts: [
    { title: "Brief", html: "<p>The facts are simple.</p><p>O.C.G.A. &sect; 16-11-37 is unconstitutional because it is vague.</p>" },
    { title: "Motion", html: "<p>Defendant's conduct violated the Fourteenth Amendment.</p>" },
    { title: "Other", html: "<p>Under 42 U.S.C. § 1983, the officer violated the Fourth Amendment as applied by 18 U.S.C. § 242.</p>" }
  ] };
  const f = C.detect(c);
  assert.strictEqual(f.length, 2);
  assert.strictEqual(f[0].title, "Brief");
  assert.match(f[0].statute, /^O\.C\.G\.A\. § 16-11-37$/);
  assert.match(f[1].statute, /42 U\.S\.C\. § 1983/);
  assert.ok(!("constitutionalNotice" in c));
});

test("warnings, the notice and the 60-day window", () => {
  const c = {};
  let w = C.warnings(c, { today: "2027-01-01" });
  assert.ok(w.some(x => /Name the statute/.test(x)));
  assert.ok(w.some(x => /Rule 5\.1\(a\)|5\.1\(a\)/.test(x)));
  C.set(c, { statute: "28 U.S.C. § 1915(g)", level: "federal", challenge: "applied", paper: "Plaintiff's response", filedOn: "2027-01-04" });
  w = C.warnings(c, { today: "2027-01-05" });
  assert.ok(w.some(x => /Serve the notice/.test(x)));
  assert.ok(w.some(x => /may intervene until 2027-03-05/.test(x)));
  const h = C.noticeHtml(c, { party: "Plaintiff" });
  assert.match(h, /Plaintiff&#39;s response questions the constitutionality of 28 U\.S\.C\. § 1915\(g\)/);
  assert.match(h, /as applied to Plaintiff/);
  assert.match(C.agServiceHtml(c, { date: "2027-01-04" }), /Attorney General of the United States/);
  C.set(c, { certifiedOn: "2027-02-01" });
  assert.strictEqual(DeadlineRules.list(c, { now: "2027-01-05" }).find(e => e.id === "constitutional-intervene").due, "2027-04-02");
  const g = { caseInfo: { jurisdiction: "GA" }, constitutionalNotice: { statute: "x", filedOn: "2027-01-04" } };
  assert.ok(C.warnings(g, { law: "GA" }).some(x => /9-4-7\(c\)/.test(x)));
  assert.ok(!C.warnings(g, { law: "GA" }).some(x => /5\.1|2403/.test(x)));
  assert.doesNotMatch(C.noticeHtml(g, { law: "GA" }), /5\.1/);
  assert.ok(!DeadlineRules.list(g, { now: "2027-01-05" }).some(e => e.id === "constitutional-intervene"));
});
