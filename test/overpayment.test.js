const test = require("node:test");
const assert = require("node:assert");
const O = require("../modules/overpayment");
const DeadlineRules = require("../modules/deadline-rules");

test("validation", () => {
  const c = {};
  assert.match(O.set(c, { program: "IRS" }).error, /Program/);
  assert.match(O.set(c, { collection: "garnish" }).error, /Collection/);
  assert.match(O.set(c, { reportedChange: "maybe" }).error, /yes, no or na/);
  assert.match(O.set(c, { noticeOn: "March 1" }).error, /noticeOn/);
  assert.match(O.set(c, { amount: "a lot" }).error, /amount/);
  assert.match(O.set(c, { appealDays: "1.5" }).error, /Appeal days/);
  assert.match(O.addBudget(c, { kind: "gift" }).error, /income or expense/);
  assert.match(O.addBudget(c, { kind: "income", label: "" }).error, /Name/);
  assert.match(O.addBudget(c, { kind: "income", label: "SSDI", amount: "0" }).error, /above 0/);
});

test("dates by program and the notice's own days", () => {
  const c = {};
  O.set(c, { program: "SSA", noticeOn: "2026-03-01" });
  assert.deepEqual(O.dates(c), { received: "2026-03-06", stopBy: "2026-04-05", appealBy: "2026-05-05" });
  O.set(c, { program: "SSI" });
  assert.equal(O.dates(c).stopBy, "2026-03-16");
  O.set(c, { program: "SNAP" });
  assert.deepEqual(O.dates(c), { received: "2026-03-01", stopBy: "", appealBy: "2026-05-30" });
  O.set(c, { program: "UI" });
  assert.equal(O.dates(c).appealBy, "");
  assert.match(O.warnings(c, { today: "2026-03-05" }).join(), /how many days the notice gives/);
  O.set(c, { appealDays: "15" });
  assert.equal(O.dates(c).appealBy, "2026-03-16");
  O.set(c, { appealDays: "" });
  assert.equal(O.read(c).appealDays, 0);
});

test("budget and warnings", () => {
  const c = {};
  O.set(c, { program: "SSA", noticeOn: "2026-03-01", amount: "4200", collection: "withholding", withheldMonthly: "300", reportedChange: "yes" });
  O.addBudget(c, { kind: "income", label: "SSDI", amount: "1400" });
  O.addBudget(c, { kind: "expense", label: "Rent", amount: "1,100" });
  const food = O.addBudget(c, { kind: "expense", label: "Food", amount: "400" }).line;
  assert.deepEqual(O.budget(c), { income: 140000, expenses: 150000, left: -10000, monthsToRepay: 14 });
  const w = O.warnings(c, { today: "2026-03-10" }).join(" | ");
  assert.match(w, /Ask by April 5, 2026/);
  assert.match(w, /appeal by May 5, 2026 using SSA-561/);
  assert.match(w, /SSA-632[\s\S]*any time/);
  assert.match(w, /Add when and how you reported/);
  assert.match(w, /\$100\.00 more going out/);
  assert.match(w, /ask for a lower rate \(SSA-634/);
  assert.match(w, /about 14 months/);
  assert.match(O.warnings(c, { today: "2026-06-01" }).join(), /appeal date May 5, 2026 has passed[\s\S]*any time/);
  assert.ok(O.removeBudget(c, food.id));
  assert.equal(O.budget(c).left, 30000);
  O.set(c, { reportedChange: "no" });
  assert.match(O.warnings(c).join(), /wasn't reported/);
});

test("drafts, deadlines and case kind", () => {
  const c = {};
  O.set(c, { program: "SSA", noticeOn: "2099-01-02", amount: "4200", reason: "work <income>", reportedChange: "yes", reportedOn: "2098-06-01", reportedHow: "phone" });
  O.addBudget(c, { kind: "expense", label: "Rent", amount: "900" });
  assert.match(O.appealHtml(c, { name: "Pat" }), /reconsideration, using SSA-561[\s\S]*work &lt;income&gt;[\s\S]*reported the change on June 1, 2098 by phone/);
  assert.match(O.waiverOutlineHtml(c), /SSA-632[\s\S]*Rent: \$900\.00[\s\S]*Information, not legal advice/);
  assert.match(O.lowerRateHtml(c), /using SSA-634[\s\S]*\$900\.00 short/);
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "overpayment");
  assert.deepEqual(e.map(x => x.id).sort(), ["op-appeal", "op-stop"]);
  O.set(c, { waiverFiledOn: "2099-01-20" });
  assert.deepEqual(DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "overpayment").map(x => x.id), ["op-appeal"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "Social Security says I was overpaid and wants me to pay it back" } }).id, "overpay");
});
