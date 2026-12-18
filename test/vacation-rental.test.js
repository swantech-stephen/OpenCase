const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/vacation-rental");
const DeadlineRules = require("../modules/deadline-rules");

test("booking, problems, reporting window, money and warnings", () => {
  const c = {};
  assert.ok(V.set(c, { platform: "myspace" }).error);
  assert.ok(V.set(c, { problem: "meh" }).error);
  assert.ok(V.set(c, { checkIn: "June" }).error);
  assert.ok(V.set(c, { windowHours: "0" }).error);
  assert.ok(V.addProblem(c, { what: "" }).error);
  V.set(c, { place: "Cabin", platform: "airbnb", checkIn: "2027-06-10", checkOut: "2027-06-14", total: "1,200", extraCosts: "300", refund: "200", problem: "unsafe" });
  V.addProblem(c, { on: "2027-06-11", what: "No heat" });
  V.addProblem(c, { on: "2027-06-10", what: "Front door lock broken" });
  const A = V.analysis(c);
  assert.deepStrictEqual([A.found, A.reportBy, A.owed, A.chargebackBy], ["2027-06-10", "2027-06-13", 130000, "2027-10-12"]);
  let w = V.warnings(c, { today: "2027-06-11" }).join(" ");
  assert.match(w, /Report it to Airbnb .* by 2027-06-13/); assert.match(w, /Web capture/); assert.match(w, /leave, take photos/); assert.match(w, /\$300\.00/); assert.match(w, /Card billing dispute/); assert.match(w, /Information, not legal advice\.$/);
  V.set(c, { platformToldOn: "2027-06-15", listingUrl: "https://example.com/l/1" });
  assert.strictEqual(V.analysis(c).reportedLate, true);
  w = V.warnings(c, { today: "2027-06-16" }).join(" ");
  assert.match(w, /reported to the platform after 2027-06-13/); assert.doesNotMatch(w, /Web capture/);
  V.set(c, { platform: "hotel", platformToldOn: "" });
  assert.strictEqual(V.analysis(c).reportBy, "");
  assert.match(V.warnings(c).join(" "), /front desk/);
  assert.ok(V.removeProblem(c, "P9").error);
});

test("deadlines and drafts", () => {
  const c = {};
  V.set(c, { place: "Beach <House>", host: "Lee", platform: "vrbo", checkIn: "2027-07-01", checkOut: "2027-07-05", total: "900", problem: "notListed", windowHours: "24", demandSentOn: "2027-07-10", responseDays: "10" });
  V.addProblem(c, { on: "2027-07-01", what: "Only one bedroom, listing said three" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "vacation-rental").map(e => [e.id, e.due]).sort(),
    [["vrs-chargeback", "2027-11-02"], ["vrs-report", "2027-07-02"], ["vrs-respond", "2027-07-20"]]);
  assert.match(V.warnings(c, { today: "2027-07-21" }).join(" "), /No answer by 2027-07-20/);
  const cl = V.claimHtml(c, { today: "2027-07-02" });
  assert.match(cl, /Vrbo guest support/); assert.match(cl, /Beach &lt;House&gt;/); assert.match(cl, /Only one bedroom/); assert.match(cl, /ask for \$900\.00/);
  assert.match(V.demandHtml(c, { today: "2027-07-10" }), /July 20, 2027/);
  V.set(c, { refund: "900", platformToldOn: "2027-07-01", answer: "Refunded" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "vacation-rental").length, 0);
});
