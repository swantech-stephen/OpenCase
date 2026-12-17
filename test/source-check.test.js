const test = require("node:test");
const assert = require("node:assert");
const SourceCheck = require("../modules/source-check");

const sample = () => ({ timeline: [
  { date: "2025-03-01", event: "The roof leaked into the kitchen. #[Exhibit 2, Pg 1]" },
  { date: "2025-03-02", event: "Acme was told about the leak.", requestSource: "Complaint, Pg 3", complaintParagraph: 12 },
  { date: "2025-03-03", event: "Acme never came to fix it." },
  { date: "2025-03-04", event: "Acme signed the contract.", status: "Admitted", responseSource: "Answer, Pg 2" },
  { event: "I called them every week and they never answered.", kind: "testimony" },
  { date: "2025-03-05", event: "The ceiling fell.", sourceSearch: { state: "none", reason: "nothing", at: "x" } },
  { date: "2025-03-06", event: "The inspector wrote it up (Inspection Report, Pg 4)." },
  { event: "" }
] });

test("each fact is sorted by what backs it", () => {
  const c = sample();
  assert.deepStrictEqual(c.timeline.slice(0, 7).map(SourceCheck.statusOf), ["cited", "pleaded", "missing", "admitted", "testimony", "not-found", "cited"]);
  assert.deepStrictEqual(SourceCheck.summary(c), { total: 7, sourced: 3, cited: 2, admitted: 1, pleaded: 1, testimony: 1, notFound: 1, missing: 1 });
});

test("the search is for facts with no source or only a pleading; retry includes the ones not found", () => {
  const c = sample();
  assert.deepStrictEqual(SourceCheck.needing(c), [1, 2]);
  assert.deepStrictEqual(SourceCheck.needing(c, { retry: true }), [1, 2, 5]);
});

test("the request names the fact, and a pleaded fact asks for more than the pleading", () => {
  const [system, user] = SourceCheck.messages(sample(), 1);
  assert.match(system.content, /word for word/);
  assert.match(user.content, /Acme was told about the leak/);
  assert.match(user.content, /alleged in Complaint, Pg 3/);
});

test("only a quote that is word for word on a page it read is kept", () => {
  const read = [{ label: "Exhibit 5, Pg 1", text: "Notes" }, { label: "Exhibit 5, Pg 2", text: "On March 2 I  told Acme’s office about the leak by phone." }];
  const ok = SourceCheck.verify({ found: true, page: "Exhibit 5, Pg 1", quote: "I told Acme's office about the leak", reason: "call log" }, read);
  assert.deepStrictEqual(ok, { found: true, page: "Exhibit 5, Pg 2", quote: "I told Acme's office about the leak", reason: "call log" });
  assert.strictEqual(SourceCheck.verify({ found: true, page: "Exhibit 5, Pg 2", quote: "Acme was told about the leak", reason: "" }, read).found, false);
  assert.strictEqual(SourceCheck.verify({ found: true, page: "x", quote: "short" }, read).found, false);
  assert.deepStrictEqual(SourceCheck.verify({ found: false, reason: "Read Exhibit 5" }, read), { found: false, reason: "Read Exhibit 5" });
});

test("accepting adds the citation once and clears the search", () => {
  const c = sample();
  c.timeline[2].sourceSearch = { state: "found", suggestion: { page: "Exhibit 5, Pg 2" } };
  assert.ok(SourceCheck.apply(c, 2, { page: "Exhibit 5, Pg 2" }));
  assert.strictEqual(c.timeline[2].event, "Acme never came to fix it. #[Exhibit 5, Pg 2]");
  assert.strictEqual(c.timeline[2].sourceSearch, undefined);
  assert.strictEqual(SourceCheck.statusOf(c.timeline[2]), "cited");
  assert.strictEqual(SourceCheck.apply(c, 2, { page: "Exhibit 5, pg 2" }), false);
});
