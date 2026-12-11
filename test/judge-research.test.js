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
