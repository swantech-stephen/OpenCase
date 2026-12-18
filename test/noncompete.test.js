const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/noncompete");
const DeadlineRules = require("../modules/deadline-rules");

test("agreement, state bans, period and warnings", () => {
  const c = {};
  assert.ok(N.set(c, { kind: "everything" }).error);
  assert.ok(N.set(c, { consideration: "cash" }).error);
  assert.ok(N.set(c, { months: "a year" }).error);
  assert.ok(N.addClause(c, { text: "" }).error);
  let w = N.warnings(c).join(" ");
  assert.match(w, /word for word/); assert.match(w, /federal rule/); assert.match(w, /reasonable/); assert.match(w, /Confidentiality duties/); assert.match(w, /Information, not legal advice\.$/);
  N.set(c, { state: "california", endedOn: "2027-01-31", months: "12", consideration: "nothing", kind: "both" });
  const A = N.analysis(c, { today: "2027-03-01" });
  assert.deepStrictEqual([A.until, A.active, A.banState], ["2028-01-31", true, "California"]);
  w = N.warnings(c, { today: "2027-03-01" }).join(" ");
  assert.match(w, /California law bars most employee noncompetes/); assert.match(w, /something new of value/); assert.match(w, /Nonsolicitation terms/); assert.match(w, /runs until about 2028-01-31/); assert.match(w, /lawyer review/);
  assert.match(N.warnings(c, { today: "2028-02-01" }).join(" "), /appears to have ended/);
  N.set(c, { kind: "nda", state: "MN" });
  w = N.warnings(c).join(" ");
  assert.doesNotMatch(w, /bars most/); assert.doesNotMatch(w, /reasonable and protect/);
  N.addClause(c, { section: "7(b)", text: "Employee shall not compete." });
  assert.strictEqual(N.addClause(c, { text: "No solicitation." }).item.id, "Q2");
  assert.ok(N.removeClause(c, "Q9").error);
});

test("deadlines and drafts", () => {
  const c = {};
  N.set(c, { employer: "Acme <Co>", state: "Texas", kind: "noncompete", endedOn: "2027-03-31", months: "6", area: "Harris County", scope: "Selling HVAC", salary: "85000", newEmployer: "CoolCo", newRole: "sales manager", letterOn: "2027-04-10", replyBy: "2027-04-20" });
  N.addClause(c, { section: "7", text: "For six months Employee shall not work for a competitor." });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "noncompete").map(e => [e.id, e.due]).sort(), [["ncp-ends", "2027-09-30"], ["ncp-reply", "2027-04-20"]]);
  assert.match(N.warnings(c, { today: "2027-04-21" }).join(" "), /\(2027-04-20\) has passed/);
  const r = N.replyHtml(c, { today: "2027-04-12" });
  assert.match(r, /Acme &lt;Co&gt;/); assert.match(r, /April 10, 2027/); assert.match(r, /sales manager/); assert.match(r, /CoolCo/); assert.match(r, /reserve all of my rights/); assert.match(r, /complete copy/);
  assert.match(N.copyHtml(c, {}), /March 31, 2027/);
  const q = N.questionsHtml(c, { today: "2027-04-12" });
  assert.match(q, /\$85,000 a year/); assert.match(q, /6 months \(until September 30, 2027\)/); assert.match(q, /“For six months/); assert.match(q, /Which state's law applies/);
  N.set(c, { repliedOn: "2027-04-15", months: "" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "noncompete").length, 0);
});
