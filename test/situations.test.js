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

test("list, an unknown walkthrough, an empty case and a court without built-in rules", () => {
  assert.deepEqual(Situations.list().map(s => s.id), ["protective-order-compel"]);
  assert.equal(Situations.walk("nope", {}), null);
  assert.equal(Situations.current(null), null);
  const w = Situations.walk("protective-order-compel", null);
  assert.equal(Situations.current(w).id, "their-motion");
  const other = Situations.walk("protective-order-compel", { caseInfo: { jurisdiction: "TX" } });
  assert.equal(other.rules.protective, "");
  assert.match(other.steps.find(s => s.id === "deadline").what, /your court's rules/);
  assert.equal(other.steps.find(s => s.id === "deadline").due, "");
});

test("a federal case points to the local rules and doesn't count a deadline", () => {
  const cd = { caseInfo: { jurisdiction: "US" }, service: [{ direction: "on-us", paper: "Motion for Protective Order", on: "2099-01-02" }] };
  const w = Situations.walk("protective-order-compel", cd);
  assert.equal(w.rules.protective, "Fed. R. Civ. P. 26(c)");
  const d = w.steps.find(s => s.id === "deadline");
  assert.equal(d.done, true);
  assert.equal(d.due, "");
  assert.equal(d.note, "Served on you 2099-01-02");
});

test("only papers about a protective order count; serving ours finishes the last step", () => {
  const cd = base();
  cd.service.push({ direction: "on-us", paper: "Notice of deposition", on: "2099-01-02" });
  cd.documents.push({ id: "Exhibit 1", name: "Answer.pdf", pages: [] });
  let w = Situations.walk("protective-order-compel", cd);
  assert.equal(w.steps.find(s => s.id === "their-motion").done, false);
  assert.equal(w.steps.find(s => s.id === "deadline").done, false);
  cd.service.push({ direction: "by-us", paper: "Response and Motion to Compel", on: "2099-02-01" });
  w = Situations.walk("protective-order-compel", cd);
  const last = w.steps.find(s => s.id === "file-serve");
  assert.equal(last.done, true);
  assert.equal(last.note, "Served 2099-02-01");
});

test("a sent letter about requests counts as conferring; one with no requests doesn't", () => {
  const cd = base();
  cd.correspondence.push({ id: "c1", type: "sent", date: "2099-01-05", requests: [] });
  assert.equal(Situations.walk("protective-order-compel", cd).steps.find(s => s.id === "confer").done, false);
  cd.correspondence.push({ id: "c2", type: "sent", date: "2099-01-06", requests: ["r1"] });
  const step = Situations.walk("protective-order-compel", cd).steps.find(s => s.id === "confer");
  assert.equal(step.done, true);
  assert.equal(step.note, "1 letter or conference logged");
});

test("a certificate draft finishes its step", () => {
  const cd = base();
  cd.drafts.push({ title: "Certificate of Good-Faith Conference" });
  assert.equal(Situations.walk("protective-order-compel", cd).steps.find(s => s.id === "certificate").done, true);
});
