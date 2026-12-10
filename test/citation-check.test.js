const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/citation-check");

const text = "See Smith v. Jones, 200 Ga. App. 456, 458 (1990); Doe v. Roe, 999 Ga. App. 1 (2001). O.C.G.A. § 9-11-33, O.C.G.A. § 77-1-1 and 42 U.S.C. § 1983.";
const at = s => text.indexOf(s);
const lookup = [
  { citation: "200 Ga. App. 456", start_index: at("200"), end_index: at("200") + 16, status: 200, clusters: [{ case_name: "Smith v. Jones", date_filed: "1990-03-01", absolute_url: "/opinion/1/smith/" }] },
  { citation: "999 Ga. App. 1", start_index: at("999"), end_index: at("999") + 14, status: 404, clusters: [] }
];

test("a real citation is found and a made-up one is flagged", () => {
  const f = C.check(text, lookup);
  assert.deepStrictEqual(f.map(x => x.status), ["found", "not_found", "statute", "statute_invalid", "statute"]);
  assert.strictEqual(f[0].matches[0].url, "https://www.courtlistener.com/opinion/1/smith/");
  assert.strictEqual(f[1].writtenName, "Doe v. Roe");
  assert.deepStrictEqual(C.blocking(f).map(x => x.citation), ["999 Ga. App. 1", "O.C.G.A. § 77-1-1"]);
});

test("a citation that points to a different case or year is a mismatch", () => {
  const wrong = [{ ...lookup[0], clusters: [{ case_name: "Acme Corp. v. Brown", date_filed: "1995-01-01" }] }];
  const f = C.fromLookup(text, wrong)[0];
  assert.strictEqual(f.status, "mismatch");
  assert.match(f.note, /Acme Corp\. v\. Brown/);
  assert.match(f.note, /decided in 1995/);
});

test("ambiguous, invalid and throttled results", () => {
  const s = C.fromLookup(text, [300, 400, 429].map(status => ({ ...lookup[1], status, error_message: status === 400 ? "Bad reporter" : "" }))).map(f => f.status);
  assert.deepStrictEqual(s, ["ambiguous", "invalid", "unchecked"]);
});

test("without the lookup service, case citations are listed as not checked", () => {
  const f = C.check(text, null);
  assert.deepStrictEqual(f.filter(x => x.status === "unchecked").map(x => x.citation), ["200 Ga. App. 456", "999 Ga. App. 1"]);
  assert.ok(C.hasCitations(text));
  assert.ok(!C.hasCitations("No citations here, just 12 apples."));
  assert.match(C.summarize(f), /2 not checked/);
});

test("statutes in the law library are named", () => {
  const f = C.statutes(text);
  assert.match(f[0].note, /in the law library/);
  assert.match(f[2].url, /uscode\/text\/42\/1983/);
});
