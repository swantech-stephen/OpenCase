const test = require("node:test");
const assert = require("node:assert");
const CaseActivity = require("../modules/case-activity");

const docket = entries => ({ caseInfo: { jurisdiction: "GA" }, docketWatch: { entries } });

test("addMonths keeps the day or uses the month's last day", () => {
  assert.strictEqual(CaseActivity.addMonths("2026-08-31", 6), "2027-02-28");
  assert.strictEqual(CaseActivity.addMonths("2021-03-15", 60), "2026-03-15");
});

test("Georgia: five years from the last written order, warned within a year", () => {
  const c = docket([
    { date: "2021-06-01", text: "COMPLAINT filed" },
    { date: "2022-02-10", text: "ORDER granting extension" },
    { date: "2025-11-01", text: "Notice of deposition" }
  ]);
  const st = CaseActivity.status(c, { law: "GA", today: "2026-12-01" });
  assert.strictEqual(st.filedOn, "2021-06-01");
  assert.strictEqual(st.lastOrder.date, "2022-02-10");
  assert.strictEqual(st.dormantOn, "2027-02-10");
  assert.match(st.warnings.join(" "), /71 days to February 10, 2027.*9-2-60\(b\)/);
  assert.match(st.warnings.join(" "), /Nothing on the record for 395 days/);
  const e = CaseActivity.deadlineEntries(c, { law: "GA", today: "2026-12-01" });
  assert.deepStrictEqual(e.map(x => [x.id, x.due]), [["dormant-case", "2027-02-10"]]);
  // A ruling recorded in the case counts as a written order
  c.rulings = [{ id: "R1", title: "Scheduling order", kind: "order", enteredOn: "2026-11-20" }];
  const st2 = CaseActivity.status(c, { law: "GA", today: "2026-12-01" });
  assert.strictEqual(st2.dormantOn, "2031-11-20");
  assert.strictEqual(st2.warnings.length, 0);
  assert.strictEqual(CaseActivity.deadlineEntries(c, { law: "GA", today: "2026-12-01" }).length, 0);
});

test("federal: no five-year rule, only the quiet warning", () => {
  const c = docket([{ date: "2026-01-05", text: "Complaint filed" }]);
  const st = CaseActivity.status(c, { law: "US", today: "2026-07-01" });
  assert.strictEqual(st.dormantOn, "");
  assert.match(st.warnings[0], /41\(b\)/);
});

test("renewal: six months, or the limitations period if later; not after prejudice", () => {
  const c = docket([{ date: "2024-01-05", text: "Complaint filed" }]);
  CaseActivity.set(c, { dismissedOn: "2026-03-31" });
  let st = CaseActivity.status(c, { law: "GA", today: "2026-04-10" });
  assert.strictEqual(st.renewalBy, "2026-09-30");
  assert.strictEqual(st.dormantOn, "");
  CaseActivity.set(c, { limitationsEnd: "2027-01-01" });
  st = CaseActivity.status(c, { law: "GA", today: "2026-04-10" });
  assert.strictEqual(st.renewalBy, "2027-01-01");
  assert.deepStrictEqual(CaseActivity.deadlineEntries(c, { law: "GA", today: "2026-04-10" }).map(e => e.id), ["renewal-window"]);
  assert.match(CaseActivity.renewalHtml(c, { court: "the Superior Court" }), /dismissed without prejudice on March 31, 2026/);
  CaseActivity.set(c, { withPrejudice: true });
  st = CaseActivity.status(c, { law: "GA", today: "2026-04-10" });
  assert.strictEqual(st.renewalBy, "");
  assert.match(st.warnings[0], /with prejudice/);
});

test("next steps and the status report", () => {
  const c = docket([{ date: "2026-01-05", text: "Complaint filed" }]);
  c.drafts = [{ id: "d1", type: "motion-compel", title: "Motion to compel" }];
  const ids = CaseActivity.nextSteps(c).map(s => s.id);
  assert.ok(ids.includes("serve") && ids.includes("status") && ids.includes("motion-d1") && ids.includes("order"));
  const html = CaseActivity.statusReportHtml(c, { law: "GA", today: "2026-06-01", plans: "Plaintiff will serve discovery by July 1." });
  assert.match(html, /filed on January 5, 2026/);
  assert.match(html, /serve discovery by July 1/);
});

test("reading the status doesn't add caseActivity to the case", () => {
  const c = { caseInfo: { jurisdiction: "GA" }, clerkCalendarEvents: [] };
  CaseActivity.status(c, { law: "GA", today: "2027-01-01" });
  CaseActivity.state(c);
  require("../modules/deadline-rules").list(c, { now: "2027-01-01" });
  assert.strictEqual("caseActivity" in c, false);
  CaseActivity.set(c, { quietDays: 90 });
  assert.strictEqual(c.caseActivity.quietDays, 90);
});
