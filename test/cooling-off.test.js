const test = require("node:test");
const assert = require("node:assert");
const C = require("../modules/cooling-off");
const DeadlineRules = require("../modules/deadline-rules");

test("a sale at home: three business days skip Sundays and federal holidays", () => {
  const c = {};
  assert.ok(C.set(c, { kind: "door", seller: "Pure Water Co", item: "water filter", price: "1,895", signedOn: "2026-12-23", gotForm: true }).record);
  assert.strictEqual(C.read(c).price, 189500);
  // Thu 24 (1), Fri 25 Christmas skipped, Sat 26 (2), Sun 27 skipped, Mon 28 (3)
  assert.strictEqual(C.dates(c, { today: "2026-12-23" }).cancelBy, "2026-12-28");
  assert.strictEqual(C.isBusinessDay("2026-12-26"), true);
  assert.strictEqual(C.isBusinessDay("2026-12-27"), false);
  assert.ok(C.warnings(c, { today: "2026-12-23" })[0].includes("Monday, December 28, 2026"));
  const d = DeadlineRules.list(c, { now: "2026-12-23" }).find(x => x.id === "cof-cancel");
  assert.ok(d && d.due === "2026-12-28");
  // the form came later, so the clock starts then
  C.set(c, { noticeOn: "2026-12-29" });
  assert.strictEqual(C.dates(c, { today: "2026-12-29" }).cancelBy, "2027-01-02");
  // past the deadline with no notice sent
  assert.ok(C.dates(c, { today: "2027-01-05" }).expired);
  assert.ok(C.warnings(c, { today: "2027-01-05" }).some(w => w.includes("period ended")));
});

test("no cancellation form: the period hasn't started; cancelling starts the refund clock", () => {
  const c = {};
  C.set(c, { kind: "door", signedOn: "2026-03-02", gotForm: false });
  const D = C.dates(c, { today: "2026-06-01" });
  assert.ok(D.extended);
  assert.strictEqual(D.expired, false);
  assert.ok(C.warnings(c, { today: "2026-06-01" }).some(w => w.includes("haven't started")));
  C.set(c, { cancelSentOn: "2026-06-01", method: "mail" });
  // 10 business days from Mon June 1: June 12 (Saturday June 6 counts; Sunday June 7 skipped)
  assert.strictEqual(C.dates(c, { today: "2026-06-01" }).refundBy, "2026-06-12");
  assert.ok(C.dates(c, { today: "2026-06-20" }).refundLate);
  assert.ok(C.refundHtml(c, { name: "Pat Doe" }).includes("Pat Doe"));
});

test("a home loan: TILA rescission, refund in 20 days, three years without the notice", () => {
  const c = {};
  C.set(c, { kind: "loan", seller: "Acme Lending", signedOn: "2026-05-01", noticeOn: "2026-05-04", gotForm: true });
  assert.strictEqual(C.rule(c).refundDays, 20);
  // from Mon May 4: Tue 5, Wed 6, Thu 7
  assert.strictEqual(C.dates(c, { today: "2026-05-04" }).cancelBy, "2026-05-07");
  C.set(c, { cancelSentOn: "2026-05-06" });
  assert.strictEqual(C.dates(c).refundBy, "2026-05-26");
  assert.ok(C.noticeHtml(c).includes("Notice of rescission"));
  assert.ok(C.noticeHtml(c).includes("1026.23"));
  C.set(c, { gotForm: false, cancelSentOn: "" });
  assert.strictEqual(C.dates(c).cancelBy, "2029-04-30");
  assert.ok(C.warnings(c).some(w => w.includes("three years")));
});

test("timeshares by state, entered periods, cars and bad input", () => {
  const c = {};
  C.set(c, { kind: "timeshare", state: "fl", signedOn: "2026-02-01" });
  assert.strictEqual(C.rule(c).days, 10);
  assert.strictEqual(C.dates(c).cancelBy, "2026-02-11");
  C.set(c, { state: "TX" });
  assert.strictEqual(C.rule(c), null);
  assert.ok(C.warnings(c).some(w => w.includes("set by state law")));
  C.set(c, { days: "5", dayType: "calendar" });
  assert.strictEqual(C.dates(c).cancelBy, "2026-02-06");
  C.set(c, { kind: "car" });
  assert.strictEqual(C.dates(c).cancelBy, "");
  assert.ok(C.warnings(c)[0].includes("no cooling-off period"));
  assert.ok(C.set(c, { signedOn: "2/1/26" }).error);
  assert.ok(C.set(c, { kind: "boat" }).error);
  assert.ok(C.set(c, { days: "0" }).error);
  assert.ok(C.set(c, { state: "Florida" }).error);
  assert.ok(C.warnings({}).pop().includes("not legal advice"));
  assert.deepStrictEqual(C.deadlineEntries({}), []);
});
