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

test("public records: organizations are recognized by role or a business word in the name", () => {
  assert.ok(P.isOrganization({ name: "Wolf Holdings, Inc." }));
  assert.ok(P.isOrganization({ name: "Pine Street Properties" }));
  assert.ok(P.isOrganization({ name: "City", role: "Organization" }));
  assert.ok(!P.isOrganization({ name: "Corinne Lincoln" }), "business words count only as whole words");
  assert.ok(!P.isOrganization(null));
});

test("public records: titles read naturally with any part missing", () => {
  const d = { caseName: "A v. B", docketNumber: "", court: "", dateFiled: "2024-01-02", parties: [] };
  assert.strictEqual(P.docketTitle(d), "A v. B (filed 2024-01-02)");
  assert.strictEqual(P.docketTitle({ ...d, dateFiled: "" }), "A v. B");
  assert.strictEqual(P.docketTitle({ ...d, court: "D. Del." }), "A v. B (D. Del., filed 2024-01-02)");
  assert.strictEqual(P.docketSummary({ ...d, dateTerminated: "2024-06-01" }), "Closed 2024-06-01.");
  assert.strictEqual(P.companyTitle({ name: "X", jurisdiction: "", number: "5" }), "X (No. 5)");
  assert.strictEqual(P.companyTitle({ name: "X", jurisdiction: "DE", number: "" }), "X (DE)");
  assert.strictEqual(P.companyTitle({ name: "X", jurisdiction: "", number: "" }), "X");
  assert.strictEqual(P.companySummary({}), "");
});

test("public records: odd API replies give empty lists, long lists are capped, and links are absolute", () => {
  assert.deepStrictEqual(P.normalizeDockets(null), { count: 0, results: [] });
  assert.deepStrictEqual(P.normalizeCompanies({}), { count: 0, results: [] });
  const many = P.normalizeDockets({ count: 45, results: Array.from({ length: 30 }, (_, i) => ({ case_name: `C${i}`, absolute_url: "https://elsewhere.test/d" })) });
  assert.strictEqual(many.results.length, 20);
  assert.strictEqual(many.count, 45);
  assert.strictEqual(many.results[0].caseName, "C0");
  assert.strictEqual(many.results[0].url, "https://elsewhere.test/d");
  assert.strictEqual(P.normalizeDockets({ results: [{}] }).results[0].caseName, "(no case name)");
  assert.match(P.otherCasesText("X", many), /45 federal cases .*\(the 20 most recent below\)/);
});

test("public records: social searches and the archive link; nothing for a bad URL", () => {
  const s = P.sources({ name: "Jane Doe" });
  assert.deepStrictEqual(s.filter(x => x.group === "Social").map(x => x.label), ["Facebook", "Instagram", "X (Twitter)", "LinkedIn", "TikTok", "YouTube", "Reddit"]);
  assert.match(s.find(x => x.id === "social-facebook").url, /site%3Afacebook\.com%20%22Jane%20Doe%22/);
  assert.match(P.sources({ name: "Acme LLC" }).find(x => x.id === "sos").url, /q=Secretary%20of%20State/, "no stray space without a state");
  assert.strictEqual(P.archiveUrl("https://x.test/a"), "https://web.archive.org/web/*/https://x.test/a");
  assert.strictEqual(P.archiveUrl("x.test"), "");
  assert.strictEqual(P.docketSearchPath("  "), "");
});

test("public records: adding a finding again with an exhibit label records the exhibit", () => {
  const person = {};
  const first = P.addFinding(person, { title: "Page", url: "https://x.test/p", at: "2026-01-01T00:00:00Z" });
  assert.strictEqual(first.finding.kind, "note");
  assert.strictEqual(first.finding.at, "2026-01-01T00:00:00Z");
  const again = P.addFinding(person, { title: "Page", url: "https://x.test/p", exhibit: "Exhibit 9" });
  assert.strictEqual(again.finding, first.finding);
  assert.strictEqual(first.finding.exhibit, "Exhibit 9");
  assert.strictEqual(P.removeFinding(person, "nope"), false);
  assert.ok(P.addFinding(null, { title: "x" }).error);
});
