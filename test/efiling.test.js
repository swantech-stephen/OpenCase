const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/efiling");

test("parseStamp reads common clerk stamps", () => {
  const ga = E.parseStamp("EFILED IN OFFICE CLERK OF SUPERIOR COURT COBB COUNTY, GEORGIA 24-1-0123-45 MAR 14, 2025 10:22 AM Connie Taylor, Clerk Civil Action No. 24-1-0123-45 Envelope: 18234567");
  assert.deepStrictEqual([ga.found, ga.filedAt, ga.caseNumber, ga.envelope, ga.clerk], [true, "2025-03-14", "24-1-0123-45", "18234567", "Connie Taylor"]);
  const fl = E.parseStamp("Electronically Filed 03/14/2025 4:11 PM Case No. 2025CV001234 Transaction ID 99887766");
  assert.deepStrictEqual([fl.filedAt, fl.caseNumber, fl.envelope], ["2025-03-14", "2025CV001234", "99887766"]);
  assert.strictEqual(E.parseStamp("Filed 2025-01-05 Docket No. 1:25-cv-00012-ABC").caseNumber, "1:25-cv-00012-ABC");
  assert.strictEqual(E.parseStamp("Filed with the Clerk on March 3, 2025").filedAt, "2025-03-03");
  assert.strictEqual(E.parseStamp("A motion with no stamp").found, false);
  assert.strictEqual(E.parseStamp("EFILED IN OFFICE CLERK OF SUPERIOR COURT GEORGIA 24-1-0123-45 MAR 14, 2025").caseNumber, "24-1-0123-45");
});

test("record keeps the filing, marks the draft filed and fills an empty case number", () => {
  const c = { caseInfo: {}, drafts: [{ id: "d1", title: "Motion to Compel" }] };
  const e = E.record(c, { draftId: "d1", stamp: { filedAt: "2025-03-14", caseNumber: "24-1-0123-45" }, original: { id: "o1", name: "m.pdf", sha256: "ab" }, now: new Date("2025-03-15T00:00:00Z") });
  assert.strictEqual(c.filings[0], e);
  assert.strictEqual(e.title, "Motion to Compel");
  assert.deepStrictEqual(c.drafts[0].filed, { at: "2025-03-14", filingId: e.id });
  assert.strictEqual(c.caseInfo.caseNumber, "24-1-0123-45");
  E.record(c, { stamp: { caseNumber: "OTHER" } });
  assert.strictEqual(c.caseInfo.caseNumber, "24-1-0123-45");
});

test("portals: the saved site first, then the state's known sites; providers can be registered", () => {
  const ps = E.portalsFor({ jurisdiction: "GA", efiling: { portalUrl: "https://example.test/efile" } });
  assert.strictEqual(ps[0].url, "https://example.test/efile");
  assert.ok(ps.some(p => p.name === "PeachCourt"));
  assert.strictEqual(E.portalsFor({ caseInfo: { court: "United States District Court" } })[0].name, "PACER / CM/ECF");
  E.register({ id: "t", name: "Test", submit: async () => "ok" });
  assert.strictEqual(E.get("t").kind, "api");
  assert.ok(E.list().some(p => p.id === "guided"));
});
