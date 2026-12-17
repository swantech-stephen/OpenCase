const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/matter-of-law");
const B = require("../modules/case-board");
const DR = require("../modules/deadline-rules");

const base = role => {
  const c = { partyRole: role, counts: [{ id: "c1", title: "Negligence" }], timeline: [{ uid: "ev1", date: "2026-01-01", text: "Store knew of the spill", status: "Admitted" }] };
  const a = B.addElement(c, "c1", "the defendant owed a duty").element;
  const b = B.addElement(c, "c1", "the plaintiff was damaged").element;
  const ev = B.addCard(c, "event", "ev1");
  B.connect(c, ev.id, B.addCard(c, "element", a.id).id, "proves");
  return { c, a, b };
};

test("suggestions: a defendant gets the unproved elements, a plaintiff the admitted ones", () => {
  let { c, a, b } = base("defendant");
  let s = M.suggestions(c);
  assert.deepEqual(s.map(x => [x.elementId, x.strength]), [[b.id, "strong"]]);
  assert.match(s[0].text, /Count 1 \(Negligence\): no legally sufficient evidence that the plaintiff was damaged/);
  assert.equal(c.matterOfLaw, undefined);
  M.addGround(c, { elementId: b.id, text: s[0].text });
  assert.equal(M.suggestions(c).length, 0);
  assert.equal(M.addGround(c, { elementId: b.id, text: "x" }).existing, true);
  ({ c, a } = base("plaintiff"));
  s = M.suggestions(c);
  assert.deepEqual(s.map(x => x.elementId), [a.id]);
  assert.match(s[0].text, /the defendant owed a duty is admitted/);
});

test("only grounds raised before the jury can be renewed; deadline 28 / 30 days", () => {
  const c = { partyRole: "defendant" };
  assert.match(M.addGround(c, {}).error, /Say what the ground is/);
  M.addGround(c, { text: "No evidence of damages", why: "No bills or testimony." });
  M.addGround(c, { text: "No evidence of notice" });
  let w = M.warnings(c, { today: "2099-01-01" });
  assert.ok(w.some(x => /before the case goes to the jury \(Fed\. R\. Civ\. P\. 50\(a\)\)/.test(x)));
  assert.ok(w.some(x => /Say why there's no evidence for "No evidence of notice"/.test(x)));
  M.setGround(c, "G1", { raisedOn: "2099-03-01" });
  assert.ok(M.warnings(c).some(x => /close of all the evidence/.test(x)));
  M.set(c, { judgmentOn: "2099-03-10" });
  assert.equal(M.renewBy(c), "2099-04-07");
  assert.equal(M.renewBy(c, { law: "GA" }), "2099-04-09");
  assert.deepEqual(M.renewable(c).map(g => g.id), ["G1"]);
  w = M.warnings(c, { today: "2099-03-11" });
  assert.ok(w.some(x => /1 ground wasn't raised before the verdict/.test(x)));
  assert.ok(w.some(x => /by 2099-04-07 \(it can't be extended\)/.test(x)));
  assert.ok(M.warnings(c, { today: "2099-05-01" }).some(x => /was due by 2099-04-07/.test(x)));
  assert.equal(DR.list(c, { now: "2099-03-10" }).find(x => x.id === "jmol-renew").due, "2099-04-07");
});

test("script and motions: renewed motion drops grounds not raised; GA names", () => {
  const c = { partyRole: "defendant" };
  M.addGround(c, { text: "No evidence of damages", why: "No bills <or> testimony.", cite: "Tr. 2:45", raisedOn: "2099-03-01" });
  M.addGround(c, { text: "No evidence of notice" });
  M.set(c, { newTrial: true });
  assert.match(M.scriptText(c, { law: "GA", party: "Defendant", other: "Plaintiff" }), /moves for a directed verdict under O\.C\.G\.A\. § 9-11-50\(a\)[\s\S]*1\. No evidence of damages\. No bills <or> testimony\./);
  const first = M.motionHtml(c, { party: "Defendant" });
  assert.match(first, /No evidence of notice/);
  assert.match(first, /No bills &lt;or&gt; testimony\. \(Tr\. 2:45\)/);
  const renewed = M.motionHtml(c, { law: "GA", party: "Defendant", renewed: true });
  assert.doesNotMatch(renewed, /No evidence of notice/);
  assert.match(renewed, /judgment notwithstanding the verdict under O\.C\.G\.A\. § 9-11-50\(b\), and in the alternative for a new trial under O\.C\.G\.A\. § 5-5-40/);
  assert.match(renewed, /raised on 2099-03-01/);
});
