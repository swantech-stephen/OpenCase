// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const ExhibitRef = require("../modules/exhibit-ref");

const caseData = {
  exhibits: [
    { id: "Exhibit 1", pages: [{ pageLabel: "Exhibit 1, Pg 1" }, { pageLabel: "Exhibit 1, Pg 2" }] },
    { id: "Exhibit 2", pages: [{}] },
    { id: "Exhibit 12", pages: [{}, {}, {}] }
  ],
  answer: { pages: [{ pageLabel: "Answer, Pg 1" }, {}] },
  discoveryFiles: [
    { id: "Exhibit 1", pages: [{ pageLabel: "Exhibit 1, Pg 1" }] },
    { id: "Interrogatories", pages: [{}, {}] }
  ]
};

test("whole exhibits and their pages", () => {
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 1"), { kind: "exhibit", index: 0, page: null });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 1, Pg 2"), { kind: "exhibit", index: 0, page: 1 });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 2, Pg 1"), { kind: "exhibit", index: 1, page: 0 });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 12, Pg 3"), { kind: "exhibit", index: 2, page: 2 });
});

test("looser spellings match", () => {
  assert.deepEqual(ExhibitRef.resolve(caseData, "Ex. 1, page 2"), { kind: "exhibit", index: 0, page: 1 });
  assert.deepEqual(ExhibitRef.resolve(caseData, "exhibit 12 p. 2"), { kind: "exhibit", index: 2, page: 1 });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 12, Pg 2-3"), { kind: "exhibit", index: 2, page: 1 });
  assert.deepEqual(ExhibitRef.resolve(caseData, " Exhibit 2. "), { kind: "exhibit", index: 1, page: null });
});

test("a page past the end falls back to the whole exhibit", () => {
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 2, Pg 9"), { kind: "exhibit", index: 1, page: null });
});

test("answer and discovery documents", () => {
  assert.deepEqual(ExhibitRef.resolve(caseData, "Answer"), { kind: "answer", index: 0, page: null });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Answer, Pg 2"), { kind: "answer", index: 0, page: 1 });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Discovery 1, Pg 1"), { kind: "discovery", index: 0, page: 0 });
  assert.deepEqual(ExhibitRef.resolve(caseData, "Interrogatories, Pg 2"), { kind: "discovery", index: 1, page: 1 });
});

test("exhibits win over a discovery document that still has an exhibit-style id", () => {
  assert.deepEqual(ExhibitRef.resolve(caseData, "Exhibit 1, Pg 1"), { kind: "exhibit", index: 0, page: 0 });
});

test("unknown tags and empty cases resolve to null", () => {
  assert.equal(ExhibitRef.resolve(caseData, "Exhibit 7"), null);
  assert.equal(ExhibitRef.resolve(caseData, ""), null);
  assert.equal(ExhibitRef.resolve({}, "Exhibit 1"), null);
  assert.equal(ExhibitRef.resolve(null, "Answer"), null);
});
