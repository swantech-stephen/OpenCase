// Run with: npm test
// Issue #82 moved uploaded documents from three lists (exhibits, answer, discoveryFiles) to one tagged list
// (caseData.documents). The shared modules must give the same answers for a case saved either way.
const test = require("node:test");
const assert = require("node:assert/strict");
const CaseDocs = require("../modules/case-documents");
const BatesNumbering = require("../modules/bates-numbering");
const CaseSearch = require("../modules/case-search");
const ActionItems = require("../modules/get-action-items");
const ResponseAI = require("../modules/response-ai");
const DiscoveryAI = require("../modules/discovery-ai");
const ExhibitRef = require("../modules/exhibit-ref");

const page = (label, text) => ({ pageLabel: label, rawText: text });

function legacyCase() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Smith", defendant: "Jones" },
    exhibits: [
      { id: "Exhibit 1", userDescription: "Signed contract", pages: [page("Exhibit 1, Pg 1", "agreement between the parties"), page("Exhibit 1, Pg 2", "signature")] },
      { id: "Exhibit 2", userDescription: "", description: "Invoice", pages: [page("Exhibit 2, Pg 1", "invoice 1043 unpaid")] }
    ],
    answer: { id: "Answer", pages: [page("Answer, Pg 1", "Defendant denies paragraph 4")] },
    discoveryFiles: [{ id: "Interrogatories", pages: [page("Interrogatories, Pg 1", "INTERROGATORY NO. 1: identify witnesses")] }],
    timeline: [], counts: [], interrogatories: [], documentRequests: []
  };
}
const newCase = () => CaseDocs.migrate(legacyCase());

test("Bates numbers are the same, and written onto the exhibits, in both shapes", () => {
  const before = BatesNumbering.calculateExhibitBates(legacyCase());
  const after = BatesNumbering.calculateExhibitBates(newCase());
  assert.deepEqual(after, before);
  assert.equal(after.totalPages, 3);

  const data = newCase();
  BatesNumbering.updateCaseBates(data);
  const [e1, e2] = CaseDocs.exhibits(data);
  assert.equal(e1.batesStart, "PLTF-000001");
  assert.equal(e2.pages[0].batesNumber, "PLTF-000003");
  assert.equal(CaseDocs.answer(data).batesStart, undefined, "the answer is not Bates numbered");
});

test("Ctrl+F search finds page text in both shapes, and custom tags in the new one", () => {
  for (const data of [legacyCase(), newCase()]) {
    const res = CaseSearch.search(data, "invoice 1043");
    assert.equal(res.groups.find(g => g.id === "exhibits").total, 1);
    assert.equal(CaseSearch.search(data, "denies paragraph").groups.find(g => g.id === "answer").total, 1);
    assert.equal(CaseSearch.search(data, "identify witnesses").groups.find(g => g.id === "discoveryFiles").total, 1);
  }
  const data = newCase();
  CaseDocs.addTag(data, CaseDocs.exhibits(data)[1], "Billing dispute");
  const hit = CaseSearch.search(data, "billing dispute").groups.find(g => g.id === "exhibits");
  assert.equal(hit.total, 1);
  assert.equal(hit.results[0].field, "Tags");
});

test("an exhibit without a description is an action item in both shapes", () => {
  for (const data of [legacyCase(), newCase()]) {
    const items = ActionItems.build(data, {}).filter(i => i.type === "EXHIBIT_DESCRIPTION_MISSING");
    assert.deepEqual(items.map(i => [i.exhibitIndex, i.exhibitId]), [[1, "Exhibit 2"]]);
  }
});

test("the AI's exhibit list is the same in both shapes and carries custom tags", () => {
  assert.deepEqual(ResponseAI.buildContext(newCase()).exhibits, ResponseAI.buildContext(legacyCase()).exhibits);
  assert.deepEqual(DiscoveryAI.buildContext(newCase()).exhibits, DiscoveryAI.buildContext(legacyCase()).exhibits);

  const data = newCase();
  CaseDocs.addTag(data, CaseDocs.exhibits(data)[0], "Key");
  const ctx = ResponseAI.buildContext(data);
  assert.deepEqual(ctx.exhibits[0].tags, ["Key"]);
  const prompt = ResponseAI.buildMessages({ kind: "interrogatories", ctx, list: [{ number: 1, text: "Identify", index: 0 }] })[1].content;
  assert.match(prompt, /Exhibit 1 \(2 pages\) \[tags: Key\]: Signed contract/);
});

test("exhibit tags in text resolve the same in both shapes", () => {
  for (const data of [legacyCase(), newCase()]) {
    assert.deepEqual(ExhibitRef.resolve(data, "Exhibit 2, Pg 1"), { kind: "exhibit", index: 1, page: 0 });
    assert.deepEqual(ExhibitRef.resolve(data, "Answer"), { kind: "answer", index: 0, page: null });
    assert.deepEqual(ExhibitRef.resolve(data, "Interrogatories, Pg 1"), { kind: "discovery", index: 0, page: 0 });
  }
});

test("a migrated case, saved and loaded again, keeps tags and colors", () => {
  const data = newCase();
  CaseDocs.addTag(data, CaseDocs.answer(data), "Late");
  CaseDocs.setTagColor(data, "Late", "red");
  const reloaded = CaseDocs.migrate(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(CaseDocs.answer(reloaded).tags, ["answer", "Late"]);
  assert.equal(CaseDocs.tagColor(reloaded, "late"), "red");
});
