const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/bed-bugs");
const DeadlineRules = require("../modules/deadline-rules");

test("bed bugs: rental notice, treatments and warnings", () => {
  const c = {};
  assert.ok(B.set(c, { foundOn: "yesterday" }).error);
  assert.ok(B.set(c, { place: "tent" }).error);
  assert.ok(B.addTreatment(c, {}).error);
  assert.ok(B.addItem(c, { what: "" }).error);
  let w = B.warnings(c, { today: "2027-05-01" }).join(" ");
  assert.match(w, /Tell your landlord in writing/); assert.match(w, /withholding rent/); assert.match(w, /Information, not legal advice\.$/);
  B.set(c, { where: "12 Oak St", unit: "3B", owner: "Oak Mgmt", foundOn: "2027-04-10", noticeOn: "2027-04-11", city: "Chicago", state: "il" });
  w = B.warnings(c, { today: "2027-05-01" }).join(" ");
  assert.match(w, /No inspection or treatment since your notice of 2027-04-11/); assert.match(w, /Chicago, IL's bed bug/);
  B.addTreatment(c, { on: "2027-05-02", company: "Super Spray", professional: false, result: "returned" });
  B.addItem(c, { what: "Mattress", cost: "600" });
  w = B.warnings(c, { today: "2027-05-10" }).join(" ");
  assert.doesNotMatch(w, /No inspection or treatment since/); assert.match(w, /wasn't done by a licensed pest control/); assert.match(w, /came back/); assert.match(w, /\$600\.00/);
});

test("bed bugs: hotel, drafts and deadlines", () => {
  const c = {};
  B.set(c, { place: "hotel", where: "Bayview Inn", unit: "212", stayFrom: "2027-06-01", stayTo: "2027-06-03", foundOn: "2027-06-02", bites: "bites on arms", medicalCost: "85", charges: "389.40" });
  B.addItem(c, { what: "Suitcase", cost: "120" }); B.addItem(c, { what: "Laundry", action: "cleaned", cost: "35" });
  assert.strictEqual(B.analysis(c).total, 62940);
  assert.match(B.warnings(c).join(" "), /keep luggage off the floor/);
  assert.match(B.noticeHtml(c, { name: "Sam", today: "2027-06-02" }), /written incident report/);
  const r = B.reimbursementHtml(c, { name: "Sam", today: "2027-06-10" });
  assert.match(r, /Room charges: \$389\.40/); assert.match(r, /Laundry \(cleaned or treated\): \$35\.00/); assert.match(r, /pay \$629\.40/);
  const rent = {};
  B.set(rent, { where: "12 Oak St", noticeOn: "2027-04-11", answerDays: 10 });
  B.addTreatment(rent, { on: "2027-04-01", company: "Bugs Away", result: "partial", followUpOn: "2027-05-01" });
  assert.match(B.complaintHtml(rent), /Bugs Away: still some/);
  const ids = DeadlineRules.list(rent, { now: "2027-04-12" }).filter(e => e.kind === "bed-bugs").map(e => [e.id, e.due]).sort();
  assert.deepStrictEqual(ids, [["bb-answer", "2027-04-21"], ["bb-follow-T1", "2027-05-01"]]);
  B.updateTreatment(rent, "T1", { on: "2027-04-15" });
  assert.ok(!B.deadlineEntries(rent, { today: "2027-04-12" }).some(e => e.id === "bb-answer"));
});

test("bed bugs: a case kind", () => {
  const k = require("../modules/case-kinds").KINDS.find(x => x.id === "bed-bugs");
  assert.ok(k && k.open === "openBedBugs" && k.data === "bedBugs");
});
