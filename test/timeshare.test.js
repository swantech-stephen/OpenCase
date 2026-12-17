const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/timeshare");
const DeadlineRules = require("../modules/deadline-rules");

test("contract, promises, requests, validation and warnings", () => {
  const c = {};
  assert.ok(T.set(c, { signedOn: "June" }).error);
  assert.ok(T.set(c, { state: "Florida" }).error);
  assert.ok(T.addPromise(c, { said: " " }).error);
  assert.ok(T.addRequest(c, { what: "magic" }).error);
  T.set(c, { resort: "Sunny Shores", signedOn: "2026-12-10", price: "24,000", yearlyFees: "1,450", feesCurrent: false, financed: true, loanBalance: "18000", state: "fl" });
  const r = T.read(c);
  assert.deepStrictEqual([r.price, r.yearlyFees, r.feesCurrent, r.state], [2400000, 145000, false, "FL"]);
  assert.strictEqual(T.analysis(c, { today: "2026-12-17" }).recent, true);
  assert.strictEqual(T.analysis(c, { today: "2027-02-01" }).recent, false);
  assert.strictEqual(T.analysis(c).tenYearFees, 1450000);
  assert.strictEqual(T.addPromise(c, { said: "It rents for $2,000 a week", by: "Dana" }).promise.id, "P1");
  assert.ok(T.attachDocs(c, ["u1"], "P9").error);
  T.attachDocs(c, ["u1", "u1"], "P1");
  assert.deepStrictEqual(T.read(c).promises[0].proof, ["u1"]);
  const w = T.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /may still be open/); assert.match(w, /foreclosure/); assert.match(w, /\$18,000\.00/); assert.match(w, /exit or deed-back program/); assert.match(w, /Information, not legal advice\.$/);
  const q = T.addRequest(c, { what: "deedback", sentOn: "2027-01-05" }).request;
  assert.strictEqual(q.id, "R1");
  assert.ok(T.updateRequest(c, "R9", { answer: "no" }).error);
  assert.doesNotMatch(T.warnings(c).join(" "), /Ask the resort, in writing, whether/);
  assert.ok(T.removePromise(c, "P9").error);
});

test("exit company, drafts and deadlines", () => {
  const c = {};
  T.set(c, { resort: "Sunny <Shores>", contractNo: "C-9", exitCompany: "Exit Now LLC", exitPaid: "5000", exitPaidOn: "2027-01-10", exitByCard: true, state: "FL" });
  T.addPromise(c, { said: "It's an investment that goes up in value" });
  T.attachDocs(c, ["u1"], "P1");
  T.addRequest(c, { what: "hardship", sentOn: "2027-01-02" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "timeshare").map(e => [e.id, e.due]).sort(), [["tms-chargeback", "2027-05-10"], ["tms-follow-R1", "2027-02-01"]]);
  assert.match(T.warnings(c, { today: "2027-02-01" }).join(" "), /FTC/);
  assert.match(T.warnings(c, { today: "2027-06-01" }).join(" "), /may have passed/);
  const comp = T.complaintHtml(c, { label: () => "Ex. 3 brochure" });
  assert.match(comp, /FL Attorney General/); assert.match(comp, /investment/); assert.match(comp, /Ex\. 3 brochure/); assert.match(comp, /Sunny &lt;Shores&gt;/);
  assert.match(T.deedbackHtml(c, {}), /deed-back/);
  assert.match(T.exitDisputeHtml(c, {}), /\$5,000\.00/);
  T.updateRequest(c, "R1", { answer: "Approved" });
  assert.ok(T.read(c).requests[0].answeredOn);
  assert.deepStrictEqual(T.deadlineEntries(c).map(e => e.id), ["tms-chargeback"]);
});
