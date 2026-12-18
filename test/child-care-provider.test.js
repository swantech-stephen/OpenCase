// Child care provider dispute (#1035)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/child-care-provider");

test("charges and incidents validate", () => {
  const c = {};
  assert.match(C.set(c, { withdrewOn: "Monday" }).error, /withdrewOn should be/);
  assert.match(C.addCharge(c, { weekOf: "2026-11-02" }).error, /amount billed/);
  assert.equal(C.addCharge(c, { weekOf: "2026-11-02", amount: "$250", paid: true }).item.id, "W1");
  assert.match(C.addIncident(c, { date: "2026-10-01" }).error, /what happened/);
  assert.equal(C.addIncident(c, { date: "2026-10-01", what: "Fell", injured: true }).item.id, "I1");
  assert.equal(C.updateItem(c, "I1", { report: true }).item.report, true);
  assert.match(C.updateItem(c, "X9", {}).error, /No charge or incident/);
  assert.equal(C.remove(c, "W1").ok, true);
});

test("charges after notice, deposit, short notice, no report, demand", () => {
  const c = {}, today = "2026-12-18";
  C.set(c, { name: "Little Steps", rate: "250", noticeDays: "14", deposit: "300", depositBack: "0", withdrewOn: "2026-11-01", lastDay: "2026-11-14", demandOn: "2026-11-20" });
  C.addCharge(c, { weekOf: "2026-11-09", amount: "250", paid: true });
  C.addCharge(c, { weekOf: "2026-11-16", amount: "250", paid: true });
  C.addCharge(c, { weekOf: "2026-11-23", amount: "250" });
  C.addIncident(c, { date: "2026-10-01", what: "Bitten", injured: true });
  const A = C.analysis(c, { today });
  assert.deepEqual([A.noticeEnds, A.after, A.overcharge, A.billedAfter, A.kept, A.noReport, A.answerBy, A.answerLate], ["2026-11-15", ["W2", "W3"], 25000, 50000, 30000, ["I1"], "2026-12-04", true]);
  const w = C.warnings(c, { today }).join("\n");
  for (const s of ["W2, W3: billed for weeks after your notice period ended (November 15, 2026), $500.00, $250.00 of it paid", "$300.00 of the $300.00 deposit", "I1: a child was hurt", "No answer to your demand", "license", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(C.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["ccp-demand", "2026-12-04"]]);
  const d = {};
  C.set(d, { noticeDays: "14", droppedOn: "2026-11-10", droppedNotice: "3" });
  C.addCharge(d, { weekOf: "2026-11-16", amount: "200" });
  assert.match(C.warnings(d, { today }).join("\n"), /gave 3 days' notice[\s\S]*contract requires 14|W1: billed for weeks after the provider dropped/);
  assert.equal(C.analysis(d, { today }).shortNotice, true);
});

test("drafts", () => {
  const c = {};
  C.set(c, { name: "Little <Steps>", license: "L-1", agency: "State DCF", noticeDays: "14", deposit: "300", withdrewOn: "2026-11-01", lastDay: "2026-11-14" });
  C.addCharge(c, { weekOf: "2026-11-16", amount: "250", paid: true });
  C.addIncident(c, { date: "2026-10-01", what: "Fell", injured: true });
  assert.match(C.demandHtml(c, { name: "Pat", today: "2026-12-18" }), /Little &lt;Steps&gt; \(license L-1\)[\s\S]*Deposit not returned: \$300\.00[\s\S]*\$250\.00[\s\S]*Please pay \$550\.00[\s\S]*Pat/);
  assert.match(C.recordsHtml(c), /including October 1, 2026/);
  assert.match(C.complaintHtml(c), /State DCF[\s\S]*Fell \(my child was hurt; no written report/);
});
