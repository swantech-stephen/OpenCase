// Retirement plan benefits claim (#1034)
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/retirement-plan");

test("plan and pay periods validate", () => {
  const c = {};
  assert.match(R.set(c, { kind: "ira" }).error, /kind is one of 401k, pension, other/);
  assert.match(R.set(c, { decision: "maybe" }).error, /decision is one of/);
  assert.match(R.set(c, { claimOn: "May 1" }).error, /claimOn should be/);
  assert.match(R.addPeriod(c, { period: "2026-13-01" }).error, /YYYY-MM/);
  assert.match(R.addPeriod(c, { period: "2026-03" }).error, /withheld from pay or the match/);
  const x = R.addPeriod(c, { period: "2026-03", withheld: "$200", deposited: "0", match: "100", matchPaid: "50" }).item;
  assert.deepEqual([x.id, x.withheld, x.deposited, x.match, x.matchPaid], ["P1", 20000, 0, 10000, 5000]);
  assert.equal(R.updatePeriod(c, "P1", { deposited: "200" }).item.deposited, 20000);
  assert.match(R.updatePeriod(c, "P9", {}).error, /No pay period P9/);
  assert.equal(R.removePeriod(c, "P1").ok, true);
});

test("missing deposits, documents, denial and appeal window", () => {
  const c = {}, today = "2026-12-18";
  R.set(c, { employer: "Acme", plan: "Acme 401(k)", requestedOn: "2026-10-01", claimOn: "2026-10-15", decision: "denied", decidedOn: "2026-11-20" });
  R.addPeriod(c, { period: "2026-03", withheld: "200", deposited: "0", match: "100", matchPaid: "0" });
  R.addPeriod(c, { period: "2026-04", withheld: "200", deposited: "200" });
  const A = R.analysis(c, { today });
  assert.deepEqual([A.missing, A.matchMissing, A.docsDue, A.docsLate, A.appealBy, A.appealNear, A.noTerms], [20000, 10000, "2026-10-31", true, "2027-05-19", false, true]);
  const w = R.warnings(c, { today }).join("\n");
  for (const s of ["$200.00 withheld from pay wasn't deposited (P1)", "$100.00 in match", "were due by October 31, 2026", "which plan terms", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(R.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["rpl-appeal", "2027-05-19"], ["rpl-documents", "2026-10-31"]]);
  R.set(c, { kind: "pension" });
  assert.equal(R.analysis(c, { today }).appealBy, "2027-01-19");
  assert.match(R.warnings(c, { today: "2027-01-05" }).join("\n"), /Appeal by January 19, 2027 \(60 days/);
  assert.match(R.warnings(c, { today: "2027-02-01" }).join("\n"), /may have passed/);
  R.set(c, { appealDays: "90" });
  assert.equal(R.analysis(c, { today }).appealBy, "2027-02-18");
  R.set(c, { appealOn: "2026-12-01", received: true });
  assert.deepEqual(R.deadlineEntries(c, { today }), []);
});

test("drafts", () => {
  const c = {};
  R.set(c, { employer: "Acme <Co>", plan: "Acme 401(k)", administrator: "Plan Admin", claimFor: "missing deferrals", decidedOn: "2026-11-20" });
  R.addPeriod(c, { period: "2026-03", withheld: "200" });
  assert.match(R.docsHtml(c, { name: "Pat" }), /Plan Admin, administrator of Acme 401\(k\) \(Acme &lt;Co&gt;\)[\s\S]*104\(b\)\(4\)[\s\S]*Form 5500[\s\S]*Pat/);
  assert.match(R.claimHtml(c), /missing deferrals[\s\S]*\$200\.00 in all[\s\S]*2026-03: withheld \$200\.00, deposited \$0\.00/);
  assert.match(R.appealHtml(c), /decision of November 20, 2026[\s\S]*free of charge/);
});
