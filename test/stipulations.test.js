const test = require("node:test");
const assert = require("node:assert/strict");
const ST = require("../modules/stipulations");

const caseData = () => ({
  timeline: [
    { event: "The roof was installed on May 1, 2025. #[Exhibit 1]", status: "Admitted", response: "Admitted." },
    { event: "The roof leaked in June.", status: "Denied" },
    { event: "Acme was paid $12,000.", status: "Admitted", uid: "ev-paid" }
  ],
  correspondence: [
    { id: "C1", type: "conference", with: "Opposing counsel", date: "2026-05-02", summary: "They agree the contract price was $12,000." },
    { id: "C2", type: "sent", summary: "They refuse to agree to anything about the leak." },
    { id: "C3", type: "received", summary: "Asked for more time." }
  ]
});

test("suggestions come from admitted facts and agreeing correspondence only", () => {
  const cd = caseData();
  const c = ST.candidates(cd);
  assert.deepEqual(c.map(x => x.source), ["admission", "admission", "correspondence"]);
  assert.equal(c[0].text, "The roof was installed on May 1, 2025.", "citation tags are stripped");
  assert.ok(cd.timeline[0].uid, "the fact gets a uid to point at");
  assert.equal(c[2].ref, "C1");
  assert.equal(c[2].needsRewording, true);
});

test("adding, the chronology link, duplicates, signing and removing", () => {
  const cd = caseData();
  const { entry } = ST.add(cd, { text: "Acme was paid $12,000.", source: "admission", factUid: "ev-paid", sourceLabel: "Fact 3, admitted" });
  assert.equal(entry.id, "ST1");
  assert.equal(ST.isStipulated(cd, cd.timeline[2]), true);
  assert.equal(ST.candidates(cd).filter(c => c.source === "admission").length, 1, "a stipulated fact isn't suggested again");
  assert.match(ST.add(cd, { text: "anything", factUid: "ev-paid" }).error, /already stipulated/);
  assert.match(ST.add(cd, { text: "acme was paid $12,000." }).error, /already on the list/);
  assert.match(ST.add(cd, { text: "  " }).error, /Write the fact/);
  ST.update(cd, "ST1", { signed: true, signedOn: "2026-06-01" });
  assert.deepEqual(ST.summary(cd), { total: 1, signed: 1, unsigned: 0 });
  assert.equal(ST.add(cd, { text: "Signed one", source: "signed" }).entry.signed, true);
  assert.equal(ST.remove(cd, "ST1"), true);
  assert.equal(ST.isStipulated(cd, cd.timeline[2]), false);
});

test("the joint stipulation body lists the chosen facts, escaped", () => {
  const cd = caseData();
  ST.add(cd, { text: "A < B", source: "other" });
  ST.add(cd, { text: "Second fact", source: "other" });
  const h = ST.bodyHtml(cd, { ours: "Jane Doe", theirs: "Acme Roofing", ids: ["ST2"] });
  assert.match(h, /Jane Doe and Acme Roofing stipulate/);
  assert.match(h, /1\. Second fact/);
  assert.doesNotMatch(h, /A &lt; B/);
  assert.match(ST.bodyHtml(cd), /A &lt; B/);
  assert.equal(ST.bodyHtml({}), "");
});


test("a stipulated fact counts as admitted in the proof chart", () => {
  const B = require("../modules/case-board");
  const data = JSON.parse(JSON.stringify(require("../modules/demo-cases").DEMO_CASES.pigs.data));
  require("../modules/case-documents").migrate(data);
  const { element, card: el } = B.addElement(data, data.counts[0].id, "Paid");
  const fact = data.timeline[2];   // Denied in the demo
  const card = B.addCard(data, "event", B.uidOf(fact, "ev"));
  B.connect(data, card.id, el.id, "proves");
  assert.equal(B.elementStatus(data, element.id).status, "disputed");
  ST.add(data, { text: "Agreed.", source: "correspondence", factUid: fact.uid });
  assert.equal(B.elementStatus(data, element.id).status, "admitted");
});

test("reading never changes the case", () => {
  const S = require("../modules/stipulations");
  const c = { timeline: [{ uid: "e1", event: "x", status: "Admitted" }] };
  S.list(c); S.isStipulated(c, c.timeline[0]); S.forFact(c, c.timeline[0]); S.summary && S.summary(c);
  assert.strictEqual("stipulations" in c, false);
});
