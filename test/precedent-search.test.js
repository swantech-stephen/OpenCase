// Run with: npm test
// CourtListener request building and response normalizing. Uses a recorded-style fake response; no network.
const test = require("node:test");
const assert = require("node:assert/strict");
const PS = require("../modules/precedent-search");

const FAKE = {
  count: 2,
  next: "https://www.courtlistener.com/api/rest/v4/search/?cursor=abc",
  results: [
    {
      caseName: "Doe v. <b>Roe</b> Motors, Inc.",
      court: "Court of Appeals of Georgia",
      court_id: "gactapp",
      dateFiled: "2019-04-02T00:00:00Z",
      citation: ["350 Ga. App. 123", "829 S.E.2d 456"],
      cluster_id: 4455667,
      absolute_url: "/opinion/4455667/doe-v-roe-motors-inc/",
      docketNumber: "A19A0001",
      opinions: [{ snippet: "the <mark>implied warranty</mark> of merchantability &amp; fitness" }]
    },
    { caseName: "No link", absolute_url: "" },
    { caseName: "Bare v. Case", court_id: "ca11", dateFiled: "2001-01-05", cluster_id: 9, absolute_url: "/opinion/9/bare/", citation: [], opinions: [] }
  ]
};

test("buildSearchRequest defaults to the Georgia court group and opinions", () => {
  const r = PS.buildSearchRequest({ query: "  implied warranty " });
  assert.ok(r.ok);
  const u = new URL(r.url);
  assert.equal(u.origin + u.pathname, "https://www.courtlistener.com/api/rest/v4/search/");
  assert.equal(u.searchParams.get("q"), "implied warranty");
  assert.equal(u.searchParams.get("type"), "o");
  assert.equal(u.searchParams.get("court"), "ga gactapp ca11 gand gamd gasd");
});

test("buildSearchRequest: all courts omits the filter, dates and ids are validated", () => {
  const all = new URL(PS.buildSearchRequest({ query: "x", court: "all", filedAfter: "2020-01-01", filedBefore: "2021-02-03" }).url);
  assert.equal(all.searchParams.get("court"), null);
  assert.equal(all.searchParams.get("filed_after"), "2020-01-01");
  assert.equal(all.searchParams.get("filed_before"), "2021-02-03");
  assert.equal(new URL(PS.buildSearchRequest({ query: "x", court: "ga ca11" }).url).searchParams.get("court"), "ga ca11");
  assert.equal(PS.buildSearchRequest({ query: "x", court: "ga&q=evil" }).ok, false);
  assert.equal(PS.buildSearchRequest({ query: "x", filedAfter: "01/02/2020" }).ok, false);
  assert.equal(PS.buildSearchRequest({ query: "x", filedAfter: "2022-01-01", filedBefore: "2021-01-01" }).ok, false);
  assert.equal(PS.buildSearchRequest({ query: "   " }).ok, false);
});

test("normalizeResponse keeps only what the API returned and strips markup", () => {
  const out = PS.normalizeResponse(FAKE);
  assert.equal(out.count, 2);
  assert.equal(out.hasMore, true);
  assert.equal(out.results.length, 2); // the result without a link is dropped
  const first = out.results[0];
  assert.equal(first.caseName, "Doe v. Roe Motors, Inc.");
  assert.equal(first.dateFiled, "2019-04-02");
  assert.deepEqual(first.citations, ["350 Ga. App. 123", "829 S.E.2d 456"]);
  assert.equal(first.snippet, "the implied warranty of merchantability & fitness");
  assert.equal(first.url, "https://www.courtlistener.com/opinion/4455667/doe-v-roe-motors-inc/");
  assert.deepEqual(out.results[1].citations, []);
});

test("normalizeResponse tolerates garbage and rejects foreign links", () => {
  assert.deepEqual(PS.normalizeResponse(null).results, []);
  assert.equal(PS.normalizeResult({ caseName: "A v. B", absolute_url: "https://evil.example/x" }), null);
});

test("citationText uses only stored fields", () => {
  const [first, second] = PS.normalizeResponse(FAKE).results;
  assert.equal(PS.citationText(first), "Doe v. Roe Motors, Inc., 350 Ga. App. 123 (2019)");
  assert.equal(PS.citationText(second), "Bare v. Case (ca11 2001)");
});

test("normalizeSaved drops bad entries and duplicates", () => {
  const first = PS.normalizeResponse(FAKE).results[0];
  const saved = PS.normalizeSaved([first, first, { caseName: "x" }, null]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, "4455667");
  assert.deepEqual(PS.normalizeSaved(undefined), []);
});
