const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/dog-bite");
const DeadlineRules = require("../modules/deadline-rules");

test("dog bite: validation, analysis and warnings", () => {
  const c = {};
  assert.ok(D.set(c, { bittenOn: "Monday" }).error);
  assert.ok(D.set(c, { rabies: "maybe" }).error);
  assert.ok(D.set(c, { state: "Texas" }).error);
  assert.ok(D.addVisit(c, { what: "" }).error);
  let w = D.warnings(c, { today: "2027-03-01" }).join(" ");
  assert.match(w, /rabies shots/); assert.match(w, /animal control/); assert.match(w, /See a doctor/); assert.match(w, /insurance company/); assert.match(w, /time limit/); assert.match(w, /Information, not legal advice\.$/);
  D.set(c, { bittenOn: "2027-02-20", owner: "Pat Lee", dogName: "Bruno", rabies: "current", animalControlOn: "2027-02-20", reportNumber: "AC-77", ownerInsurer: "Acme Mutual", medicalBills: "1,850", lostWages: "600", fileBy: "2027-04-15", state: "ga", lienHolder: "BlueCross" });
  D.addVisit(c, { on: "2027-02-20", what: "ER: cleaned, 4 stitches, antibiotics" });
  assert.strictEqual(D.analysis(c).total, 245000);
  w = D.warnings(c, { today: "2027-03-01" }).join(" ");
  assert.doesNotMatch(w, /rabies shots/); assert.doesNotMatch(w, /Report the bite/); assert.doesNotMatch(w, /See a doctor/);
  assert.match(w, /GA's dog bite rule/); assert.match(w, /less than 90 days/); assert.match(w, /BlueCross may ask to be repaid/);
});

test("dog bite: drafts and deadlines", () => {
  const c = {};
  D.set(c, { bittenOn: "2027-02-20", place: "Oak Park", owner: "Pat Lee", ownerAddress: "1 Elm St", dogName: "Bruno", whatHappened: "The dog ran off its leash and bit my left calf.", rabies: "observation", medicalBills: "1850", demandSentOn: "2027-03-10", fileBy: "2029-02-20", priorBites: "bit a mail carrier in 2026" });
  D.addVisit(c, { on: "2027-02-21", what: "Urgent care" });
  const notice = D.noticeHtml(c, { name: "Sam Roe", today: "2027-02-25" });
  assert.match(notice, /Notice of claim for a dog bite on February 20, 2027/);
  assert.match(notice, /homeowner's or renter's insurance company/);
  const demand = D.demandHtml(c, { name: "Sam Roe", today: "2027-03-10" });
  assert.match(demand, /bit a mail carrier/); assert.match(demand, /Medical bills: \$1,850\.00/); assert.match(demand, /April 9, 2027/);
  assert.match(D.smallClaimsHtml(c), /File by: February 20, 2029/);
  const d = DeadlineRules.list(c, { now: "2027-02-22" }).filter(e => e.kind === "dog-bite").map(e => [e.id, e.due]);
  assert.deepStrictEqual(d.sort(), [["dog-file-by", "2029-02-20"], ["dog-observation", "2027-03-02"], ["dog-respond", "2027-04-09"]]);
});

test("dog bite: a case kind and its words", () => {
  const K = require("../modules/case-kinds");
  const k = K.KINDS.find(x => x.id === "dog-bite");
  assert.ok(k && k.open === "openDogBite" && k.data === "dogBite");
});
