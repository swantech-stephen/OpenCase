// Job discrimination charge (#780): the 180/300/45-day windows, the 90 days to sue, warnings and drafts
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../modules/agency-charge");
const DeadlineRules = require("../modules/deadline-rules");

test("set validates bases and dates; addAct needs a date and a description", () => {
  const c = {};
  assert.match(A.set(c, { bases: ["height"] }).error, /Unknown basis/);
  assert.match(A.set(c, { filedOn: "soon" }).error, /date/);
  A.set(c, { employer: "Acme", bases: ["sex", "retaliation"] });
  assert.deepEqual(c.agencyCharge.bases, ["sex", "retaliation"]);
  assert.match(A.addAct(c, { on: "x", what: "fired" }).error, /When/);
  assert.match(A.addAct(c, { on: "2026-05-01" }).error, /what happened/);
  assert.equal(A.addAct(c, { on: "2026-06-01", what: "Fired" }).act.id, "A1");
  assert.equal(A.addAct(c, { on: "2026-05-01", what: "Written up" }).act.id, "A2");
  assert.equal(c.agencyCharge.acts[0].id, "A2", "sorted by date");
  assert.ok(A.removeAct(c, "A2"));
});

test("the charge window is 180 days, 300 with a state agency, 45 for a federal employee", () => {
  const c = {};
  A.addAct(c, { on: "2026-06-01", what: "Fired" });
  const today = "2026-07-01";
  assert.equal(A.deadlines(c, { today }).chargeDue, "2026-11-28");
  A.set(c, { stateAgency: true });
  assert.equal(A.deadlines(c, { today }).chargeDue, "2027-03-28");
  A.set(c, { federalEmployee: true });
  assert.equal(A.deadlines(c, { today }).chargeDue, "2026-07-16");
  const later = "2026-08-01";
  assert.equal(A.deadlines(c, { today: later }).chargeDue, "");
  assert.equal(A.acts(c, { today: later })[0].inTime, false);
  assert.match(A.warnings(c, { today: later }).join(" "), /past the 45-day window/);
});

test("filing ends the charge deadline; the notice starts 90 days to sue; age claims can sue after 60 days", () => {
  const c = {};
  A.set(c, { bases: ["age"], filedOn: "2026-01-10" });
  A.addAct(c, { on: "2025-12-01", what: "Passed over for a younger hire" });
  const today = "2026-08-01";
  assert.equal(A.deadlines(c, { today }).chargeDue, "");
  const w = A.warnings(c, { today }).join(" ");
  assert.match(w, /60 days after filing/);
  assert.match(w, /180 days since the charge/);
  A.set(c, { rightToSueOn: "2026-07-20" });
  assert.equal(A.deadlines(c, { today }).suitDue, "2026-10-18");
  assert.match(A.warnings(c, { today }).join(" "), /File suit by October 18, 2026/);
  const entries = DeadlineRules.list(c, { now: new Date("2026-08-01T12:00:00Z") }).filter(e => e.kind === "right-to-sue");
  assert.equal(entries.length, 1);
  A.set(c, { suedOn: "2026-09-01" });
  assert.equal(A.deadlines(c, { today }).suitDue, "");
});

test("an Equal Pay Act claim alone needs no charge", () => {
  const c = {};
  A.set(c, { bases: ["equalPay"] });
  A.addAct(c, { on: "2026-01-01", what: "Paid less than a man in the same job" });
  assert.equal(A.deadlines(c, { today: "2026-02-01" }).chargeDue, "");
  assert.match(A.warnings(c, { today: "2026-02-01" }).join(" "), /straight to court/);
  assert.ok(A.checklist(c)[2].done);
});

test("the statement and timeline name the employer, each act and the laws, and escape text", () => {
  const c = {};
  A.set(c, { employer: "Acme <Co>", jobTitle: "Clerk", bases: ["race", "disability", "retaliation"] });
  A.addAct(c, { on: "2026-03-02", what: "Denied a ramp", who: "J. Boss" });
  const st = A.statementHtml(c);
  assert.match(st, /I am employed by Acme &lt;Co&gt; as Clerk/);
  assert.match(st, /On March 2, 2026, Denied a ramp \(J\. Boss\)/);
  assert.match(st, /because of my race, disability, and in retaliation/);
  assert.match(st, /Title VII and the Americans with Disabilities Act/);
  assert.match(A.timelineHtml(c), /<td[^>]*>J\. Boss<\/td>/);
});
