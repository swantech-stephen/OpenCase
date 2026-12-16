// Record a routine (#579)
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/routines");
const P = require("../modules/playbooks");

const ex = (id, n = 1) => ({ id, pages: Array.from({ length: n }, () => ({ text: "x" })) });
const caseData = () => ({ exhibits: [ex("Exhibit 1"), ex("Exhibit 2"), ex("Exhibit 3")], discoveryFiles: [], timeline: [] });

test("button presses become tool steps on the document they named; other presses aren't recorded", () => {
  const c = caseData();
  assert.deepEqual(R.step("addDocumentTag", ["exhibit", 1, "#photos"], c), { tool: "tag_document", args: { exhibitId: "Exhibit 2", tag: "photos" }, label: 'Tag Exhibit 2 "photos"', doc: "Exhibit 2" });
  assert.equal(R.step("reanalyzeExhibit", [2], c).args.exhibitId, "Exhibit 3");
  assert.equal(R.step("runFilingCheck", [], c).tool, "check_filings");
  assert.equal(R.step("addDocumentTag", ["exhibit", 9, "x"], c), null);
  assert.equal(R.step("renderAll", [], c), null);
});

test("generalizing makes the document a slot the routine asks for, and filling puts another in", () => {
  const c = caseData();
  const steps = [R.step("reanalyzeExhibit", [1], c), R.step("addDocumentTag", ["exhibit", 1, "photos"], c), R.step("runFilingCheck", [], c)];
  const g = R.generalize(steps);
  assert.deepEqual(g.slots, [{ name: "document", example: "Exhibit 2" }]);
  assert.deepEqual(g.steps.map(s => s.label), ["Describe the document again with AI", 'Tag the document "photos"', "Check the case against the filings"]);
  assert.deepEqual(g.steps[1].args, { exhibitId: "{document}", tag: "photos" });
  assert.deepEqual(R.fill(g.steps[1].args, { document: "Exhibit 3" }).args, { exhibitId: "Exhibit 3", tag: "photos" });
  assert.match(R.fill(g.steps[1].args, {}).error, /Choose the document/);
});

test("a saved routine is a playbook found by name; its plan fills the document or says to choose one", () => {
  const c = caseData();
  const g = R.generalize([R.step("addDocumentTag", ["exhibit", 0, "photos"], c), R.step("findPersonalInfo", [], c)]);
  const pb = R.toPlaybook("New evidence routine", g.steps, g.slots, { existing: P.list() });
  assert.equal(pb.id, "routine-new-evidence-routine");
  assert.equal(pb.description, "Your recorded routine: 2 steps, on the document.");
  P.setCustom(R.clean([pb, { id: "bad" }]));
  try {
    assert.equal(P.find("my new evidence routine").id, pb.id);
    assert.equal(P.find("new evidence").id, pb.id);
    const plan = P.plan(pb.id, c, { values: { document: "Exhibit 3" } });
    assert.deepEqual(plan.map(s => [s.tool, s.args, s.skip]), [["tag_document", { exhibitId: "Exhibit 3", tag: "photos" }, ""], ["find_personal_info", {}, ""]]);
    assert.equal(P.plan(pb.id, c)[0].skip, "Choose the document.");
    assert.equal(P.plan(pb.id, c)[1].skip, "");
    assert.equal(R.toPlaybook("New evidence routine", g.steps, g.slots, { existing: P.list() }).id, "routine-new-evidence-routine-2");
  } finally { P.setCustom([]); }
  assert.equal(P.find("new evidence"), null);
});
