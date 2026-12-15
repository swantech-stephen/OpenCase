const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/judge-research");

test("the judge's name is cleaned and the search asks CourtListener for their opinions on the motion", () => {
  assert.equal(J.judgeName("Hon. Maria Hale, J."), "Maria Hale");
  assert.equal(J.judgeName("The Honorable Judge Bob Roe"), "Bob Roe");
  const r = J.searchRequest({ judge: "Hon. Maria Hale", motion: "compel", words: "landlord" });
  const u = new URL(r.url);
  assert.equal(u.searchParams.get("type"), "o");
  assert.equal(u.searchParams.get("judge"), "Maria Hale");
  assert.equal(u.searchParams.get("q"), '"motion to compel" landlord');
  assert.equal(J.searchRequest({ judge: "Hon." }).ok, false);
  assert.equal(new URL(J.searchRequest({ judge: "Hale", motion: "any" }).url).searchParams.get("q"), null);
});

test("outcomes are read from the opinion's words, and left blank when it doesn't say", () => {
  assert.equal(J.outcomeOf("Plaintiff's motion to compel is GRANTED."), "granted");
  assert.equal(J.outcomeOf("The motion is hereby denied."), "denied");
  assert.equal(J.outcomeOf("granted in part and denied in part"), "mixed");
  assert.equal(J.outcomeOf("The parties dispute the scope of discovery."), "");
  const n = J.normalizeResults({ count: 1, results: [{ caseName: "Smith v. Lowe", court: "N.D. Ga.", dateFiled: "2025-04-10", docketNumber: "1:24-cv-42", cluster_id: 1, absolute_url: "/opinion/1/x/", opinions: [{ snippet: "<mark>motion to compel</mark> is GRANTED" }] }] }, "compel");
  assert.equal(n.results[0].outcome, "granted");
  assert.equal(n.results[0].motion, "compel");
  assert.equal(n.results[0].citation, "Smith v. Lowe, 1:24-cv-42 (N.D. Ga. 2025)");
  assert.deepEqual(J.tally([{ outcome: "granted" }, { outcome: "denied" }, { outcome: "" }]), { granted: 1, denied: 1, mixed: 0, unknown: 1 });
});

test("rulings and standing orders are kept with the case, and the AI summary may only cite saved rulings", () => {
  const c = { caseInfo: { judge: "Hon. Maria Hale", county: "Fulton", courtType: "State Court" } };
  const r = { url: "https://www.courtlistener.com/opinion/1/x/", caseName: "Smith v. Lowe", citation: "Smith v. Lowe (2025)", motion: "compel", outcome: "granted", snippet: "GRANTED" };
  assert.equal(J.saveRuling(c, r, "2026-01-01"), true);
  assert.equal(J.saveRuling(c, r), false);
  assert.equal(J.addOrder(c, {}), null);
  const o = J.addOrder(c, { title: "Standing Order on Motions", url: "javascript:alert(1)", notes: "25-page limit" }, "o1");
  assert.equal(o.url, "");
  c.judgeResearch.notes = "Stand when addressing the court.";
  const text = J.researchText(c);
  assert.match(text, /JUDGE: Hon\. Maria Hale/);
  assert.match(text, /Stand when addressing the court\./);
  assert.match(text, /- Standing Order on Motions: 25-page limit/);
  assert.match(text, /\[1\] Smith v\. Lowe \(2025\) — Motion to compel discovery; outcome: granted\./);
  const sum = J.cleanSummary({ summary: "Grants them.", points: [{ point: "Granted one", cites: [1, 7] }, { point: "", cites: [] }] }, c);
  assert.deepEqual(sum.points, [{ point: "Granted one", cites: [1] }]);
  assert.match(J.orderSources(c)[0].url, /Judge%20Maria%20Hale.*Fulton%20County/);
  assert.equal(J.removeRuling(c, r.url), true);
  J.removeOrder(c, "o1");
  assert.deepEqual([c.judgeResearch.rulings.length, c.judgeResearch.orders.length], [0, 0]);
});

test("names: 'Chief Judge', 'Magistrate Judge', 'C.J.' and 'Jr.' are taken off; no judge means no sources", () => {
  assert.equal(J.judgeName("Chief Judge Ann Bell, C.J."), "Ann Bell");
  assert.equal(J.judgeName("Magistrate Judge Tom Ruiz"), "Tom Ruiz");
  assert.equal(J.judgeName("Hon. Sam Cole Jr."), "Sam Cole");
  assert.deepEqual(J.orderSources({ caseInfo: {} }), []);
  assert.equal(J.judgeOf(null), "");
});

test("the search drops unsafe court ids and odd characters, and an unknown motion searches any ruling", () => {
  const u = new URL(J.searchRequest({ judge: "Hale", motion: "bogus", court: "gand; DROP", words: "rent <script>" }).url);
  assert.equal(u.searchParams.get("court"), null);
  assert.equal(u.searchParams.get("q"), "rent  script");
  assert.equal(new URL(J.searchRequest({ judge: 'A "B" C', court: "gand" }).url).searchParams.get("court"), "gand");
  assert.equal(new URL(J.searchRequest({ judge: 'A "B" C' }).url).searchParams.get("judge"), "A B C");
});

test("outcomes: affirmed and reversed, both words at once, and 'denies the motion'", () => {
  assert.equal(J.outcomeOf("The judgment below is AFFIRMED."), "granted");
  assert.equal(J.outcomeOf("We reversed."), "denied");
  assert.equal(J.outcomeOf("affirmed in part and reversed in part"), "mixed");
  assert.equal(J.outcomeOf("The court denies defendant's motion."), "denied");
  assert.equal(J.outcomeOf("Plaintiff's first motion is granted; the second motion is denied."), "mixed");
  assert.equal(J.outcomeOf(null), "");
});

test("saved research is cleaned on load, filtered by motion, and a summary's cites follow that filter", () => {
  const c = { judgeResearch: { judge: "  Hale ", rulings: [null, { url: "u1" }, { url: "u2", caseName: "A v. B", motion: "compel" }, { url: "u3", caseName: "C v. D", motion: "dismiss" }], orders: [{}, { title: "Order" }] } };
  const s = J.stateOf(c);
  assert.equal(s.judge, "Hale");
  assert.equal(s.rulings.length, 2);
  assert.equal(s.orders.length, 1);
  assert.match(J.researchText(c, { motion: "dismiss" }), /\[1\] C v\. D — Motion to dismiss; outcome: not stated in the excerpt/);
  assert.doesNotMatch(J.researchText(c, { motion: "dismiss" }), /A v\. B/);
  const sum = J.cleanSummary({ points: [{ point: "x", cites: [1, 2] }] }, c, "dismiss");
  assert.deepEqual(sum.points[0].cites, [1]);
  assert.equal(sum.summary, "");
  assert.match(J.summaryMessages(c, "dismiss")[1].content, /How has this judge ruled on: Motion to dismiss\?/);
  assert.equal(J.removeRuling(c, "nope"), false);
});

test("an order added by exhibit alone is titled by the exhibit; a ruling's excerpt is capped", () => {
  const c = {};
  assert.equal(J.addOrder(c, { exhibit: "Exhibit 7" }, "o2").title, "Exhibit 7");
  J.saveRuling(c, { url: "u", caseName: "X", snippet: "s".repeat(1000) });
  assert.equal(c.judgeResearch.rulings[0].snippet.length, 600);
  assert.equal(c.judgeResearch.rulings[0].motion, "any");
});
