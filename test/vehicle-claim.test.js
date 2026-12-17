const test = require("node:test");
const assert = require("node:assert");
const V = require("../modules/vehicle-claim");
const DeadlineRules = require("../modules/deadline-rules");

const car = () => {
  const c = { caseInfo: { jurisdiction: "FL" } };
  V.set(c, { year: "2026", make: "Ridgeway", model: "Trail", vin: "1HGBH41JXMN109186", condition: "new", boughtOn: "2026-03-01", purchaseMiles: "12", dealer: "Coast Motors", manufacturer: "Ridgeway Motor Co." });
  return c;
};

test("validation", () => {
  const c = {};
  assert.match(V.set(c, { vin: "ABC" }).error, /17/);
  assert.match(V.set(c, { state: "ZZ" }).error, /State/);
  assert.match(V.addVisit(c, { inOn: "2026-04-01" }).error, /problem/);
  assert.match(V.addVisit(c, { inOn: "2026-04-05", outOn: "2026-04-01", problem: "x" }).error, /before/);
  assert.equal(V.stateOf(c), "US");
});

test("attempts per problem, days out and the Florida numbers", () => {
  const c = car();
  V.addVisit(c, { inOn: "2026-04-01", outOn: "2026-04-03", miles: 900, problem: "Transmission slips", ro: "1001" });
  V.addVisit(c, { inOn: "2026-05-10", outOn: "2026-05-15", miles: 2100, problem: "transmission slips!", ro: "1044" });
  V.addVisit(c, { inOn: "2026-06-20", outOn: "2026-06-24", miles: 3300, problem: "Transmission slips", ro: "1090" });
  V.addVisit(c, { inOn: "2026-07-01", outOn: "2026-07-02", miles: 3500, problem: "Radio" });
  const t = V.totals(c);
  assert.equal(t.problems[0].attempts, 3);
  assert.equal(t.days, 3 + 6 + 5 + 2);
  const k = V.check(c);
  assert.equal(k.state, "FL");
  assert.ok(k.met.some(m => /repaired 3 times/.test(m)));
  assert.ok(k.met.some(m => /out of service 16 days/.test(m)));
  assert.equal(k.period.endsOn, "2028-03-01");
  const w = V.warnings(c, { today: "2026-08-01" });
  assert.ok(w.some(x => /no repair order number/.test(x)));
  assert.ok(w.some(x => /draft the notice/.test(x)));
});

test("the period: visits after it don't count, used vehicles, the deadline entry", () => {
  const c = car();
  V.set(c, { state: "CA" });
  V.addVisit(c, { inOn: "2027-12-01", outOn: "2027-12-02", miles: 30000, problem: "Brakes", safety: true });
  assert.equal(V.totals(c).problems[0].inPeriod, 0, "past 18,000 miles");
  assert.equal(V.check(c).met.length, 0);
  V.set(c, { state: "GA", condition: "used" });
  assert.ok(V.warnings(c, { today: "2026-05-01" }).some(x => /covers new vehicles/.test(x)));
  const e = V.deadlineEntries(c, { today: "2026-05-01" });
  assert.equal(e[0].due, "2028-03-01");
  const listed = DeadlineRules.list(c, { now: new Date("2026-05-01T12:00:00Z") });
  assert.ok(JSON.stringify(listed).includes("vehicle-period"));
});

test("the notice to the manufacturer", () => {
  const c = car();
  V.addVisit(c, { inOn: "2026-04-01", outOn: "2026-04-03", miles: 900, problem: "Stalls <at idle>", ro: "1001", safety: true });
  const html = V.noticeHtml(c, { me: "Alex Roe", today: "2026-08-01" });
  assert.match(html, /2026 Ridgeway Trail, VIN 1HGBH41JXMN109186/);
  assert.match(html, /Fla\. Stat\. § 681\.101/);
  assert.match(html, /Stalls &lt;at idle&gt; \(safety\)/);
  assert.match(html, /final repair attempt/);
  assert.match(html, /Alex Roe/);
});
