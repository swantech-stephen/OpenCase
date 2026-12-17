const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/car-dealer");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and problems", () => {
  const c = {};
  assert.ok(D.set(c, { vin: "BAD" }).error);
  assert.ok(D.set(c, { boughtOn: "Jan 1" }).error);
  assert.ok(D.toggleProblem(c, "nope", true).error);
  D.toggleProblem(c, "title", true);
  D.toggleProblem(c, "odometer", true);
  D.toggleProblem(c, "title", false);
  assert.deepStrictEqual(D.read(c).problems, ["odometer"]);
  assert.ok(D.addEvent(c, { date: "x" }).error);
  const e = D.addEvent(c, { date: "2099-01-05", kind: "call", who: "Sales manager" });
  assert.ok(!e.error);
  assert.ok(D.removeEvent(c, "nope").error);
});

test("dates, warnings, drafts and deadlines", () => {
  const c = {};
  D.set(c, { dealer: "Main St Autos", state: "GA", car: "2015 Sedan", boughtOn: "2099-01-01", financed: true, lender: "Easy Credit", odometerStated: "60000", odometerActual: "110000" });
  D.toggleProblem(c, "title", true); D.toggleProblem(c, "odometer", true); D.toggleProblem(c, "yoyo", true);
  const d = D.dates(c);
  assert.strictEqual(d.titleFollowUp, "2099-01-31");
  assert.strictEqual(d.milesOff, 50000);
  const w = D.warnings(c).join(" ");
  assert.match(w, /Odometer/); assert.match(w, /Holder Rule/);
  assert.match(D.demandHtml(c, { name: "Pat" }), /Main St Autos/);
  assert.match(D.lenderHtml(c, { name: "Pat" }), /Easy Credit/);
  assert.match(D.complaintHtml(c, { name: "Pat" }), /2015 Sedan/);
  assert.ok(!/<script/i.test(D.demandHtml({ carDealer: { dealer: "<script>x</script>" } }, {})));
  const ids = DeadlineRules.list({ ...c }, { now: "2099-01-02" }).map(x => x.id);
  assert.ok(ids.includes("cdl-title")); assert.ok(ids.includes("cdl-odometer"));
});
