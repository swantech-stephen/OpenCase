const test = require("node:test");
const assert = require("node:assert");
const L = require("../modules/license-suspension");
const DeadlineRules = require("../modules/deadline-rules");

test("notice, reasons, hearing window, steps and warnings", () => {
  const c = {};
  assert.ok(L.set(c, { reasonKind: "speeding" }).error);
  assert.ok(L.set(c, { outcome: "maybe" }).error);
  assert.ok(L.set(c, { hearingDays: "soon" }).error);
  assert.ok(L.set(c, { noticeOn: "1/2/27" }).error);
  assert.ok(L.addStep(c, { what: " " }).error);
  let w = L.warnings(c).join(" ");
  assert.match(w, /Don't drive while the license is suspended/); assert.match(w, /Find the notice date/); assert.match(w, /Court fines and fees/); assert.match(w, /restricted or hardship license/);
  L.set(c, { reasonKind: "dui", noticeOn: "2027-03-01", effectiveOn: "2027-03-31", lengthDays: "90" });
  let A = L.analysis(c);
  assert.deepStrictEqual([A.hearingDays, A.hearingBy, A.endsOn], [10, "2027-03-11", "2027-06-29"]);
  w = L.warnings(c, { today: "2027-03-02" }).join(" ");
  assert.match(w, /by 2027-03-11 \(10 days from the notice, a common window/); assert.match(w, /separate from the criminal case/); assert.doesNotMatch(w, /has passed/);
  assert.match(L.warnings(c, { today: "2027-03-12" }).join(" "), /has passed/);
  L.set(c, { hearingDays: "15" });
  assert.strictEqual(L.analysis(c).hearingBy, "2027-03-16");
  L.set(c, { hearingDays: "" });
  assert.strictEqual(L.analysis(c).hearingBy, "2027-03-11");
  assert.ok(L.suggestedSteps("dui").some(s => /interlock/.test(s)));
  L.suggestedSteps("dui").forEach(what => L.addStep(c, { what }));
  assert.strictEqual(L.read(c).steps.length, 5);
  L.setStep(c, "S1", true);
  assert.strictEqual(L.analysis(c).stepsLeft, 4);
  assert.ok(L.setStep(c, "S9", true).error);
  assert.ok(L.removeStep(c, "S2").removed);
  L.set(c, { reasonKind: "support", outcome: "lost", sr22: "yes", need: "Work" });
  w = L.warnings(c).join(" ");
  assert.match(w, /child support agency/); assert.match(w, /SR-22/); assert.match(w, /ask a court to review/); assert.doesNotMatch(w, /write that down/); assert.match(w, /Information, not legal advice\.$/);
});

test("deadlines and drafts", () => {
  const c = {};
  L.set(c, { state: "Ohio", licenseNo: "<AB123>", reasonKind: "unpaid", reason: "Failure to pay citation 22-TR-1", noticeOn: "2027-05-01", effectiveOn: "2027-06-01", lengthDays: "30", hearingOn: "2027-05-20", need: "Drive to dialysis three times a week" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "license-suspension").map(e => [e.id, e.due]).sort(), [["dls-ends", "2027-07-01"], ["dls-hearing", "2027-05-31"], ["dls-hearing-date", "2027-05-20"]]);
  const h = L.hearingHtml(c, { today: "2027-05-02" });
  assert.match(h, /Ohio Department of Motor Vehicles/); assert.match(h, /&lt;AB123&gt;/); assert.match(h, /“Failure to pay citation 22-TR-1”/); assert.match(h, /pauses \(stays\)/); assert.match(h, /June 1, 2027/);
  assert.match(L.recordsHtml(c, {}), /failure to pay or appear/);
  assert.match(L.hardshipHtml(c, {}), /dialysis/);
  L.set(c, { hearingAskedOn: "2027-05-03", outcome: "won", lengthDays: "" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "license-suspension").length, 0);
});
