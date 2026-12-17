const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/pseudonym");

test("state is read-only; set cleans values", () => {
  const c = {};
  assert.equal(P.state(c).name, "Jane Doe");
  assert.equal(c.pseudonym, undefined);
  P.set(c, { matters: ["sexual", "bad"], theyKnow: "yes", public: "false", name: "" });
  assert.deepEqual(c.pseudonym.matters, ["sexual"]);
  assert.equal(c.pseudonym.public, false);
  assert.equal(c.pseudonym.name, "Jane Doe");
  P.toggleMatter(c, "retaliation", true);
  P.toggleMatter(c, "sexual", false);
  assert.deepEqual(P.state(c).matters, ["retaliation"]);
});

test("factors and warnings", () => {
  const c = {};
  assert.ok(P.warnings(c).some(w => /Embarrassment/.test(w)));
  P.set(c, { matters: ["medical"], theyKnow: "no", public: true });
  const w = P.weigh(c);
  assert.equal(w.find(f => f.id === "intimacy").result, "for");
  assert.equal(w.find(f => f.id === "prejudice").result, "against");
  const warn = P.warnings(c);
  assert.ok(warn.some(x => /Weighs against: .*already knows.*made public/.test(x)));
  assert.ok(warn.some(x => /Only one factor/.test(x)));
  assert.ok(warn.some(x => /Plaintiff B v\. Francis/.test(x)));
  assert.ok(P.warnings(c, { law: "GA" }).some(x => /Rule 21/.test(x)));
});

test("finds the true name in drafts; motion and sealed notice", () => {
  const c = { drafts: [{ id: "d1", title: "Complaint", html: "<p>Mary  Smith alleges. MARY SMITH was hurt.</p>" }, { id: "d2", title: "Letter", html: "<p>Hello Marysmith</p>" }] };
  P.set(c, { trueName: "Mary Smith", matters: ["sexual", "retaliation"], harm: "She received threats after the incident.", theyKnow: "yes" });
  assert.deepEqual(P.mentions(c), [{ id: "d1", title: "Complaint", count: 2 }]);
  assert.ok(P.warnings(c).some(w => /still appears in 1 draft: Complaint \(2\)/.test(w)));
  const html = P.motionHtml(c, { party: "Plaintiff" });
  assert.match(html, /sexual assault or abuse; a real risk of harm/);
  assert.match(html, /who already knows Plaintiff's identity/);
  assert.match(html, /Fed\. R\. Civ\. P\. 10\(a\)/);
  assert.match(P.noticeHtml(c), /true name is Mary Smith/);
});

test("replaces the true name in drafts outside tags", () => {
  const c = { drafts: [{ id: "d1", title: "Complaint", html: '<p title="Mary Smith">Mary Smith alleges. MARY  SMITH was hurt.</p>' }] };
  P.set(c, { trueName: "Mary Smith", name: "Jane Doe" });
  assert.equal(P.replaceInDrafts(c), 2);
  assert.equal(c.drafts[0].html, '<p title="Mary Smith">Jane Doe alleges. Jane Doe was hurt.</p>');
  assert.deepEqual(P.mentions(c), []);
});
