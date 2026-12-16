// Proposed findings of fact and conclusions of law (#553)
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../modules/case-board");
const CD = require("../modules/case-documents");
const F = require("../modules/findings");
const { DEMO_CASES } = require("../modules/demo-cases");

function sample() {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  CD.migrate(data);
  const a = B.addElement(data, data.counts[0].id, "We owned the house");
  const b = B.addElement(data, data.counts[0].id, "They entered without permission");
  B.addElement(data, data.counts[0].id, "Value of the loss");
  const ex = B.addCard(data, "exhibit", B.uidOf(CD.exhibits(data)[0], "ex"));
  const f0 = B.addCard(data, "event", B.uidOf(data.timeline[0], "ev"));   // Admitted
  const f2 = B.addCard(data, "event", B.uidOf(data.timeline[2], "ev"));   // Denied
  B.connect(data, ex.id, a.card.id, "proves");
  B.connect(data, f0.id, a.card.id, "supports");
  B.connect(data, f2.id, b.card.id, "proves");
  return data;
}

test("each proved element gets findings with sources and a conclusion citing them", () => {
  const data = sample();
  const before = JSON.stringify(data);
  const r = F.build(data);
  assert.equal(JSON.stringify(data), before, "building reads the case without changing it");
  assert.equal(r.us, "Plaintiff");
  assert.equal(r.findings.length, 3);
  assert.match(r.findings[0].text, /^It is undisputed that Penelope Porcino finished building a house of straw/);
  assert.doesNotMatch(r.findings[0].text, /#|\[/, "citation tags are left out");
  assert.deepEqual(r.findings[0].cites, ["Fact 1"]);
  assert.match(r.findings[1].text, /^Exhibit 1 \(Receipt .*\) is in evidence\.$/);
  assert.match(r.findings[2].text, /^On Apr 6, 2026, /);
  assert.deepEqual(r.conclusions.map(c => [c.text, c.findings]), [
    ["Plaintiff has proved this element of Count I: We owned the house.", [1, 2]],
    ["Plaintiff has proved this element of Count I: They entered without permission.", [3]]
  ]);
});

test("gaps: nothing proving it is a gap with no conclusion; disputed is concluded but flagged", () => {
  const r = F.build(sample());
  assert.deepEqual(r.gaps.map(g => [g.element, g.status]), [["They entered without permission", "disputed"], ["Value of the loss", "none"]]);
  assert.equal(r.claims[0].elements[2].conclusion, null);
  assert.ok(!r.conclusions.some(c => /entitled to judgment on it/.test(c.text)), "no judgment conclusion while an element is unproved");
});

test("a claim with every element proved concludes judgment, and relief follows", () => {
  const data = sample();
  const el = data.board.elements.find(e => e.text === "Value of the loss");
  const card = data.board.cards.find(c => c.type === "element" && c.key === el.id);
  const ex2 = B.addCard(data, "exhibit", B.uidOf(CD.exhibits(data)[1], "ex"));
  B.connect(data, ex2.id, card.id, "proves");
  data.trialBrief = { relief: "Damages of $412 and costs" };
  const r = F.build(data);
  const last = r.conclusions.slice(-2).map(c => c.text);
  assert.match(last[0], /^Plaintiff has proved each element of Count I \(.+\) and is entitled to judgment on it\.$/);
  assert.equal(last[1], "Plaintiff is entitled to the following relief: Damages of $412 and costs.");
});

test("with a trial log, exhibits that weren't admitted are left out and listed", () => {
  const data = sample();
  data.trialLog = [{ kind: "exhibit", exhibitId: "Exhibit 2", status: "admitted" }];
  const r = F.build(data);
  assert.ok(!r.findings.some(f => /Exhibit 1/.test(f.text)));
  assert.equal(r.skipped.length, 1);
});

test("text and body: numbered, jurisdiction slot first, escaped, gaps not in the document", () => {
  const data = sample();
  data.timeline[0].event = "She paid <b>$412</b> & kept the receipt";
  const r = F.build(data);
  const t = F.text(r);
  assert.match(t, /^PROPOSED FINDINGS OF FACT\n\n1\. /);
  assert.match(t, /PROPOSED CONCLUSIONS OF LAW\n\n1\. \[The basis for the Court's jurisdiction/);
  assert.match(t, /2\. Plaintiff has proved this element of Count I: We owned the house\. \(Findings 1, 2\)/);
  assert.match(t, /STILL TO PROVE/);
  const html = F.body(r);
  assert.match(html, /&lt;b&gt;\$412&lt;\/b&gt; &amp; kept/);
  assert.doesNotMatch(html, /STILL TO PROVE/);
  assert.match(html, /How the evidence proves: Value of the loss/);
  assert.equal(F.build({}).empty, true);
});
