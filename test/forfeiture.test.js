const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/forfeiture");
const DeadlineRules = require("../modules/deadline-rules");

test("seizure, items, claim window and warnings", () => {
  const c = {};
  assert.ok(F.set(c, { charged: "maybe" }).error);
  assert.ok(F.set(c, { federal: "both" }).error);
  assert.ok(F.set(c, { claimDays: "0" }).error);
  assert.ok(F.addItem(c, { what: "" }).error);
  assert.ok(F.addItem(c, { what: "Car", kind: "boat" }).error);
  assert.ok(F.addItem(c, { what: "Car", owner: "nobody" }).error);
  let w = F.warnings(c).join(" ");
  assert.match(w, /receipt or inventory/); assert.match(w, /federal forfeiture/); assert.match(w, /require a criminal conviction/); assert.match(w, /Information, not legal advice\.$/);
  F.addItem(c, { what: "$4,200 in cash", kind: "cash", value: "4200" });
  F.addItem(c, { what: "2018 Civic", kind: "vehicle", value: "$11,000", owner: "shared" });
  F.addItem(c, { what: "iPhone", kind: "phone", value: "300" });
  F.set(c, { noticeOn: "2027-02-01", federal: "no", charged: "pending" });
  assert.strictEqual(F.read(c).noticeHow, "mail");
  let A = F.analysis(c);
  assert.deepStrictEqual([A.held, A.value, A.claimBy], [3, 1550000, "2027-03-03"]);
  w = F.warnings(c, { today: "2027-02-02" }).join(" ");
  assert.match(w, /by 2027-03-03 \(a 30-day estimate/); assert.match(w, /defense lawyer/); assert.match(w, /innocent-owner/); assert.match(w, /proof of where it came from/); assert.match(w, /hardship/); assert.match(w, /phone or computer/); assert.match(w, /\$15,500\.00/);
  assert.doesNotMatch(w, /federal forfeiture/); assert.doesNotMatch(w, /has passed/);
  assert.match(F.warnings(c, { today: "2027-03-04" }).join(" "), /has passed/);
  F.set(c, { claimDays: "35" });
  assert.strictEqual(F.analysis(c).claimBy, "2027-03-08");
  F.updateItem(c, "P3", { returnedOn: "2027-02-10" });
  A = F.analysis(c);
  assert.deepStrictEqual([A.held, A.value], [2, 1520000]);
  assert.ok(F.updateItem(c, "P9", {}).error);
  assert.ok(F.removeItem(c, "P3").removed);
});

test("deadlines and drafts", () => {
  const c = {};
  F.set(c, { agency: "Metro <PD>", caseNo: "S-17", seizedOn: "2027-04-02", place: "Main St", noticeOn: "2027-04-10", claimDays: "20", charged: "dismissed", source: "Paycheck savings", innocent: "My brother borrowed it", hardship: "Need it for work", hearingOn: "2027-06-01" });
  F.addItem(c, { what: "Cash", kind: "cash", value: "900" });
  F.addItem(c, { what: "Truck", kind: "vehicle", owner: "shared" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "forfeiture").map(e => [e.id, e.due]).sort(), [["frf-claim", "2027-04-30"], ["frf-hearing", "2027-06-01"]]);
  const cl = F.claimHtml(c, { name: "Pat Doe", today: "2027-04-12" });
  assert.match(cl, /Metro &lt;PD&gt;/); assert.match(cl, /S-17/); assert.match(cl, /CLAIM OF OWNERSHIP/); assert.match(cl, /together with another person/); assert.match(cl, /Paycheck savings/); assert.match(cl, /brother borrowed/); assert.match(cl, /penalty of perjury/);
  assert.match(F.returnHtml(c, { today: "2027-04-12" }), /charges were dismissed.*April 26, 2027/s);
  assert.doesNotMatch(F.returnHtml(c, {}), /penalty of perjury/);
  assert.match(F.hardshipHtml(c, {}), /Need it for work/);
  F.set(c, { claimFiledOn: "2027-04-20", hearingOn: "" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "forfeiture").length, 0);
});
