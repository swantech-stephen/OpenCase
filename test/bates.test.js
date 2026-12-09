// Run with: npm test
// Bates numbering calculation, configuration, and pagination tests
const test = require("node:test");
const assert = require("node:assert/strict");
const Bates = require("../modules/bates-numbering");

test("default prefix reflects party role", () => {
  assert.equal(Bates.defaultPrefix("PLAINTIFF"), "PLTF-");
  assert.equal(Bates.defaultPrefix("plaintiff"), "PLTF-");
  assert.equal(Bates.defaultPrefix(undefined), "PLTF-");
  assert.equal(Bates.defaultPrefix("DEFENDANT"), "DEF-");
  assert.equal(Bates.defaultPrefix("defendant"), "DEF-");
});

test("formatBates formats numbers with prefix and padding", () => {
  assert.equal(Bates.formatBates(1, "PLTF-", 6), "PLTF-000001");
  assert.equal(Bates.formatBates(42, "DEF-", 6), "DEF-000042");
  assert.equal(Bates.formatBates(1234, "DOC-", 4), "DOC-1234");
  assert.equal(Bates.formatBates(10, "", 3), "010");
  assert.equal(Bates.formatBates(0, "X-", 5), "X-00001"); // minimum 1
});

test("getBatesConfig uses defaults or custom case settings", () => {
  const emptyCase = { partyRole: "PLAINTIFF" };
  const def = Bates.getBatesConfig(emptyCase);
  assert.equal(def.prefix, "PLTF-");
  assert.equal(def.startNumber, 1);
  assert.equal(def.digits, 6);

  const customCase = {
    partyRole: "DEFENDANT",
    batesConfig: { prefix: "STATE-", startNumber: 100, digits: 5 }
  };
  const custom = Bates.getBatesConfig(customCase);
  assert.equal(custom.prefix, "STATE-");
  assert.equal(custom.startNumber, 100);
  assert.equal(custom.digits, 5);
});

test("calculateExhibitBates numbers pages sequentially across exhibits", () => {
  const caseData = {
    partyRole: "PLAINTIFF",
    exhibits: [
      { id: "Exhibit 1", pages: [{}, {}, {}] }, // 3 pages: 1..3
      { id: "Exhibit 2", pages: [{}] },         // 1 page: 4
      { id: "Exhibit 3", pages: [{}, {}] }       // 2 pages: 5..6
    ]
  };

  const res = Bates.calculateExhibitBates(caseData);
  assert.equal(res.totalPages, 6);
  assert.equal(res.exhibits.length, 3);

  assert.equal(res.exhibits[0].batesStart, "PLTF-000001");
  assert.equal(res.exhibits[0].batesEnd, "PLTF-000003");
  assert.deepEqual(res.exhibits[0].pageBates, [
    "PLTF-000001",
    "PLTF-000002",
    "PLTF-000003"
  ]);

  assert.equal(res.exhibits[1].batesStart, "PLTF-000004");
  assert.equal(res.exhibits[1].batesEnd, "PLTF-000004");
  assert.deepEqual(res.exhibits[1].pageBates, ["PLTF-000004"]);

  assert.equal(res.exhibits[2].batesStart, "PLTF-000005");
  assert.equal(res.exhibits[2].batesEnd, "PLTF-000006");
  assert.deepEqual(res.exhibits[2].pageBates, ["PLTF-000005", "PLTF-000006"]);
});

test("updateCaseBates writes batesStart, batesEnd and page.batesNumber directly to caseData", () => {
  const caseData = {
    partyRole: "DEFENDANT",
    batesConfig: { prefix: "DEF-", startNumber: 50, digits: 4 },
    exhibits: [
      { id: "Exhibit A", pages: [{ label: "p1" }, { label: "p2" }] }
    ]
  };

  Bates.updateCaseBates(caseData);
  assert.equal(caseData.exhibits[0].batesStart, "DEF-0050");
  assert.equal(caseData.exhibits[0].batesEnd, "DEF-0051");
  assert.equal(caseData.exhibits[0].pages[0].batesNumber, "DEF-0050");
  assert.equal(caseData.exhibits[0].pages[1].batesNumber, "DEF-0051");
});

test("an exhibit with no pages takes one number, so the next exhibit doesn't reuse it (#111)", () => {
  const caseData = {
    partyRole: "PLAINTIFF",
    exhibits: [
      { id: "Exhibit 1", pages: [] },
      { id: "Exhibit 2", pages: [{}] }
    ]
  };

  const res = Bates.calculateExhibitBates(caseData);
  assert.equal(res.totalPages, 2);
  assert.equal(res.exhibits[0].pageCount, 0);
  assert.equal(res.exhibits[0].batesStart, "PLTF-000001");
  assert.deepEqual(res.exhibits[0].pageBates, ["PLTF-000001"]);
  assert.equal(res.exhibits[1].batesStart, "PLTF-000002");
  assert.equal(res.exhibits[1].batesEnd, "PLTF-000002");
});
