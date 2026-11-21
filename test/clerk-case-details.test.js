// Run with: npm test
// Syncing case details from clerk documents: rules, mocked AI, comparison and applying. No network.
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/clerk-case-details");

const CAPTION = `IN THE SUPERIOR COURT OF FULTON COUNTY
STATE OF GEORGIA
JANE DOE,
Plaintiff,
v.
ACME HOLDINGS LLC,
Defendant.
CIVIL ACTION FILE NO. 2026CV123456
Judge Alex Smith
Respectfully submitted, Pat Lawyer, Bar No. 123456, Lawyer & Co, 1 Main St, Atlanta, GA 30303, (404) 555-0100, pat@lawyer.com`;
const pages = [{ page: 1, text: CAPTION }];

test("rules read court, county, case number, judge and the caption", () => {
  const got = Object.fromEntries(C.rulesForPages(pages).map(c => [c.field, c.value]));
  assert.equal(got.courtType, "Superior Court");
  assert.equal(got.county, "Fulton County");
  assert.equal(got.caseNumber, "2026CV123456");
  assert.equal(got.judge, "Hon. Alex Smith");
  assert.equal(got.plaintiff, "JANE DOE");
  assert.equal(got.defendant, "ACME HOLDINGS LLC");
});

const reply = () => ({
  courtType: { value: "Superior Court", quote: "IN THE SUPERIOR COURT OF FULTON COUNTY", page: 1 },
  county: { value: "", quote: "", page: 0 }, caseNumber: { value: "", quote: "", page: 0 }, judge: { value: "", quote: "", page: 0 },
  plaintiff: { value: "", quote: "", page: 0 }, defendant: { value: "", quote: "", page: 0 },
  plaintiffSide: { representedByAttorney: true, name: "Pat Lawyer", barNumber: "123456", firm: "Lawyer & Co", address: "1 Main St, Atlanta, GA 30303", phone: "(404) 555-0100", email: "pat@lawyer.com", quote: "Pat Lawyer, Bar No. 123456, Lawyer & Co", page: 1 },
  defendantSide: { representedByAttorney: false, name: "Invented Person", barNumber: "", firm: "", address: "", phone: "", email: "", quote: "not in the document", page: 1 }
});

test("AI values map to our side and unsupported values are dropped", async () => {
  const r = await C.readDocument({ pages, ask: async () => reply(), partyRole: "PLAINTIFF" });
  assert.equal(r.usedAI, true);
  const f = Object.fromEntries(r.candidates.map(c => [c.field, c.value]));
  assert.equal(f.counselName, "Pat Lawyer");
  assert.equal(f.filerEmail, "pat@lawyer.com");
  assert.equal(f.serveOnName, undefined);
  assert.equal(r.candidates.find(c => c.field === "courtType").source, "both");
});

test("AI failure falls back to the rules", async () => {
  const r = await C.readDocument({ pages, ask: async () => { throw new Error("down"); } });
  assert.equal(r.usedAI, false);
  assert.equal(r.failures.length, 1);
  assert.ok(r.candidates.length >= 5);
});

test("diff skips equal values, flags overwrites, and applying needs approval", async () => {
  const r = await C.readDocument({ pages });
  const caseData = { caseInfo: { courtType: "Superior Court", county: "Cobb County", caseNumber: "", judge: "hon. alex smith", plaintiff: "", defendant: "" } };
  const changes = C.diff(caseData.caseInfo, [{ docUid: "u1", docName: "Complaint", candidates: r.candidates }]);
  assert.deepEqual(changes.map(c => c.field), ["county", "caseNumber", "plaintiff", "defendant"]);
  const county = changes.find(c => c.field === "county");
  assert.equal(county.overwrites, true);
  assert.equal(county.from, "Cobb County");
  assert.equal(county.docName, "Complaint");
  assert.equal(C.applyChanges(caseData, changes, []), 0);
  assert.equal(caseData.caseInfo.county, "Cobb County");
  assert.equal(C.applyChanges(caseData, changes, ["cd-county"]), 1);
  assert.equal(caseData.caseInfo.county, "Fulton County");
  assert.equal(caseData.caseInfo.caseNumber, "");
});

test("when documents disagree the majority wins and the other value is listed", () => {
  const cand = (value, p) => ({ field: "judge", value, quote: "q", page: p, source: "rules" });
  const changes = C.diff({}, [
    { docUid: "a", docName: "A", candidates: [cand("Hon. X Y", 1)] },
    { docUid: "b", docName: "B", candidates: [cand("Hon. Z W", 1)] },
    { docUid: "c", docName: "C", candidates: [cand("Hon. Z W", 2)] }
  ]);
  assert.equal(changes[0].to, "Hon. Z W");
  assert.equal(changes[0].alternatives[0].value, "Hon. X Y");
});
