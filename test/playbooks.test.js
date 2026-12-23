const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/playbooks");

test("every playbook has steps with a tool, a label and a place to review", () => {
  const ids = P.list().map(p => p.id);
  assert.deepEqual(ids, ["brief", "fill", "prefile", "trial", "records-brief", "month-end", "tax-time", "before-sharing"]);
  P.list().forEach(pb => {
    assert.ok(pb.label && pb.description);
    assert.equal(new Set(pb.steps.map(s => s.id)).size, pb.steps.length);
    pb.steps.forEach(s => { assert.ok(s.tool && s.label && s.review && (s.review.tab || s.review.fn), `${pb.id}/${s.id}`); });
  });
  // The playbooks that need no model have no AI steps
  ["brief", "prefile"].forEach(id => assert.ok(P.byId(id).steps.every(s => !s.ai)));
  assert.equal(P.byId("nope"), null);
});

test("the plan says which steps won't run and why", () => {
  const cd = { timeline: [{ event: "My account", kind: "testimony" }, { event: "A fact" }], documents: [{}], interrogatories: [{}] };
  assert.deepEqual(P.plan("fill", cd, { ai: true }).map(s => s.skip), ["", "", "", "", ""]);
  assert.ok(P.plan("fill", cd, { ai: false }).every(s => /Needs an AI model/.test(s.skip)));
  const empty = P.plan("fill", {}, { ai: true });
  assert.equal(empty[0].skip, "No testimony waiting to be split.");
  assert.equal(empty[1].skip, "No documents to search yet.");
  assert.deepEqual(P.plan("brief", {}, { ai: false }).map(s => !!s.skip), [false, false, false, true]);
  assert.deepEqual(P.plan("nope", cd), []);
});

test("testimony already split, or with facts waiting, isn't split again", () => {
  assert.equal(P.facts({ timeline: [{ event: "a", kind: "testimony", tid: "t1" }, { event: "b", fromTestimony: "t1" }] }).testimonyToSplit, 0);
  assert.equal(P.facts({ timeline: [{ event: "a", kind: "testimony", atoms: [{ status: "pending" }] }] }).testimonyToSplit, 0);
  assert.equal(P.facts({ timeline: [{ event: "a", kind: "testimony", atoms: [{ status: "dismissed" }] }, { event: "", kind: "testimony" }] }).testimonyToSplit, 1);
});

test("each step's line says what was found, and whether the person has something to look at", () => {
  const step = id => P.list().flatMap(p => p.steps).find(s => s.id === id);
  const deadlines = P.line(step("deadlines"), { result: [{ title: "Our response to their interrogatories", due: "2026-11-13", status: "32 days overdue" }, { title: "Trial", due: "2027-01-01", status: "in 17 days" }, { title: "Old", status: "done" }] });
  assert.equal(deadlines.text, "2 open deadlines, 1 overdue. Soonest: Our response to their interrogatories, 2026-11-13 (32 days overdue).");
  assert.equal(deadlines.attention, true);
  assert.deepEqual(P.line(step("deadlines"), { result: "No deadlines yet: no served dates are recorded." }), { text: "No open deadlines.", attention: false });
  assert.deepEqual(P.line(step("pii"), { result: { found: 0, pages: 0 } }), { text: "No personal information found by the patterns.", attention: false });
  assert.match(P.line(step("pii"), { result: { found: 3, pages: 2 } }).text, /3 items of personal information on 2 pages/);
  assert.match(P.line(step("privilege"), { result: { open: 1, exhibits: [{ exhibit: "Exhibit 4" }] } }).text, /1 exhibit may be privileged and is not yet decided: Exhibit 4/);
  assert.match(P.line(step("deficient"), { result: { rows: [{ request: "RFP 2", rating: "objection" }] } }).text, /1 response of theirs falls short: RFP 2 \(objection\)/);
  assert.match(P.line(step("next"), { result: { stage: "Discovery", steps: [{ step: "Answer their interrogatory" }] } }).text, /^Discovery\. Next: Answer their interrogatory\.$/);
  // A tool's own step text is used when there is no summary for it; errors and skips are said plainly
  assert.deepEqual(P.line(step("atomize"), { result: {}, stepText: "Split 1 testimony entry into 3 atomic facts, shown under it for review" }), { text: "Split 1 testimony entry into 3 atomic facts, shown under it for review", attention: true });
  assert.deepEqual(P.line(step("filings"), { result: { error: "The model stopped responding." } }), { text: "Couldn't finish: The model stopped responding.", attention: true, failed: true });
  assert.deepEqual(P.line(step("find-admissions"), { skipped: "Every one already has a response." }), { text: "Every one already has a response.", attention: false, skipped: true });
  assert.equal(P.line(step("find-admissions"), { result: { ok: true, searched: 4, found: 0 }, stepText: "Searched 4: 0 found" }).attention, false);
});

