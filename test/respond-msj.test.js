const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/respond-msj");

test("splits a numbered statement and answers each fact", () => {
  const c = { timeline: [{ date: "2026-03-01", text: "Landlord never returned the deposit after move out #[Exhibit 2, Pg 3]" }], exhibits: [] };
  const r = R.importFacts(c, "1. Plaintiff signed the lease.\n2) Defendant returned the deposit after move out.\n3. Plaintiff paid rent late.");
  assert.equal(r.added, 3);
  assert.equal(R.importFacts(c, "1. Plaintiff signed the lease.").added, 0, "a number already listed is skipped");
  assert.deepEqual(R.state(c).facts.map(f => f.no), [1, 2, 3]);
  assert.deepEqual(R.splitFacts("7. Only one fact."), [{ no: 7, text: "Only one fact." }], "a single numbered fact keeps its number");
  R.setFact(c, 1, { answer: "admit" });
  R.setFact(c, 2, { answer: "deny" });
  const rv = new Map(R.review(c).map(x => [x.no, x]));
  assert.equal(rv.get(1).status, "done");
  assert.equal(rv.get(2).status, "needs-work");
  assert.ok(rv.get(2).flags.some(f => /cite/.test(f)));
  assert.equal(rv.get(3).status, "open");
  const sug = R.suggestSupport(c, 2);
  assert.equal(sug[0].cites, "Exhibit 2, Pg 3");
  const cnt = R.counts(c);
  assert.deepEqual([cnt.total, cnt.admit, cnt.deny, cnt.open], [3, 1, 1, 1]);
});

test("drafts the response and additional facts, and warns", () => {
  const c = {};
  R.importFacts(c, "Plaintiff never complained.\n\nThe lease ended in May.");
  assert.equal(R.state(c).facts.length, 2, "paragraphs when unnumbered");
  R.setFact(c, 1, { answer: "deny", reason: "She emailed twice.", cites: "Exhibit 5" });
  const html = R.responseHtml(c, { law: "GA", party: "Plaintiff", other: "Defendant" });
  assert.match(html, /Uniform Superior Court Rule 6\.5/);
  assert.match(html, /Denied\. She emailed twice\. \(Exhibit 5\.\)/);
  assert.ok(R.addAdditional(c, { text: "" }).error);
  R.addAdditional(c, { text: "Defendant kept the keys", cites: "Exhibit 7" });
  assert.match(R.additionalHtml(c), /1\.<\/strong> Defendant kept the keys\. \(Exhibit 7\.\)/);
  const w = R.warnings(c, { law: "US", today: "2026-12-17" }).join(" ");
  assert.match(w, /1 of their 2 facts isn't answered/);
  assert.match(w, /not legal advice/);
  assert.equal(R.importFacts({}, "   ").error.length > 0, true);
});
