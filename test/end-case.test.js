const test = require("node:test");
const assert = require("node:assert");
const EndCase = require("../modules/end-case");

test("options follow the side: a defendant can't dismiss by notice", () => {
  assert.ok(EndCase.options("PLAINTIFF", "US").every(o => o.available));
  const d = EndCase.options("DEFENDANT", "GA");
  assert.equal(d.find(o => o.kind === "notice").available, false);
  assert.equal(d.find(o => o.kind === "stipulation").available, true);
  assert.match(d.find(o => o.kind === "notice").text, /9-11-41/);
});

test("the drafts name the rule, the prejudice and what is dismissed", () => {
  const whole = EndCase.bodyHtml({ kind: "notice", law: "US" });
  assert.match(whole, /41\(a\)/);
  assert.match(whole, /this action in its entirety, without prejudice/);
  const some = EndCase.bodyHtml({ kind: "stipulation", law: "GA", prejudice: "with", claims: ["Count II"], parties: "Acme <LLC>", fees: "own" });
  assert.match(some, /9-11-41/);
  assert.match(some, /the claim Count II; all claims against Acme &lt;LLC&gt;, with prejudice/);
  assert.match(some, /its own costs/);
  assert.match(some, /Agreed by/);
  assert.match(EndCase.bodyHtml({ kind: "motion", reason: "The parties settled." }), /moves the Court[\s\S]*The parties settled/);
});

test("the checklist ticks items and keeps its due dates on the calendar until done", () => {
  const c = { clerkCalendarEvents: [], drafts: [{ type: "dismissal" }] };
  EndCase.update(c, { paymentDue: "2027-01-10", dismissalDue: "2027-01-20" }, "2026-12-16");
  assert.equal(c.clerkCalendarEvents.filter(e => e.endCase).length, 2);
  assert.match(EndCase.checklist(c).find(i => i.key === "dismissal").hint, /drafted/);
  EndCase.update(c, { checked: { payment: true, release: "2026-12-01", bogus: true } }, "2026-12-16");
  const list = EndCase.checklist(c);
  assert.equal(list.find(i => i.key === "payment").done, "2026-12-16");
  assert.equal(list.find(i => i.key === "release").done, "2026-12-01");
  assert.deepEqual(c.clerkCalendarEvents.map(e => e.endCase), ["dismissal"]);
  EndCase.update(c, { checked: { payment: false } }, "2026-12-16");
  assert.equal(c.clerkCalendarEvents.filter(e => e.endCase).length, 2);
});

test("closing sets aside later hearings and deadlines; reopening puts them back", () => {
  const c = { clerkCalendarEvents: [
    { type: "Hearing", date: "2027-02-01", title: "Motion hearing" },
    { type: "Deadline", date: "2026-11-01", title: "Past" },
    { type: "Trial", date: "2027-05-01", title: "Trial" },
    { type: "Filing", date: "2027-03-01", title: "Note" }] };
  EndCase.update(c, { paymentDue: "2027-01-10" });
  assert.equal(EndCase.close(c, { date: "bad" }).error.length > 0, true);
  const out = EndCase.close(c, { date: "2026-12-16", outcome: "settled" });
  assert.equal(out.setAside, 2);
  assert.ok(EndCase.isClosed(c));
  assert.deepEqual(c.clerkCalendarEvents.map(e => e.title).sort(), ["Note", "Past"]);
  assert.ok(EndCase.close(c, { date: "2026-12-17" }).error);
  assert.equal(EndCase.reopen(c).restored, 2);
  assert.equal(EndCase.isClosed(c), false);
  assert.equal(c.clerkCalendarEvents.length, 5);
});