test("the brief reads as a short list", () => {
  assert.equal(P.brief("brief", [{ label: "Deadlines", text: "No open deadlines." }, { label: "What to do next", text: "Discovery: nothing pressing." }]),
    "Where things stand:\n- Deadlines: No open deadlines.\n- What to do next: Discovery: nothing pressing.");
});

test("the trial playbook skips steps the case can't use yet, and runs them once it can", () => {
  const empty = { timeline: [], exhibits: [], clerkCalendarEvents: [] };
  const plan = P.plan("trial", empty, { ai: true, today: "2026-01-01" });
  assert.deepEqual(plan.map(s => s.id), ["deadlines", "hearing", "contradictions", "foundations"]);
  assert.equal(plan[0].skip, "");
  assert.match(plan[1].skip, /No hearing/);
  assert.match(plan[2].skip, /No statements from the other side/);
  assert.match(plan[3].skip, /No exhibits/);

  const ready = {
    partyRole: "plaintiff",
    clerkCalendarEvents: [{ date: "2026-02-10", type: "Hearing", title: "Motion to compel" }, { date: "2025-12-01", type: "Hearing", title: "Old" }],
    exhibits: [{ id: "Exhibit 1", pages: [] }],
    timeline: [{ event: "The defendant received the notice.", status: "Denied", side: "ours" }]
  };
  const f = P.facts(ready, { today: "2026-01-01" });
  assert.equal(f.hearings, 1, "only hearings from today on");
  assert.equal(f.exhibits, 1);
  const p2 = P.plan("trial", ready, { ai: true, today: "2026-01-01" });
  assert.equal(p2.find(s => s.id === "hearing").skip, "");
  assert.equal(p2.find(s => s.id === "foundations").skip, "");
  assert.match(P.plan("trial", ready, { ai: false, today: "2026-01-01" }).find(s => s.id === "hearing").skip, /AI model/);
});

