const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/public-records");

test("public records: business searches only for organizations, state filled in", () => {
  const org = P.sources({ name: "Acme Rentals LLC", role: "Party" }, { state: "Georgia" });
  assert.ok(org.some(s => s.id === "companies" && s.api));
  assert.match(org.find(s => s.id === "sos").url, /Georgia/);
  const person = P.sources({ name: "Jane Doe", role: "Witness" });
  assert.ok(!person.some(s => s.group === "Business"));
  assert.ok(person.some(s => s.id === "dockets"));
  assert.deepStrictEqual(P.sources({ name: "" }), []);
  assert.match(P.docketSearchPath('Acme "Rentals"'), /q=%22Acme\+Rentals%22&type=r/);
});

test("public records: dockets and companies normalized, findings saved once per source", () => {
  const d = P.normalizeDockets({ count: 1, results: [{ caseName: "Doe v. Acme", court: "N.D. Ga.", docketNumber: "1:24-cv-1", dateFiled: "2024-03-01T00:00:00", party: ["Jane Doe"], docket_absolute_url: "/docket/1/x/" }] });
  assert.strictEqual(d.results[0].url, "https://www.courtlistener.com/docket/1/x/");
  assert.strictEqual(P.docketTitle(d.results[0]), "Doe v. Acme, No. 1:24-cv-1 (N.D. Ga., filed 2024-03-01)");
  assert.match(P.otherCasesText("Acme", d), /1 federal case on CourtListener/);
  assert.match(P.otherCasesText("Acme", { count: 0, results: [] }), /No federal cases/);
  const c = P.normalizeCompanies({ results: { companies: [{ company: { name: "ACME LLC", jurisdiction_code: "us_ga", company_number: "9", agent_name: "Agent Co", opencorporates_url: "https://opencorporates.com/companies/us_ga/9" } }] } });
  assert.strictEqual(c.results[0].jurisdiction, "GA");
  assert.match(P.companySummary(c.results[0]), /Registered agent: Agent Co/);

  const person = { name: "Acme" };
  const a = P.addFinding(person, { title: "Doe v. Acme", url: "https://x.test/1", source: "CourtListener" });
  assert.ok(a.added && a.finding.at);
  assert.strictEqual(P.addFinding(person, { title: "again", url: "https://x.test/1" }).added, false);
  assert.ok(P.addFinding(person, { title: "" }).error);
  assert.strictEqual(P.addFinding(person, { title: "bad url", url: "javascript:alert(1)" }).finding.url, "");
  assert.ok(P.removeFinding(person, a.finding.id));
  assert.strictEqual(person.records.length, 1);
});
