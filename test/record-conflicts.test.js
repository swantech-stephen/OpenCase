const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/record-conflicts");
const P = require("../modules/public-records");

function caseWith() {
  return {
    partyRole: "Plaintiff", timeline: [], interrogatories: [], documentRequests: [], admissions: [],
    documents: [{ kind: "exhibit", id: "Exhibit 1", description: "Deposition of Dan Wolfe", deposition: { witness: "Dan Wolfe" },
      pages: [{ rawText: "Q. Do you own any other rental property? A. No, I have never owned another rental property." }] },
      { kind: "exhibit", id: "Exhibit 2", description: "Photo", pages: [{ rawText: "A brick house." }] }]
  };
}

test("social searches and archive links are offered", () => {
  const s = P.sources({ name: "Dan Wolfe", role: "Witness" });
  assert.ok(s.some(x => x.group === "Social" && /site%3Afacebook\.com/.test(x.url)));
  assert.equal(P.archiveUrl("https://example.com/post/1"), "https://web.archive.org/web/*/https://example.com/post/1");
  assert.equal(P.archiveUrl("nope"), "");
});

test("testimony is the person's deposition; conflicts need real citations and word-for-word quotes", () => {
  const c = caseWith();
  const docs = require("../modules/case-documents");
  if (docs.migrate) docs.migrate(c);
  const person = { id: "p1", name: "Dan Wolfe", role: "Witness", records: [
    { id: "rec-1", title: "Property record: 12 Oak St owned by Dan Wolfe since 2019", summary: "Rental, 3 units", source: "Fulton County assessor", at: "2026-12-01T00:00:00Z" }
  ] };
  const said = R.testimony(c, person);
  assert.deepEqual(said.map(s => s.cite), ["Exhibit 1, Pg 1"]);
  assert.match(R.messages(c, person)[1].content, /\[Finding 1\] Property record/);
  const out = R.accept(c, person, { conflicts: [
    { finding: "Finding 1", findingQuote: "12 Oak St owned by Dan Wolfe since 2019", statement: "Exhibit 1, Pg 1", statementQuote: "I have never owned another rental property", why: "He owns a rental." },
    { finding: "Finding 1", findingQuote: "owns a yacht", statement: "Exhibit 1, Pg 1", statementQuote: "never owned", why: "made up" },
    { finding: "Finding 9", findingQuote: "x", statement: "Exhibit 1, Pg 1", statementQuote: "never owned", why: "bad cite" },
    { finding: "Finding 1", findingQuote: "12 Oak St", statement: "Exhibit 1, Pg 1", statementQuote: "No, I have never", why: "duplicate pair" }
  ] });
  assert.equal(out.added.length, 1);
  assert.equal(out.dropped.length, 3);
  assert.equal(person.recordConflicts[0].findingId, "rec-1");
  assert.equal(person.recordConflicts[0].statement, "Exhibit 1, Pg 1");
});
