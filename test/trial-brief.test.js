const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/trial-brief");
const B = require("../modules/case-board");
const CaseDocs = require("../modules/case-documents");
const ProductionExport = require("../modules/production-export");
const { DEMO_CASES } = require("../modules/demo-cases");

const sample = () => {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  CaseDocs.migrate(data);
  const owned = B.addElement(data, data.counts[0].id, "We owned the house");
  B.addElement(data, data.counts[0].id, "The value of the loss");
  const ex = B.addCard(data, "exhibit", B.uidOf(CaseDocs.exhibits(data)[0], "ex"));
  const fact = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));
  B.connect(data, ex.id, owned.card.id, "proves");
  B.connect(data, fact.id, owned.card.id, "supports");
  data.people = [{ id: "p1", name: "First Pig", role: "Witness", notes: "Saw the wolf blow the house down" }];
  data.trialExhibits = [ProductionExport.keyOf(CaseDocs.exhibits(data)[0])];
  return data;
};

test("reading the brief never changes the case", () => {
  for (const [id, d] of Object.entries(DEMO_CASES)) {
    const data = JSON.parse(JSON.stringify(d.data));
    const before = JSON.stringify(data);
    T.gaps(data); T.body(data); T.state(data);
    assert.equal(JSON.stringify(data), before, id);
  }
  const data = sample();
  const before = JSON.stringify(data);
  T.body(data);
  assert.equal(JSON.stringify(data), before);
});

test("the brief is built from the record and leaves slots for what's missing", () => {
  const data = sample();
  const g = T.gather(data);
  assert.equal(g.claims[0].elements[0].status, "admitted");
  assert.equal(g.witnesses.length, 1);
  assert.equal(g.exhibits.length, 1);
  const gaps = T.gaps(data, g);
  assert.ok(gaps.some(x => x.level === "gap" && /The value of the loss/.test(x.text)), "an element with no proof is a gap");
  assert.ok(gaps.some(x => /theory of the case/i.test(x.text)));
  assert.ok(!gaps.some(x => /No witnesses|No trial exhibits/.test(x.text)));

  const html = T.body(data, { filer: "Plaintiff" });
  assert.match(html, /We owned the house<\/strong> \(admitted\)/);
  assert.match(html, /No proof in the record yet/);
  assert.match(html, /First Pig/);
  assert.match(html, /\[The theory of the case/);

  T.set(data, { theory: "The wolf destroyed our house.", relief: "enter judgment for Plaintiff", bogus: "x" });
  assert.deepEqual(Object.keys(data.trialBrief).sort(), ["issuesOfLaw", "relief", "theory"]);
  const html2 = T.body(data, { filer: "Plaintiff" });
  assert.match(html2, /The wolf destroyed our house\./);
  assert.ok(!/\[The theory of the case/.test(html2));
  assert.ok(!T.gaps(data).some(x => /theory of the case/i.test(x.text)));
});

test("text from the case is escaped", () => {
  const data = sample();
  data.people[0].name = "<script>x</script>";
  T.set(data, { theory: "a <b>bold</b> claim" });
  const html = T.body(data);
  assert.ok(!/<script>|<b>bold/.test(html));
});
