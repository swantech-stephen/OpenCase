// Run with: npm test
// Tests for law and statute reference library
const test = require("node:test");
const assert = require("node:assert/strict");
const Laws = require("../modules/law-references");

test("listStatutes returns default procedural rules and statutes", () => {
  const statutes = Laws.listStatutes();
  assert.ok(statutes.length >= 15);
  const frcp26 = statutes.find(s => s.id === "FRCP-26");
  assert.ok(frcp26);
  assert.equal(frcp26.jurisdiction, "Federal");
  assert.equal(frcp26.citation, "Fed. R. Civ. P. 26");

  const ocga12 = statutes.find(s => s.id === "OCGA-9-11-12");
  assert.ok(ocga12);
  assert.equal(ocga12.jurisdiction, "Georgia");
});

test("findStatute matches by citation, title, or tag", () => {
  const matchFrcp = Laws.findStatute("Rule 56");
  assert.ok(matchFrcp.length >= 1);
  assert.equal(matchFrcp[0].id, "FRCP-56");

  const matchOcga = Laws.findStatute("9-11-33");
  assert.ok(matchOcga.length >= 1);
  assert.equal(matchOcga[0].id, "OCGA-9-11-33");

  const matchTitle = Laws.findStatute("Breach of Contract");
  assert.ok(matchTitle.length >= 1);
  assert.equal(matchTitle[0].id, "OCGA-13-6-1");
});

test("addCustomStatute appends to caseData.statutes", () => {
  const caseData = {};
  const added = Laws.addCustomStatute(caseData, {
    citation: "17 U.S.C. § 106",
    title: "Exclusive rights in copyrighted works",
    jurisdiction: "Federal Copyright",
    tag: "17 U.S.C. § 106"
  });

  assert.ok(added);
  assert.equal(caseData.statutes.length, 1);
  assert.equal(caseData.statutes[0].citation, "17 U.S.C. § 106");

  const search = Laws.findStatute("Copyright", caseData);
  assert.ok(search.some(s => s.citation === "17 U.S.C. § 106"));
});
