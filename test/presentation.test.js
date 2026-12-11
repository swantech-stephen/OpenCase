// Presentation mode (issue #220): calling up exhibits by trial number, drag rectangles, the exhibit log, outlines
const test = require("node:test");
const assert = require("node:assert");
const Presentation = require("../modules/presentation");
const TrialExhibits = require("../modules/trial-exhibits");
const ProductionExport = require("../modules/production-export");

function makeCase() {
  const ex = (n, pages) => ({ id: `Exhibit ${n}`, uid: `u${n}`, tags: ["Exhibit"], pages: Array.from({ length: pages }, (_, i) => ({ rawText: `Ex ${n} page ${i + 1}` })) });
  const caseData = { partyRole: "PLAINTIFF", documents: [ex(1, 3), ex(2, 1), ex(3, 5)] };
  TrialExhibits.set(caseData, [ProductionExport.keyOf(caseData.documents[2]), ProductionExport.keyOf(caseData.documents[0])]);
  return caseData;
}

test("calls up pages by trial number or exhibit number", () => {
  const c = makeCase();
  assert.deepStrictEqual(Presentation.parseCall(c, "P-1, page 3"), { index: 2, page: 2, label: "P-1", pages: 5 });
  assert.deepStrictEqual(Presentation.parseCall(c, "p2 pg 9"), { index: 0, page: 2, label: "P-2", pages: 3 });
  assert.strictEqual(Presentation.parseCall(c, "2").index, 0);           // a bare number is a trial number here
  assert.strictEqual(Presentation.parseCall(c, "Exhibit 2").label, "Exhibit 2");
  assert.strictEqual(Presentation.parseCall(c, "Ex. 3, p. 4").page, 3);
  assert.strictEqual(Presentation.parseCall(c, "Exhibit 3").label, "P-1");
  assert.strictEqual(Presentation.parseCall(c, "P-9"), null);
  assert.strictEqual(Presentation.parseCall({ documents: c.documents }, "2").index, 1); // no trial exhibits: working number
});

test("rectangles, the exhibit log and the trial exhibit list", () => {
  assert.deepStrictEqual(Presentation.rect({ x: 0.8, y: 0.9 }, { x: 0.2, y: 1.4 }), { x: 0.2, y: 0.9, w: 0.6000000000000001, h: 0.09999999999999998 });
  assert.strictEqual(Presentation.rect({ x: 0.5, y: 0.5 }, { x: 0.502, y: 0.7 }), null);
  const c = makeCase();
  const key = ProductionExport.keyOf(c.documents[2]);
  Presentation.record(c, key, "offered", { now: "2027-03-01T15:00:00Z", label: "P-1" });
  Presentation.record(c, key, "objected", { now: "2027-03-01T15:01:00Z", label: "P-1", note: "Hearsay" });
  Presentation.record(c, key, "admitted", { now: "2027-03-02T15:02:00Z", label: "P-1" });
  assert.strictEqual(Presentation.record(c, key, "maybe"), null);
  assert.deepStrictEqual(Presentation.statusOf(c, key), { offered: "2027-03-01", objected: "2027-03-01", admitted: "2027-03-02", excluded: "", withdrawn: "" });
  const html = TrialExhibits.listHtml(c);
  assert.match(html, /P-1<\/td>[\s\S]*2027-03-01[\s\S]*2027-03-01[\s\S]*2027-03-02/);
});

test("a witness outline as checklist lines", () => {
  const items = Presentation.outlineItems({
    facts: [{ number: 4, status: "Denied", text: "Signed the lease" }],
    exhibits: [{ label: "Exhibit 2", pages: [1, 3] }],
    discovery: [{ label: "Their interrogatory 3", text: "Denies notice" }],
    testimony: [{ own: true, cite: "Smith Dep.", date: "2026-05-01" }]
  });
  assert.deepStrictEqual(items.map(i => i.text), ["[Denied] Signed the lease (chronology 4)", "Exhibit 2, pages 1, 3", "Their interrogatory 3: Denies notice", "Smith Dep. (2026-05-01)"]);
  assert.strictEqual(new Set(items.map(i => i.id)).size, 4);
});
