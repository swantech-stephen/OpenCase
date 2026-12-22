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

test("the label list is kept between lookups, and rebuilt when a document's name, pages or page labels change", () => {
  const data = { exhibits: [{ id: "Exhibit 1", pages: [{}, {}] }, { id: "Exhibit 2", pages: [{}] }], discoveryFiles: [] };
  assert.deepEqual(ExhibitRef.resolve(data, "Exhibit 2, Pg 1"), { kind: "exhibit", index: 1, page: 0 });
  // a page added
  data.exhibits[1].pages.push({});
  assert.deepEqual(ExhibitRef.resolve(data, "Exhibit 2, Pg 2"), { kind: "exhibit", index: 1, page: 1 });
  // an exhibit renamed
  data.exhibits[1].id = "Exhibit 7";
  assert.deepEqual(ExhibitRef.resolve(data, "Exhibit 7, Pg 1"), { kind: "exhibit", index: 1, page: 0 });
  assert.equal(ExhibitRef.resolve(data, "Exhibit 2, Pg 1"), null);
  // a page given its own label
  data.exhibits[0].pages[1].pageLabel = "Lease, signature page";
  assert.deepEqual(ExhibitRef.resolve(data, "Lease, signature page"), { kind: "exhibit", index: 0, page: 1 });
  // an exhibit removed, a discovery document and an Answer added
  data.exhibits.shift();
  assert.deepEqual(ExhibitRef.resolve(data, "Exhibit 7"), { kind: "exhibit", index: 0, page: null });
  assert.equal(ExhibitRef.resolve(data, "Exhibit 1"), null);
  data.discoveryFiles.push({ id: "Their answers", pages: [{}] });
  assert.deepEqual(ExhibitRef.resolve(data, "Their answers, Pg 1"), { kind: "discovery", index: 0, page: 0 });
  data.answer = { pages: [{}] };
  assert.deepEqual(ExhibitRef.resolve(data, "Answer, Pg 1"), { kind: "answer", index: 0, page: 0 });
  // another case entirely
  assert.equal(ExhibitRef.resolve({ exhibits: [{ id: "Exhibit 3", pages: [{}] }] }, "Exhibit 7"), null);
});

test("looking up every citation of a large case is quick", () => {
  const data = { exhibits: Array.from({ length: 320 }, (_, e) => ({ id: `Exhibit ${e + 1}`, pages: Array.from({ length: 6 }, () => ({})) })) };
  const t = Date.now();
  let found = 0;
  for (let i = 0; i < 3000; i++) if (ExhibitRef.resolve(data, `Exhibit ${1 + i % 320}, Pg ${1 + i % 6}`)) found++;
  assert.equal(found, 3000);
  // About 12 seconds when the list was rebuilt for each one; well under a second now, with room for a slow machine
  assert.ok(Date.now() - t < 3000, `${Date.now() - t} ms`);
});
