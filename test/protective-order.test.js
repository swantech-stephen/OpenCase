const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/protective-order");

test("the draft follows the terms and the court's rule", () => {
  const html = P.bodyHtml({ categories: ["medical"], other: "Payroll <records>", who: ["parties", "court"], challengeDays: 10, endDays: 45, clawback: true }, { law: "US" });
  assert.match(html, /26\(c\)/);
  assert.match(html, /medical and mental health records; Payroll &lt;records&gt;/);
  assert.match(html, /confer in good faith within 10 days/);
  assert.match(html, /Within 45 days after the case ends/);
  assert.match(html, /502\(d\)/);
  assert.match(html, /ACKNOWLEDGMENT/);
  assert.doesNotMatch(html, /ATTORNEYS' EYES ONLY/);
  const ga = P.bodyHtml({ aeo: true, clawback: false }, { law: "GA", selfRepresented: true });
  assert.match(ga, /9-11-26\(c\)/);
  assert.match(ga, /a party who represents themselves may see it/);
  assert.doesNotMatch(ga, /Inadvertent/);
  assert.deepEqual(P.clean({ challengeDays: -3, who: ["bogus", "court"] }).who, ["court"]);
  assert.equal(P.clean({ challengeDays: -3 }).challengeDays, 14);
});

test("our own template raises no flags; a one-sided order raises the right ones", () => {
  const ours = P.bodyHtml({ ...P.DEFAULT_TERMS, aeo: true }, { selfRepresented: true }).replace(/<[^>]+>/g, " ");
  assert.deepEqual(P.compare(ours, { selfRepresented: true }), []);
  const theirs = "All documents produced in this action shall be deemed confidential. Material may be designated Attorneys' Eyes Only. All filings that reference such material shall be filed under seal. The burden is on the challenging party. A breach carries liquidated damages of $10,000.";
  const ids = P.compare(theirs, { selfRepresented: true }).map(f => f.id);
  for (const id of ["aeo-self", "blanket", "sealing", "burden", "penalty", "no-end", "no-clawback", "own-docs"]) assert.ok(ids.includes(id), id);
  assert.ok(!P.compare(theirs, { selfRepresented: false }).some(f => f.id === "aeo-self"));
  assert.ok(P.compare("This order governs confidential material. Documents shall be returned at the end. Inadvertent production is not a waiver.").some(f => f.id === "no-challenge"));
  assert.deepEqual(P.compare("short"), []);
});

test("designations both ways and drafts that cite them", () => {
  const c = { exhibits: [{ id: "Exhibit 3", production: { confidentiality: "aeo" } }, { id: "Exhibit 4" }, { id: "Exhibit 5" }],
    drafts: [{ id: "a", title: "Motion to compel", html: "<p>See Ex. 4, page 2, and Exhibit 3.</p>" }, { id: "b", title: "Brief", html: "Exhibit 41 and Exhibit 5" }, { id: "c", type: "protective-order", title: "PO", html: "Exhibit 3" }] };
  P.setTheirs(c.exhibits[1], "confidential", "2026-05-01");
  assert.deepEqual(P.designated(c).map(x => `${x.by}:${x.id}:${x.level}`), ["us:Exhibit 3:aeo", "them:Exhibit 4:confidential"]);
  assert.deepEqual(P.sealWarnings(c), [{ draft: "a", title: "Motion to compel", exhibits: ["Exhibit 3", "Exhibit 4"] }]);
  P.setTheirs(c.exhibits[1], "");
  assert.equal(P.theirsOf(c.exhibits[1]), "");
  const st = P.update(c, { status: "entered", enteredOn: "2026-06-01", terms: { endDays: 30 } });
  assert.equal(st.status, "entered");
  assert.equal(st.terms.endDays, 30);
  assert.equal(st.terms.challengeDays, 14);
});
