// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const CaseHash = require("../modules/case-hash");

test("hash is 14 hex digits and deterministic", () => {
  const data = { caseInfo: { plaintiff: "A" }, exhibits: [] };
  const h = CaseHash.compute(data);
  assert.match(h, /^[0-9a-f]{14}$/);
  assert.equal(CaseHash.compute({ caseInfo: { plaintiff: "A" }, exhibits: [] }), h);
});

test("any edit changes the hash", () => {
  const a = CaseHash.compute({ caseInfo: { plaintiff: "A" }, exhibits: [] });
  const b = CaseHash.compute({ caseInfo: { plaintiff: "B" }, exhibits: [] });
  const c = CaseHash.compute({ caseInfo: { plaintiff: "A" }, exhibits: [{ name: "x" }] });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});

test("the stored hash is not part of what is hashed", () => {
  const data = { caseInfo: {}, exhibits: [] };
  assert.equal(CaseHash.update(data), true);
  const stored = data.caseHash;
  assert.equal(CaseHash.compute(data), stored);
  assert.equal(CaseHash.update(data), false);
  assert.equal(data.caseHash, stored);
});

test("update refreshes the stored hash after an edit and survives a JSON round trip", () => {
  const data = { caseInfo: {}, exhibits: [] };
  CaseHash.update(data);
  const before = data.caseHash;
  data.caseInfo.plaintiff = "Smith";
  assert.equal(CaseHash.update(data), true);
  assert.notEqual(data.caseHash, before);
  const exported = JSON.parse(JSON.stringify(data, null, 2));
  assert.equal(exported.caseHash, data.caseHash);
  assert.equal(CaseHash.compute(exported), exported.caseHash);
});

test("format groups digits for display", () => {
  assert.equal(CaseHash.format("0123456789abcd"), "0123-4567-89ab-cd");
  assert.equal(CaseHash.format(""), "");
});

test("long strings such as page images still change the hash when they change (issue #70)", () => {
  const img = n => `data:image/jpeg;base64,${String(n).repeat(5000)}`;
  const data = { documents: [{ id: "Exhibit 1", pages: [{ imageBase64: img(1) }] }] };
  const h1 = CaseHash.compute(data);
  assert.equal(CaseHash.compute({ documents: [{ id: "Exhibit 1", pages: [{ imageBase64: img(1) }] }] }), h1, "same content, same hash");
  data.documents[0].pages[0].imageBase64 = img(2);
  assert.notEqual(CaseHash.compute(data), h1);
  // A one-character change at the end of a long string counts too
  data.documents[0].pages[0].imageBase64 = img(2) + "x";
  const h3 = CaseHash.compute(data);
  data.documents[0].pages[0].imageBase64 = img(2) + "y";
  assert.notEqual(CaseHash.compute(data), h3);
  // And the text hashed stays small however large the case is
  assert.ok(CaseHash.contentText(data).length < 300);
});
