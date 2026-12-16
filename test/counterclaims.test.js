// Counterclaims (#578)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/counterclaims");
const B = require("../modules/case-board");

function makeCase(role = "DEFENDANT", jurisdiction = "GA") {
  return {
    partyRole: role,
    caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray", jurisdiction },
    counts: [{ id: "c1", title: "Unpaid Rent", description: "", answer: "", servedBy: "PLAINTIFF" }],
    timeline: [
      { date: "2025-01-02", event: "Plaintiff signed a lease agreement with Defendant for 12 months.", servedBy: "DEFENDANT" },
      { date: "2025-02-10", event: "Defendant paid a $1,500 deposit.", servedBy: "DEFENDANT" },
      { date: "2025-03-01", event: "Plaintiff kept Defendant's tools and refused to return them.", servedBy: "DEFENDANT" },
      { date: "2025-03-05", event: "Plaintiff says rent was late.", servedBy: "PLAINTIFF" }
    ]
  };
}

test("possible counterclaims come from our facts only, best first, with the board's elements", () => {
  const c = makeCase();
  const list = C.candidates(c);
  assert.equal(list[0].title, "Breach of Contract");
  assert.deepEqual(list[0].facts, [1, 2]);
  assert.deepEqual(list[0].elements, B.suggestedElements({ title: "Breach of Contract" }));
  assert.ok(list.some(x => x.title === "Conversion" && x.facts.includes(3)));
  assert.ok(list.every(x => !x.facts.includes(4)), "their facts aren't ours to plead");
});

test("the deadline note cites the compulsory counterclaim rule and the answer period", () => {
  const t = C.timing(makeCase());
  assert.equal(t.compulsory, true);
  assert.equal(t.cite, "O.C.G.A. § 9-11-13(a)");
  assert.match(t.note, /same transaction or occurrence.*may be lost/);
  assert.match(t.due, /due 30 days after service \(O\.C\.G\.A\. § 9-11-12\(a\)\)/);
  assert.ok(t.source.startsWith("http"));
  const fed = C.timing(makeCase("DEFENDANT", "US"));
  assert.equal(fed.cite, "Fed. R. Civ. P. 13(a)");
});

test("adding one makes it our Count with its elements on the board and its facts linked as suggestions", () => {
  const c = makeCase();
  const out = C.add(c, C.candidates(c)[0]);
  assert.equal(out.count.title, "Counterclaim: Breach of Contract");
  assert.equal(out.count.servedBy, "DEFENDANT");
  assert.equal(out.elements, 4);
  const chart = B.proofChart(c).find(x => x.title === "Counterclaim: Breach of Contract");
  assert.equal(chart.elements.length, 4);
  const links = B.boardOf(c).links.filter(l => l.proposed && l.type === "supports");
  assert.equal(links.length, 2);
  assert.match(C.add(c, { title: "Breach of Contract" }).error, /already have/);
  assert.equal(C.candidates(c).some(x => x.title === "Breach of Contract"), false);
  assert.match(C.add(makeCase("PLAINTIFF"), { title: "Conversion" }).error, /defendant's side/);
});

test("the model's claims are checked: real facts of ours, new titles, elements filled in", () => {
  const c = makeCase();
  const out = C.clean({ claims: [
    { title: "Counterclaim: Conversion.", against: "Plaintiff", elements: [], facts: [3, 4, 99], why: "Plaintiff may have kept the tools." },
    { title: "Fraud", against: "", elements: ["A false statement"], facts: [4], why: "only their fact" },
    { title: "Conversion", against: "Plaintiff", elements: ["x y z w"], facts: [3], why: "repeat" }
  ] }, c);
  assert.equal(out.length, 1);
  assert.equal(out[0].title, "Conversion");
  assert.deepEqual(out[0].facts, [3]);
  assert.deepEqual(out[0].elements, B.suggestedElements({ title: "Conversion" }));
  const m = C.messages(c, { plaintiff: "Ann Lee" });
  assert.match(m[1].content, /3\. 2025-03-01: Plaintiff kept Defendant's tools/);
  assert.doesNotMatch(m[1].content, /rent was late/);
});

test("the counterclaim section numbers the facts and each count's elements", () => {
  const c = makeCase();
  C.add(c, C.candidates(c)[0]);
  const s = C.section(c, { start: 20, ourName: "Defendant", theirName: "Plaintiff" });
  assert.equal(s.paragraphs[0].n, 20);
  assert.match(s.paragraphs[0].text, /O\.C\.G\.A\. § 9-11-13\(a\)/);
  assert.equal(s.paragraphs[1].text, "On or about 2025-01-02, plaintiff signed a lease agreement with Defendant for 12 months.");
  assert.equal(s.heads[0].title, "COUNTERCLAIM 1: BREACH OF CONTRACT");
  assert.equal(s.paragraphs.find(p => p.n === s.heads[0].at).text, "Defendant incorporates paragraphs 21 through 22 above.");
  assert.ok(s.paragraphs.some(p => p.text === "Defendant performed (or were excused)." || /Defendant performed/.test(p.text)));
  assert.equal(C.section(makeCase()), null);
});
