// Workplace safety complaint (OSHA) and retaliation (#1040)
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../modules/workplace-safety");

test("record and hazards validate", () => {
  const c = {};
  assert.match(W.set(c, { adverseOn: "Friday" }).error, /adverseOn should be/);
  assert.equal(W.set(c, { employer: "Acme", confidential: "yes" }).record.confidential, true);
  assert.match(W.addHazard(c, { what: "" }).error, /what the hazard is/);
  assert.match(W.addHazard(c, { what: "No guard", since: "spring" }).error, /since should be/);
  assert.equal(W.addHazard(c, { what: "No guard on saw", where: "Line 2" }).item.id, "H1");
  assert.equal(W.updateHazard(c, "H1", { fixed: true }).item.fixed, true);
  assert.match(W.updateHazard(c, "H9", {}).error, /No hazard H9/);
  assert.match(W.removeHazard(c, "H9").error, /No hazard H9/);
  assert.equal(W.removeHazard(c, "H1").ok, true);
});

test("unfixed hazards, 30-day retaliation deadline, timing", () => {
  const c = {}, today = "2026-12-18";
  W.set(c, { employer: "Acme", toldEmployerOn: "2026-12-01", adverseOn: "2026-12-10", adverse: "Fired", imminent: true });
  W.addHazard(c, { what: "Blocked fire exit", injuries: "None yet" });
  const A = W.analysis(c, { today });
  assert.deepEqual([A.open, A.unfixed, A.retaliationBy, A.retaliationLeft, A.retaliationNear, A.soonAfter], [1, true, "2027-01-09", 22, false, true]);
  const w = W.warnings(c, { today: "2027-01-02" }).join("\n");
  for (const s of ["1-800-321-6742", "still not fixed", "due to OSHA by January 9, 2027 (7 days left)", "soon after the safety report", "not to tell the employer your name", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(W.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["osh-11c", "2027-01-09"]]);
  assert.match(W.warnings(c, { today: "2027-01-20" }).join("\n"), /ran on January 9, 2027/);
  W.set(c, { retaliationFiledOn: "2026-12-15" });
  assert.deepEqual(W.deadlineEntries(c, { today }), []);
});

test("drafts", () => {
  const c = {};
  W.set(c, { employer: "Acme <Co>", worksite: "Plant 3", toldEmployerOn: "2026-12-01", oshaFiledOn: "2026-12-05", oshaCase: "123", adverse: "Hours cut", adverseOn: "2026-12-10", confidential: true, statePlan: true });
  W.addHazard(c, { what: "Blocked fire exit", where: "Dock", since: "2026-11-01" });
  const comp = W.complaintHtml(c, { name: "Pat" });
  for (const s of ["State occupational safety", "Acme &lt;Co&gt;, Plant 3", "Blocked fire exit, at Dock, since November 1, 2026", "do not reveal my name", "Pat"]) assert.ok(comp.includes(s), s);
  assert.match(W.retaliationHtml(c, { today: "2026-12-18" }), /to OSHA on December 5, 2026 \(case 123\)[\s\S]*Hours cut on December 10, 2026[\s\S]*File by: January 9, 2027/);
  assert.match(W.employerHtml(c), /Plant 3[\s\S]*Blocked fire exit/);
});
