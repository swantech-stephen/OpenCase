const test = require("node:test");
const assert = require("node:assert");
const A = require("../modules/amend-pleading");
const Rules = require("../modules/deadline-rules");

const paras = () => [1, 2, 3, 4, 5, 6].map(n => ({
  number: n, text: `Paragraph ${n}: the fence fell on May 1.`,
  heading: n > 4 ? "COUNT I - NEGLIGENCE" : "FACTS", section: n > 4 ? "count" : "facts", countLabel: n > 4 ? "Negligence" : ""
}));
const edited = () => {
  const d = A.start(paras());
  A.remove(d, 1);                                            // drop ¶ 2
  A.edit(d, 2, "Paragraph 4: the fence fell on May 2.");     // reword ¶ 4 (now ¶ 3)
  A.insert(d, 4, "Defendant entered the land.", { heading: "COUNT II - TRESPASS", section: "count", countLabel: "Trespass" });
  return d;
};

test("editing renumbers, and changes() says what moved", () => {
  const ch = A.changes(edited());
  assert.deepStrictEqual(ch.removed, [2]);
  assert.deepStrictEqual(ch.changed, [{ from: 4, to: 3 }]);
  assert.deepStrictEqual(ch.added, [6]);
  assert.strictEqual(ch.map[6], 5);
  assert.deepStrictEqual(ch.countsAdded, ["Trespass"]);
  assert.match(A.cleanText(edited()), /^FACTS\n\n1\. Paragraph 1/);
  assert.match(A.cleanText(edited()), /COUNT II - TRESPASS\n\n6\. Defendant entered the land\.$/);
});

test("the redline strikes the removed and underlines the added, against the filed numbers", () => {
  const html = A.redlineHtml(edited());
  assert.match(html, /<del>2\. Paragraph 2: the fence fell on May 1\.<\/del>/);
  assert.match(html, /<del>4\.<\/del> <ins>3\.<\/ins> Paragraph 4: the fence fell on May <del>1\.<\/del> <ins>2\.<\/ins>/);
  assert.match(html, /<ins>6\.<\/ins> <ins>Defendant entered the land\.<\/ins>/);
  assert.ok(html.indexOf("<del>2.") < html.indexOf("<ins>2.</ins>"), "the dropped paragraph shows where it was");
});

test("filing moves facts and counts, marks what dropped, and flags old paragraph references", () => {
  const c = {
    caseInfo: { jurisdiction: "US" },
    timeline: [
      { event: "Paragraph 4: the fence fell on May 1.", complaintParagraph: 4, response: "Denied", responseSource: "Answer, Pg 2" },
      { event: "Admit the facts in paragraph 2 of the complaint.", complaintParagraph: 2 },
      { event: "The fence was old.", complaintParagraph: 3 }
    ],
    counts: [{ title: "Negligence", complaintParagraphs: [5, 6], answer: "Defendant denies paragraphs 5 and 6." }, { title: "Fraud", complaintParagraphs: [7, 8] }]
  };
  const d = edited();
  d.base.push({ number: 7, text: "Fraud.", heading: "COUNT III - FRAUD", section: "count", countLabel: "Fraud" });
  const r = A.file(c, d, { filedOn: "2025-06-02", newCountId: () => "cnt-new" });
  assert.strictEqual(c.timeline[0].complaintParagraph, 3);
  assert.strictEqual(c.timeline[0].event, "Paragraph 4: the fence fell on May 2.", "a fact in the paragraph's own words takes the new wording");
  assert.strictEqual(c.timeline[0].response, "Denied", "the answer's response is kept");
  assert.strictEqual(c.timeline[1].complaintParagraph, null);
  assert.match(c.timeline[1].amendmentNote, /¶ 2 was dropped/);
  assert.strictEqual(c.timeline[1].event, "Admit the facts in paragraph 2 of the complaint.", "text is never renumbered");
  assert.strictEqual(c.timeline[2].complaintParagraph, 2);
  assert.deepStrictEqual(c.counts[0].complaintParagraphs, [4, 5]);
  assert.strictEqual(c.counts[1].droppedInAmendment, "2025-06-02", "a dropped count stays, marked");
  assert.deepStrictEqual(c.counts[2], { id: "cnt-new", title: "Trespass", description: "Defendant entered the land.", answer: "", servedBy: "PLAINTIFF", complaintParagraphs: [6, 6], requestSource: "Amended Complaint" });
  const why = r.flags.map(f => `${f.label}: ${f.why}`);
  assert.ok(why.includes("Chronology 2: ¶ 2 was dropped"));
  assert.ok(why.includes("Count: Negligence: ¶ 5 is now ¶ 4; ¶ 6 is now ¶ 5"));
  assert.ok(why.some(w => /^Chronology 1: .*¶ 4/.test(w)));
  assert.strictEqual(c.amendments.length, 1);
  assert.strictEqual(c.amendmentDraft, null);
});

test("a fact in its own words keeps them when its paragraph is reworded", () => {
  const c = { timeline: [{ event: "The fence came down on the first of May.", complaintParagraph: 4 }], counts: [] };
  A.file(c, edited(), { filedOn: "2025-06-02" });
  assert.strictEqual(c.timeline[0].event, "The fence came down on the first of May.");
  assert.match(c.timeline[0].amendmentNote, /keeps its own wording/);
});

test("the response to an amended pleading is a deadline, by court", () => {
  const c = { caseInfo: { jurisdiction: "US" }, amendments: [{ id: "a1", label: "Amended Complaint", by: "us", servedOn: "2025-06-02" }] };
  const e = Rules.list(c, { now: "2025-06-03" }).find(x => x.kind === "amended");
  assert.strictEqual(e.title, "Their response to our amended complaint");
  assert.strictEqual(e.due, "2025-06-16");
  assert.strictEqual(e.rule, "Fed. R. Civ. P. 15(a)(3)");
  const ga = Rules.list({ caseInfo: { jurisdiction: "GA" }, amendments: [{ id: "a2", label: "Amended Answer", by: "them", servedOn: "2025-06-02" }] }, { now: "2025-06-03" }).find(x => x.kind === "amended");
  assert.strictEqual(ga.title, "Our response to their amended answer");
  assert.strictEqual(ga.due, "2025-06-17");
  const other = A.deadlineEntries({ caseInfo: { jurisdiction: "TX" }, amendments: [{ id: "a3", label: "Amended Complaint", by: "us", servedOn: "2025-06-02" }] });
  assert.strictEqual(other[0].due, "");
});

test("paragraph references are read in their usual forms", () => {
  assert.deepStrictEqual(A.refsIn("See paragraphs 3 through 5 and ¶ 9; ¶¶ 11-12"), [3, 4, 5, 9, 11, 12]);
});