test("the trial playbook's lines say what to look at", () => {
  const step = id => P.byId("trial").steps.find(s => s.id === id);
  const c = P.line(step("contradictions"), { result: { found: 2, open: 2, failedParts: 1 } });
  assert.match(c.text, /2 new contradictions to review \(1 part couldn't be read\)/);
  assert.equal(c.attention, true);
  assert.equal(P.line(step("contradictions"), { result: { found: 0, open: 0 } }).attention, false);
  const e = P.line(step("foundations"), { result: { exhibits: [{ label: "Exhibit 1", gaps: ["No witness"] }, { label: "Exhibit 2", gaps: [] }] } });
  assert.match(e.text, /1 exhibit of 2 still needs something before it can be admitted: Exhibit 1/);
  assert.equal(P.line(step("foundations"), { result: { exhibits: [{ label: "Exhibit 2", gaps: [] }] } }).attention, false);
});

test("a records matter is shown the records playbooks, a lawsuit its own, and a routine both", () => {
  const ids = list => list.map(p => p.id);
  assert.deepStrictEqual(ids(P.listFor(true)), ["brief", "fill", "prefile", "trial"]);
  assert.deepStrictEqual(ids(P.listFor(false)), ["records-brief", "month-end", "tax-time", "before-sharing"]);
  assert.strictEqual(P.listFor(false, { all: true }).length, 8);
  P.setCustom([{ id: "mine", label: "Mine", routine: true, steps: [{ id: "a", label: "A", tool: "whats_next", args: {} }] }]);
  assert.ok(ids(P.listFor(true)).includes("mine") && ids(P.listFor(false)).includes("mine"));
  P.setCustom([]);
  // The records ones only read and need no AI, and none says case, exhibit or the other side
  for (const p of P.listFor(false)) {
    assert.strictEqual(p.ai, false, p.id);
    assert.ok(p.steps.every(s => !s.ai), p.id);
    assert.doesNotMatch(`${p.label} ${p.description} ${p.steps.map(s => s.label).join(" ")}`, /\b(case|exhibits?|the other side|court|discovery)\b/i, p.id);
  }
  // With no documents the sharing check says so instead of running
  assert.deepStrictEqual(P.plan("before-sharing", {}).map(s => s.skip), ["No documents yet.", "No documents to scan yet."]);
  assert.ok(P.plan("month-end", {}).every(s => !s.skip));
});

test("the records steps say what was found in a line", () => {
  const line = (tool, result) => P.line({ tool }, { result });
  assert.deepStrictEqual(line("waiting_on_you", { total: 0 }), { text: "Nothing is waiting on you.", attention: false });
  assert.strictEqual(line("waiting_on_you", { total: 2, urgent: 1, text: "Deadlines:\n- Passed: Service due: Farm truck" }).text, "2 things waiting on you, 1 urgent. First: Passed: Service due: Farm truck");
  assert.strictEqual(line("records_overview", { areas: [{ label: "Dates", count: 3, flags: ["Permit: due 2027-01-16."] }, { label: "People", count: 2, flags: [] }, { label: "Loans", count: 0, flags: [] }] }).text,
    "2 areas hold records. 1 flag: Dates: Permit: due 2027-01-16.");
  assert.strictEqual(line("records_overview", { areas: [] }).attention, false);
  assert.strictEqual(line("to_check", { toCheck: 0 }).attention, false);
  assert.strictEqual(line("to_check", { toCheck: 3, deadlines: 1, amounts: 2, disagree: 1 }).text, "3 readings nobody has checked against the page (1 deadline, 2 amounts); on 1 the readers disagree.");
  assert.strictEqual(line("missing_papers", { series: [] }).attention, false);
  assert.strictEqual(line("missing_papers", { series: [{ label: "Power bill", missing: [] }] }).text, "Nothing looks missing in 1 series.");
  assert.strictEqual(line("missing_papers", { series: [{ label: "Power bill", missing: ["Mar 2026", "Apr 2026"] }] }).text, "1 series with gaps: Power bill (Mar 2026, Apr 2026).");
  assert.strictEqual(line("renewals", { items: [{ title: "Tag", due: "2027-02-19" }, { title: "Permit", due: "2027-01-16" }, { title: "Old", due: "2026-01-01", done: true }] }).text, "2 dates kept. Next: Permit (2027-01-16); Tag (2027-02-19).");
  assert.strictEqual(line("renewals", { items: [] }).attention, false);
  assert.strictEqual(line("month_review", { empty: true, text: "December 2026\nNothing was kept for this month.\nComing in January 2027:\n  - Jan 16: Permit" }).text, "Nothing was kept for December 2026. 1 line about what is coming or needs a look.");
  assert.strictEqual(line("month_review", { empty: false, text: "May 2026\nMoney: $412.75 paid out, $0.00 deposited (1 line).\nWhat happened:\n  - May 12: Service." }).text, "May 2026: Money: $412.75 paid out, $0.00 deposited (1 line); What happened.");
});

test("a month-end run is about last month during a month's first week, this month after that", () => {
  assert.strictEqual(P.closingMonth("2026-08-03"), "2026-07");
  assert.strictEqual(P.closingMonth("2026-08-07"), "2026-07");
  assert.strictEqual(P.closingMonth("2026-08-08"), "2026-08");
  assert.strictEqual(P.closingMonth("2027-01-02"), "2026-12");
  assert.strictEqual(P.closingMonth(""), "");
  assert.deepStrictEqual(P.plan("month-end", {}, { today: "2026-08-03" })[0].args, { month: "2026-07" });
  assert.deepStrictEqual(P.plan("month-end", {}, { today: "2026-08-20" })[0].args, { month: "2026-08" });
  assert.deepStrictEqual(P.plan("month-end", {})[0].args, {});
});

test("tax time from January to April looks at last year", () => {
  const year = today => P.plan("tax-time", {}, { today }).find(s => s.id === "year").args;
  assert.deepStrictEqual(year("2027-02-10"), { year: "2026" });
  assert.deepStrictEqual(year("2027-04-30"), { year: "2026" });
  assert.deepStrictEqual(year("2027-05-01"), { year: "2027" });
  assert.deepStrictEqual(year(""), {});
  assert.strictEqual(P.line({ tool: "year_review" }, { result: { empty: true, text: "2024\nNothing was kept for this year." } }).text, "Nothing was kept for 2024.");
  assert.strictEqual(P.line({ tool: "year_review" }, { result: { empty: false, text: "2026\nMoney: $1.00 paid out, $0.00 deposited (1 line).\nBy month:\n  - May: $1.00 out" } }).text, "2026: Money: $1.00 paid out, $0.00 deposited (1 line).");
});
