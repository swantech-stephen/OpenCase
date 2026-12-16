const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/transcript-orders");
const Depositions = require("../modules/depositions");

test("an order is numbered, estimated and expected by its delivery time", () => {
  const c = {};
  assert.ok(T.add(c, {}).error);
  const o = T.add(c, { kind: "hearing", what: "Motion hearing", date: "2026-03-02", pages: 50, rate: 365, speed: "expedited" }).order;
  assert.equal(o.id, "TR1");
  assert.equal(T.money(T.estimate(o)), "$182.50");
  assert.equal(T.status(o, "2026-12-16").state, "draft");
  T.update(c, "tr1", { orderedOn: "2026-12-01" });
  assert.equal(T.expected(o), "2026-12-08");
  assert.equal(T.status(o, "2026-12-16").state, "late");
  assert.equal(c.clerkCalendarEvents.find(e => e.transcriptOrder === "TR1").date, "2026-12-08");
  const d = T.add(c, { kind: "deposition", witness: "Jane Roe" }).order;
  assert.equal(d.id, "TR2");
  assert.equal(d.what, "Deposition of Jane Roe");
  assert.equal(d.rate, T.DEFAULT_RATE);
});

test("suggestions are past hearings with no transcript ordered", () => {
  const c = { clerkCalendarEvents: [
    { type: "Hearing", date: "2026-03-02", title: "Motion to compel hearing" },
    { type: "Hearing", date: "2027-03-02", title: "Future" },
    { type: "Deadline", date: "2026-02-01", title: "Reply due" },
    { type: "Trial", date: "2026-06-01", title: "Bench trial" }] };
  assert.deepEqual(T.suggestions(c, "2026-12-16").map(s => s.what), ["Motion to compel hearing", "Bench trial"]);
  T.add(c, { what: "Bench trial", date: "2026-06-01" });
  assert.deepEqual(T.suggestions(c, "2026-12-16").map(s => s.what), ["Motion to compel hearing"]);
});

test("an appeal lists the hearings and the deadline to order them under each court's rule", () => {
  const c = { appeal: { noticeFiledOn: "2026-11-06" }, clerkCalendarEvents: [{ type: "Hearing", date: "2026-03-02", title: "Motion hearing" }] };
  const us = T.appealNeeds(c, "US", "2026-12-16");
  assert.equal(us.due, "2026-11-20");
  assert.match(us.rule.cite, /10\(b\)/);
  assert.deepEqual(us.hearings.map(h => h.what), ["Motion hearing"]);
  const ga = T.appealNeeds(c, "GA", "2026-12-16");
  assert.equal(ga.due, "2026-12-07"); // 30 days is Sunday Dec 6, so the next court day
  assert.match(ga.rule.cite, /5-6-42/);
  T.syncCalendar(c, "US");
  assert.ok(c.clerkCalendarEvents.some(e => e.transcriptOrder === "appeal" && e.date === "2026-11-20"));
  T.add(c, { what: "Motion hearing", date: "2026-03-02", orderedOn: "2026-11-10" });
  T.syncCalendar(c, "US");
  assert.ok(!c.clerkCalendarEvents.some(e => e.transcriptOrder === "appeal"));
  assert.deepEqual(T.appealNeeds({}, "US"), { noticeOn: "", due: "", rule: T.APPEAL.US, hearings: [] });
});

test("a received hearing transcript cites as the hearing's transcript by page and line", () => {
  const c = {};
  const o = T.add(c, { what: "Motion hearing", date: "2026-03-02", orderedOn: "2026-03-05" }).order;
  T.markReceived(c, "TR1", { date: "2026-03-20", exhibit: "ex-1" });
  assert.equal(o.receivedOn, "2026-03-20");
  assert.ok(!c.clerkCalendarEvents.some(e => e.transcriptOrder === "TR1"));
  const ex = { id: "Exhibit 3", deposition: T.depositionMark(o), pages: [{ rawText: "12\n1 THE COURT: Good morning.\n2 MR. DOE: Morning, Your Honor." }] };
  assert.equal(ex.deposition.citeAs, "Mar. 2, 2026 Hr'g Tr.");
  const caseData = { exhibits: [ex] };
  const q = Depositions.quote(caseData, "Exhibit 3", "12:1", "12:2");
  assert.equal(q.cite, "Mar. 2, 2026 Hr'g Tr. 12:1–2");
  assert.equal(T.depositionMark({ kind: "deposition", what: "Deposition of Jane Roe" }).witness, "Jane Roe");
});

test("the order letter escapes and lists what is ordered", () => {
  const html = T.orderHtml({}, { id: "TR1", kind: "hearing", what: "Hearing <A>", date: "2026-03-02", speed: "daily", pages: 10, rate: 500 }, { requester: "Pat", caseName: "A v. B" });
  assert.match(html, /Hearing &lt;A&gt;/);
  assert.match(html, /Daily/);
  assert.match(html, /\$50\.00/);
});
