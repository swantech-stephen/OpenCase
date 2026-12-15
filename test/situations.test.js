const test = require("node:test");
const assert = require("node:assert");
const Situations = require("../modules/situations");
const MotionBuilder = require("../modules/motion-builder");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { jurisdiction: "GA", plaintiff: "Ann Lee", defendant: "Bob Ray" },
  documents: [], documentRequests: [{ id: "r1", number: 1, text: "All texts with Carl.", response: "Objection, overly broad and private.", servedBy: "PLAINTIFF" }],
  correspondence: [], service: [], drafts: []
});

test("the protective order walkthrough starts at adding their motion and follows the case", () => {
  const cd = base();
  let w = Situations.walk("protective-order-compel", cd);
  assert.equal(Situations.current(w).id, "their-motion");
  assert.match(w.disclaimer, /not legal advice/);
  assert.equal(w.rules.protective, "O.C.G.A. § 9-11-26(c)");

  cd.documents.push({ id: "Exhibit 1", name: "Def Motion for Protective Order.pdf", tags: [], pages: [{ rawText: "Defendant moves for a protective order because the texts are private." }] });
  cd.service.push({ direction: "on-us", paper: "Motion for Protective Order", kind: "motion", on: "2099-01-02" });
  w = Situations.walk("protective-order-compel", cd);
  const by = Object.fromEntries(w.steps.map(s => [s.id, s]));
  assert.equal(by["their-motion"].done, true);
  assert.equal(by.deadline.due, "2099-02-01");
  assert.match(by.deadline.note, /check it/);
  assert.equal(by["what-they-refuse"].done, true); // the objection-only answer counts
  assert.equal(Situations.current(w).id, "confer");

  cd.correspondence.push({ id: "c1", type: "conference", date: "2099-01-05", requests: [] });
  cd.drafts.push({ title: "Response to Motion for Protective Order and Motion to Compel" });
  w = Situations.walk("protective-order-compel", cd);
  const done = Object.fromEntries(w.steps.map(s => [s.id, s.done]));
  assert.equal(done.confer, true);
  assert.equal(done.draft, true);
  assert.equal(done.exhibits, null);
});

test("steps say to check the rules and never tell the person what they must do", () => {
  const w = Situations.walk("protective-order-compel", { caseInfo: { jurisdiction: "US" } });
  const text = w.steps.map(s => `${s.title} ${s.what}`).join(" ");
  assert.doesNotMatch(text, /\byou (must|should)\b|\bI advise\b|\bmy advice\b/i);
  assert.match(w.steps.find(s => s.id === "deadline").what, /local rules/);
  w.steps.forEach(s => { assert.ok(s.ask && s.actions.length, s.id); });
});

test("the motion builder's protective-order response reads their motion and the refused requests", () => {
  const cd = base();
  cd.documents.push({ id: "Exhibit 1", name: "Motion for Protective Order.pdf", pages: [{ rawText: "The texts are private." }] });
  const msgs = MotionBuilder.buildMessages(cd, "protective", { jurisdiction: { id: "GA", name: "Georgia" } });
  assert.match(msgs[1].content, /THEIR MOTION \(for a protective order\):\nThe texts are private\./);
  assert.match(msgs[1].content, /Request for Production No\. 1/);
  assert.match(msgs[0].content, /Answer each reason THEIR MOTION gives/);
});
