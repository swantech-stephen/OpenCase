const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/register-judgment");
const DR = require("../modules/deadline-rules");

const base = () => ({ caseInfo: { court: "Superior Court of Example County", caseNumber: "26-CV-1" }, judgment: { amount: 1250000, enteredOn: "2099-02-01", against: "Pat Debtor" } });

test("reads the case's judgment without writing; checklist follows the route", () => {
  const c = base();
  const v = R.state(c);
  assert.deepEqual([v.route, v.fromCourt, v.fromCase, v.enteredOn, v.amount, v.debtorName], ["state", "Superior Court of Example County", "26-CV-1", "2099-02-01", "12500.00", "Pat Debtor"]);
  assert.equal(c.registerJudgment, undefined);
  assert.deepEqual(R.checklist(c).map(x => x.id), ["copy", "final", "affidavit", "fee", "notice", "wait", "lien"]);
  R.set(c, { route: "federal" });
  assert.deepEqual(R.checklist(c).map(x => x.id), ["copy", "final", "fee", "lien"]);
  assert.match(R.toggle(c, "nope", true).error, /No checklist/);
  R.toggle(c, "copy", true);
  assert.equal(R.checklist(c)[0].done, true);
  R.set(c, { route: "bogus", waitDays: "abc" });
  assert.equal(R.state(c).route, "federal");
  assert.equal(R.state(c).waitDays, "");
});

test("dates: federal appeal time; Georgia 30-day wait; other states need the wait", () => {
  const c = base();
  R.set(c, { route: "federal" });
  let d = R.dates(c);
  assert.equal(d.appealEnds, "2099-03-03");
  assert.equal(d.canRegisterOn, "2099-03-03");
  assert.ok(R.warnings(c, { today: "2099-02-10" }).some(w => /Too early/.test(w)));
  R.set(c, { orderedOn: "2099-02-05" });
  assert.equal(R.dates(c).canRegisterOn, "2099-02-05");
  assert.ok(!R.warnings(c, { today: "2099-02-10" }).some(w => /Too early/.test(w)));
  assert.equal(DR.list(c, { now: "2099-02-01" }).filter(x => x.id === "rj-register").length, 1);

  const g = base();
  R.set(g, { route: "state", intoLaw: "GA", filedOn: "2099-04-01" });
  assert.equal(R.waitDays(R.state(g)), 30);
  assert.equal(R.dates(g).enforceFrom, "2099-05-01");
  assert.match(R.rule(R.state(g)), /9-12-130/);
  const w = R.warnings(g, { today: "2099-04-10" });
  assert.ok(w.some(x => /before 2099-05-01/.test(x)));
  assert.ok(w.some(x => /debtor's name and last known/.test(x)));
  assert.ok(w.some(x => /notice of the filing/.test(x)));
  assert.equal(DR.list(g, { now: "2099-04-01" }).filter(x => x.id === "rj-enforce")[0].due, "2099-05-01");

  const o = base();
  R.set(o, { route: "state", intoLaw: "" });
  assert.equal(R.waitDays(R.state(o)), null);
  assert.ok(R.warnings(o).some(x => /waiting period/.test(x)));
  R.set(o, { waitDays: 20, filedOn: "2099-04-01" });
  assert.equal(R.dates(o).enforceFrom, "2099-04-21");
});

test("drafts carry the facts and escape them", () => {
  const c = base();
  R.set(c, { route: "state", intoLaw: "GA", into: "Superior Court of Fulton County", debtorAddress: "1 Main St <b>", creditorName: "Sam Creditor", creditorAddress: "2 Oak Ave", filedOn: "2099-04-01" });
  const a = R.affidavitHtml(c, { name: "Sam Creditor" });
  assert.match(a, /Pat Debtor, 1 Main St &lt;b&gt;/);
  assert.match(a, /\$12500\.00/);
  assert.match(R.noticeHtml(c), /until 30 days after the filing date/);
  R.set(c, { route: "federal" });
  assert.match(R.federalRequestHtml(c), /28 U\.S\.C\. § 1963/);
  assert.match(R.federalRequestHtml(c), /time to appeal ended on or about 2099-03-03/);
});
