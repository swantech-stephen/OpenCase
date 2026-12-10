// Free Law Project tools (#77): Doctor's redaction findings and eyecite citations
const test = require("node:test");
const assert = require("node:assert");
const FreeLaw = require("../modules/freelaw");

test("redaction findings: pages from 1, empty text dropped, sorted", () => {
  const out = FreeLaw.redactionFindings({ error: false, results: { "3": [{ bbox: [1, 2, 3, 4], text: "SSN 123-45-6789" }], "1": [{ bbox: [5, 6, 7, 8], text: "Settlement $40,000" }, { bbox: [0, 0, 1, 1], text: " " }] } });
  assert.deepStrictEqual(out, [{ page: 1, text: "Settlement $40,000", bbox: [5, 6, 7, 8] }, { page: 3, text: "SSN 123-45-6789", bbox: [1, 2, 3, 4] }]);
  assert.deepStrictEqual(FreeLaw.redactionFindings({ error: false, results: {} }), []);
  assert.deepStrictEqual(FreeLaw.redactionFindings(null), []);
});

test("citations are grouped by what they cite, short forms dropped, cases first", () => {
  const smith = { type: "FullCaseCitation", text: "123 Ga. App. 456", volume: "123", reporter: "Ga. App.", page: "456", plaintiff: "Smith", defendant: "Jones", year: "1990", pinCite: "458" };
  const groups = FreeLaw.groupCitations([
    { citation: { type: "FullLawCitation", text: "42 U.S.C. § 1983", title: "42", reporter: "U.S.C.", section: "1983" }, where: "Exhibit 1, Pg 1" },
    { citation: smith, where: "Exhibit 1, Pg 1" },
    { citation: { type: "IdCitation", text: "Id.", pinCite: "at 459" }, where: "Exhibit 1, Pg 1" },
    { citation: Object.assign({}, smith, { plaintiff: undefined, pinCite: "460" }), where: "Answer, Pg 2" }
  ]);
  assert.deepStrictEqual(groups.map(g => [g.type, g.key, g.places.length]), [["case", "123 Ga. App. 456", 2], ["statute", "42 U.S.C. § 1983", 1]]);
  assert.strictEqual(FreeLaw.fullLabel(groups[0]), "Smith v. Jones, 123 Ga. App. 456 (1990)");
  assert.deepStrictEqual(groups[0].places, [{ where: "Exhibit 1, Pg 1", pinCite: "458" }, { where: "Answer, Pg 2", pinCite: "460" }]);
  assert.strictEqual(groups[0].url, "https://www.courtlistener.com/?q=%22123%20Ga.%20App.%20456%22");
});
