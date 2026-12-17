const test = require("node:test");
const assert = require("node:assert");
const I = require("../modules/identity-theft");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and accounts", () => {
  const c = {};
  assert.match(I.set(c, { ftcReportOn: "x" }).error, /ftcReportOn/);
  assert.match(I.setBureau(c, "acme", {}).error, /Bureau/);
  assert.match(I.addAccount(c, {}).error, /company/);
  assert.match(I.addAccount(c, { company: "x", amount: "abc" }).error, /number/);
  const a = I.addAccount(c, { company: "Big Bank", amount: "1,250.50", disputedOn: "2026-01-02" }).account;
  assert.equal(a.status, "disputed");
  assert.equal(a.amount, 125050);
  I.addAccount(c, { company: "Phone Co", kind: "utility", amount: 300, status: "removed" });
  assert.deepEqual(I.totals(c), { accounts: 2, open: 1, amount: 155050, openAmount: 125050 });
  assert.equal(I.remove(c, "F2"), true);
});

test("business days and steps", () => {
  assert.equal(I.addBusinessDays("2026-01-02", 4), "2026-01-08"); // Friday + 4 business days
  const c = {};
  I.set(c, { ftcReportOn: "2026-01-03" });
  I.setBureau(c, "equifax", { alertOn: "2026-01-04" });
  const s = I.steps(c);
  assert.deepEqual(s.filter(x => x.done).map(x => x.key), ["alert", "ftc"]);
});

test("warnings", () => {
  const c = {};
  I.addAccount(c, { company: "Store Card" });
  I.addAccount(c, { company: "Big Bank", disputedOn: "2026-01-01" });
  I.addAccount(c, { company: "IRS", kind: "benefits", status: "disputed" });
  I.setBureau(c, "experian", { blockSentOn: "2026-01-02" });
  const w = I.warnings(c, { today: "2026-02-15" }).join(" | ");
  assert.match(w, /FTC identity theft report first/);
  assert.match(w, /fraud alert/);
  assert.match(w, /Store Card: not disputed yet/);
  assert.match(w, /Big Bank: no answer 30 days/);
  assert.match(w, /Experian: the block should be in place/);
  assert.match(w, /Form 14039/);
});

test("letters", () => {
  const c = {};
  I.set(c, { name: "Jane <Roe>", address: "5 Elm St", ftcReportOn: "2026-01-03", ftcReportNumber: "123", policeReportOn: "2026-01-04", policeAgency: "Metro PD" });
  I.addAccount(c, { company: "Big Bank", account: "4111222233334444", amount: 900 });
  const b = I.blockHtml(c, "transunion", { today: "2026-01-05" });
  assert.match(b, /Jane &lt;Roe&gt;/);
  assert.match(b, /Chester, PA 19016/);
  assert.match(b, /Big Bank, account ending 4444, \$900\.00/);
  assert.match(b, /FTC identity theft report no\. 123 dated January 3, 2026 and police report with Metro PD dated January 4, 2026/);
  assert.match(I.companyDisputeHtml(c, "F1"), /§ 1681s-2\(a\)\(6\)/);
  assert.match(I.recordsRequestHtml(c, "F1"), /within 30 days[\s\S]*Metro PD/);
  assert.equal(I.companyDisputeHtml(c, "F9"), "");
});

test("deadlines and case kind", () => {
  const c = {};
  I.setBureau(c, "equifax", { blockSentOn: "2099-01-02" });
  I.addAccount(c, { company: "Big Bank", disputedOn: "2099-01-01", recordsRequestedOn: "2099-01-03" });
  const e = DeadlineRules.list(c, { now: new Date("2099-01-01T12:00:00Z") }).filter(x => x.kind === "identity-theft");
  assert.deepEqual(e.map(x => x.due).sort(), ["2099-01-08", "2099-01-31", "2099-02-02"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "Someone stole my identity and opened credit cards in my name" } }).id, "identity");
});
