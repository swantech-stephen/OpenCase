// Night shift (#452): the queue kept on the case, the stop time, reload recovery and the morning report
const test = require("node:test");
const assert = require("node:assert/strict");
const NightShift = require("../modules/night-shift");

const T0 = new Date(2026, 11, 16, 22, 0).getTime();

test("start queues the picked jobs in the standard order and refuses a second shift", () => {
  const c = {};
  assert.match(NightShift.start(c, []).error, /at least one/);
  const out = NightShift.start(c, ["contradictions", "responses-admissions", "nope"], { now: T0 });
  assert.equal(out.ok, true);
  assert.deepEqual(c.nightShift.jobs.map(j => j.kind), ["responses-admissions", "contradictions"]);
  assert.match(NightShift.start(c, ["check-filings"]).error, /already running/);
});

test("the stop time is the next time the clock reads it", () => {
  const c = {};
  NightShift.start(c, ["check-filings"], { now: T0, stopAt: "07:00" });
  const stop = new Date(c.nightShift.stopAtMs);
  assert.equal(stop.getDate(), 17);
  assert.equal(stop.getHours(), 7);
  assert.ok(NightShift.next(c, T0));
  assert.equal(NightShift.next(c, c.nightShift.stopAtMs + 1), null);
  assert.equal(NightShift.start({}, ["check-filings"], { stopAt: "soon" }).shift.stopAt, "");
});

test("jobs run one after another, and a job left running by a reload is picked up first", () => {
  const c = {};
  NightShift.start(c, ["responses-admissions", "check-filings"], { now: T0 });
  const a = NightShift.next(c, T0);
  NightShift.begin(c, a.id, { now: T0 });
  assert.equal(NightShift.next(c, T0).id, a.id, "the running job comes back after a reload");
  assert.equal(a.tries, 1);
  NightShift.finish(c, a.id, { summary: "Searched 4", found: 3, now: T0 + 60000 });
  const b = NightShift.next(c);
  assert.equal(b.kind, "check-filings");
  NightShift.begin(c, b.id);
  NightShift.finish(c, b.id, { status: "failed", error: "LM Studio isn't running" });
  assert.equal(c.nightShift.active, false);
  assert.equal(NightShift.next(c), null);
  // A finished shift can be replaced
  assert.equal(NightShift.start(c, ["contradictions"]).ok, true);
});

test("stop ends the running job and skips the rest", () => {
  const c = {};
  NightShift.start(c, ["responses-admissions", "check-filings", "contradictions"]);
  NightShift.begin(c, NightShift.next(c).id);
  NightShift.stop(c, { reason: "Stopped at 07:00, as set." });
  assert.deepEqual(c.nightShift.jobs.map(j => j.status), ["stopped", "skipped", "skipped"]);
  assert.equal(c.nightShift.jobs[1].summary, "Stopped at 07:00, as set.");
  assert.equal(c.nightShift.active, false);
});

test("the report adds up what was found, failures, time and AI use", () => {
  const c = {};
  NightShift.start(c, ["responses-interrogatories", "contradictions"], { now: T0 });
  const [a, b] = c.nightShift.jobs;
  NightShift.begin(c, a.id, { now: T0, usage: { calls: 10, inTok: 1000, outTok: 100 } });
  NightShift.finish(c, a.id, { found: 5, summary: "Searched 9", now: T0 + 25 * 60000, usage: { calls: 19, inTok: 9000, outTok: 600 } });
  NightShift.begin(c, b.id, { now: T0 + 25 * 60000 });
  NightShift.finish(c, b.id, { status: "failed", error: "No model", now: T0 + 90 * 60000 });
  const r = NightShift.report(c);
  assert.equal(r.done, true);
  assert.deepEqual(r.lines[0].usage, { calls: 9, inTok: 8000, outTok: 500 });
  assert.equal(r.lines[0].time, "25 min");
  assert.match(r.lines[1].text, /Failed: No model/);
  assert.equal(r.totals.found, 5);
  assert.equal(r.totals.failed, 1);
  assert.equal(r.totals.time, "1 h 30 min");
  const text = NightShift.reportText(c);
  assert.match(text, /Find response: interrogatories \[done\] \(25 min\): Searched 9 · 9 AI requests, 8500 tokens/);
  assert.match(text, /Found 5 things to review; 1 job failed/);
});

test("an odd saved state doesn't break it", () => {
  const c = { nightShift: "garbage" };
  assert.deepEqual(NightShift.report(c).lines, []);
  assert.equal(NightShift.next(c), null);
  assert.equal(NightShift.finish(c, "missing"), null);
});

test("a records matter is offered only the jobs it can use (#1380)", () => {
  assert.deepStrictEqual(NightShift.orderFor(true), NightShift.ORDER);
  assert.deepStrictEqual(NightShift.orderFor(false), ["page-digests", "meaning-index"]);
});
