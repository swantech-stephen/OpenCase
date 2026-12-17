const test = require("node:test");
const assert = require("node:assert/strict");
const TS = require("../modules/their-signatures");

const HEAD = "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST INTERROGATORIES\n\nINTERROGATORY NO. 1: State your name.\nRESPONSE: John Hale.\n";
const GOOD = HEAD + "Respectfully submitted,\n/s/ Jane Roe\nAttorney for Defendant\n\nVERIFICATION\nUnder penalty of perjury I declare the answers are true.\n\nCERTIFICATE OF SERVICE\nI served this on March 4, 2025 by email.";

test("a signed, verified response with a dated certificate has no flags", () => {
  assert.deepEqual(TS.check(GOOD).flags, []);
  assert.equal(TS.check(GOOD).interrogatories, true);
});

test("missing oath, signature and service are each flagged with the rule", () => {
  const f = TS.check(HEAD).flags;
  assert.deepEqual(f.map(x => x.code), ["oath", "signed", "service"]);
  assert.equal(f[0].rule, "Fed. R. Civ. P. 33(b)(3) and (5)");
  assert.equal(TS.check(HEAD, { law: "GA" }).flags[0].rule, "O.C.G.A. § 9-11-33");
  const undated = HEAD + "/s/ Jane Roe\nVERIFICATION sworn\nCERTIFICATE OF SERVICE\nI served this by email.";
  assert.deepEqual(TS.check(undated).flags.map(x => x.code), ["service-date"]);
  // Requests for production don't need an oath
  const rfp = "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR PRODUCTION\nREQUEST NO. 1: All leases.\nRESPONSE: Attached.";
  assert.deepEqual(TS.check(rfp).flags.map(x => x.code), ["signed", "service"]);
});

test("review covers only their responses to our requests, and a resolved one stays listed but done", () => {
  const caseData = { partyRole: "PLAINTIFF", documents: [
    { id: "Discovery 1", name: "def-rogs.pdf", tags: ["discovery"], pages: [{ rawText: HEAD + "x".repeat(40) }] },
    { id: "Discovery 2", name: "our-rogs.pdf", tags: ["discovery"], pages: [{ rawText: "PLAINTIFF'S RESPONSES TO DEFENDANT'S FIRST INTERROGATORIES\nINTERROGATORY NO. 1: x\nRESPONSE: y" + "z".repeat(60) }] },
    { id: "Exhibit 1", name: "lease.pdf", tags: ["evidence"], pages: [{ rawText: HEAD + "x".repeat(40) }] }
  ] };
  const r = TS.review(caseData);
  assert.deepEqual(r.map(x => x.key), ["Discovery 1"]);
  assert.equal(TS.problems(caseData).length, 1);
  TS.setResolved(caseData, "Discovery 1", true);
  assert.equal(TS.problems(caseData).length, 0);
  assert.equal(TS.review(caseData)[0].resolved, true);
  assert.match(TS.letterHtml(TS.review(caseData)), /signed verification for the interrogatory answers/);
  assert.equal(TS.letterHtml([]), "");
});
