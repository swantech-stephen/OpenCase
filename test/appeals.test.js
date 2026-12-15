// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const Appeals = require("../modules/appeals");
const CaseDocs = require("../modules/case-documents");
const DeadlineRules = require("../modules/deadline-rules");
const ExhibitRef = require("../modules/exhibit-ref");
const Jurisdictions = require("../modules/jurisdictions");

function sample(jurisdiction = "US") {
  const c = { caseInfo: { jurisdiction, plaintiff: "Ann Lee", defendant: "Bob Ray" }, documents: [] };
  CaseDocs.add(c, { name: "Order granting summary judgment", pages: [{}, {}, {}] }, "exhibit");
  CaseDocs.add(c, { name: "Hearing transcript", pages: [{}, {}] }, "exhibit");
  return c;
}

test("the record is numbered R. 1 onward in the chosen order, with only the chosen pages", () => {
  const c = sample();
  const [order, transcript] = CaseDocs.exhibits(c);
  Appeals.addToRecord(c, transcript);
  Appeals.addToRecord(c, order, Appeals.parsePages("2-3"));
  const { entries, total } = Appeals.layout(c);
  assert.deepEqual(entries.map(e => [e.tab, e.label, e.from, e.to]), [[1, "Exhibit 2", 1, 2], [2, "Exhibit 1", 3, 4]]);
  assert.equal(total, 4);
  assert.ok(Appeals.moveInRecord(c, order.uid, -1));
  assert.deepEqual(Appeals.layout(c).entries.map(e => e.label), ["Exhibit 1", "Exhibit 2"]);
  assert.match(Appeals.indexHtml(c), /R\. 1–2/);
});

test("record citations open the page they number, through the same resolver as exhibit citations", () => {
  const c = sample();
  const [order, transcript] = CaseDocs.exhibits(c);
  Appeals.addToRecord(c, order, [3]);
  Appeals.addToRecord(c, transcript);
  assert.deepEqual(ExhibitRef.resolve(c, "R. 1"), { kind: "exhibit", index: 0, page: 2 });
  assert.deepEqual(ExhibitRef.resolve(c, "R.3"), { kind: "exhibit", index: 1, page: 1 });
  assert.equal(ExhibitRef.resolve(c, "R. 9"), null);
  assert.equal(Appeals.citeFor(c, "exhibit", 1, 0), "R. 2");
  assert.equal(Appeals.citeFor(c, "exhibit", 0, 0), "");
});

test("pages parse and print as ranges", () => {
  assert.deepEqual(Appeals.parsePages("1-3, 7"), [1, 2, 3, 7]);
  assert.equal(Appeals.parsePages("all"), null);
  assert.equal(Appeals.pagesText([7, 1, 2, 3]), "1-3, 7");
  assert.equal(Appeals.pagesText(null), "all");
});

test("the notice of appeal deadline is counted from the judgment and shows in Deadlines; unchecked rules say so", () => {
  const c = sample("US");
  Appeals.state(c).judgmentOn = "2026-11-02";
  const d = Appeals.noticeDeadline(c);
  assert.equal(d.due, "2026-12-02");
  assert.equal(d.cite, "Fed. R. App. P. 4(a)(1)(A)");
  assert.ok(!d.unchecked);
  const entry = DeadlineRules.list(c, { now: "2026-11-03" }).find(x => x.type === "appeal");
  assert.equal(entry.due, "2026-12-02");
  c.appeal.noticeFiledOn = "2026-11-20";
  assert.equal(DeadlineRules.list(c, { now: "2026-11-03" }).find(x => x.type === "appeal").done, true);

  const ga = sample("GA");
  Appeals.state(ga).judgmentOn = "2026-11-02";
  assert.ok(Appeals.noticeDeadline(ga).unchecked);
  assert.ok(Appeals.noticeDeadline(ga).steps.some(s => /from memory/.test(s)));
  assert.equal(Jurisdictions.coverage(Jurisdictions.get("GA")).find(x => x.key === "appeal").status, "unchecked");
});

test("the brief counts words against the limit, flags citations past the record and facts with no citation", () => {
  const c = sample("US");
  Appeals.addToRecord(c, CaseDocs.exhibits(c)[1]);
  Appeals.state(c).brief = {
    facts: "The defendant signed the lease on May 1 and paid nothing after that.\n\nHe admitted it at the hearing. R. 2.",
    argument: "The order should be reversed. R. 7."
  };
  const r = Appeals.checkBrief(c);
  assert.equal(r.limit.words, 13000);
  assert.equal(r.over, false);
  assert.deepEqual(r.badCites.map(b => b.text), ["R. 7"]);
  assert.equal(r.uncited.length, 1);
  assert.match(Appeals.briefHtml(c), /Brief of Appellant[\s\S]*Certificate of compliance/);
});

test("page ranges typed with spaces around the dash keep every page", () => {
  assert.deepEqual(Appeals.parsePages("1 - 3, 5"), [1, 2, 3, 5]);
  assert.deepEqual(Appeals.parsePages("2 – 4"), [2, 3, 4]);
  assert.deepEqual(Appeals.parsePages("7—8 10"), [7, 8, 10]);
});
