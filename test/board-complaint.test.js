const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/board-complaint");
const DeadlineRules = require("../modules/deadline-rules");
const { DEMO_CASES } = require("../modules/demo-cases");

const demo = () => JSON.parse(JSON.stringify((Array.isArray(DEMO_CASES) ? DEMO_CASES[0] : Object.values(DEMO_CASES)[0]).data));

test("who, the board and its fund, and bad input", () => {
  const c = {};
  assert.ok(B.set(c, { profession: "contractor", name: "Bob Builder", license: "CBC-1234", state: "fl", harm: "5,000" }).record);
  const t = B.read(c);
  assert.strictEqual(t.state, "FL");
  assert.strictEqual(t.harm, 500000);
  const W = B.warnings(c);
  assert.ok(W[0].includes("contractors licensing board for FL"));
  assert.ok(W.some(w => w.includes("recovery fund")));
  assert.ok(W.some(w => w.includes("usually can't order")));
  assert.ok(W.pop().includes("not legal advice"));
  B.set(c, { profession: "lawyer" });
  assert.ok(B.warnings(c).some(w => w.includes("client protection fund")));
  assert.ok(B.fundHtml(c).includes("Client protection fund"));
  B.set(c, { profession: "doctor" });
  assert.strictEqual(B.PROFESSIONS[B.read(c).profession].fund, "");
  assert.ok(B.set(c, { profession: "plumber" }).error);
  assert.ok(B.set(c, { state: "Florida" }).error);
});

test("what happened: typed events and the chronology, without duplicates", () => {
  assert.strictEqual(B.isoOf("Apr 4, 2026"), "2026-04-04");
  assert.strictEqual(B.isoOf("September 30, 2026"), "2026-09-30");
  assert.strictEqual(B.isoOf("2/29/2026"), "");
  assert.strictEqual(B.isoOf("soon"), "");
  const c = { timeline: [{ date: "Jan 5, 2026", event: "Contractor took a $5,000 deposit" }, { date: "2026-02-01", event: "Contractor stopped showing up" }, { date: "2026-02-03", event: "Paid the electric bill" }] };
  assert.deepStrictEqual(B.pullTimeline(c, { word: "contractor" }), { added: 2 });
  assert.deepStrictEqual(B.pullTimeline(c, { word: "contractor" }), { added: 0 });
  assert.ok(B.addEvent(c, { text: "Never pulled a permit" }).event);
  assert.ok(B.addEvent(c, { text: "" }).error);
  assert.ok(B.addEvent(c, { date: "Jan 5", text: "x" }).error);
  const ev = B.read(c).events;
  assert.strictEqual(ev.length, 3);
  assert.strictEqual(ev[2].text, "Never pulled a permit"); // undated events go last
  const html = B.narrativeHtml(c, { name: "Pat Doe" });
  assert.ok(html.includes("January 5, 2026: Contractor took a $5,000 deposit"));
  assert.ok(html.includes("Pat Doe"));
  assert.ok(B.removeEvent(c, ev[0].id).removed);
  assert.ok(B.removeEvent(c, "nope").error);
});

test("exhibits to attach come from the case and show in the cover letter", () => {
  const c = demo();
  const ex = B.exhibits(c);
  assert.ok(ex.length > 0);
  assert.ok(B.setAttached(c, ex[0].id, true).attachments.includes(ex[0].id));
  assert.ok(B.exhibits(c)[0].attached);
  assert.ok(B.coverHtml(c).includes(ex[0].id));
  B.setAttached(c, ex[0].id, false);
  assert.ok(!B.exhibits(c)[0].attached);
  assert.ok(B.setAttached(c, "Exhibit 999").error);
});

test("status log and the 60-day reminder", () => {
  const c = {};
  B.set(c, { name: "Bob Builder" });
  assert.ok(B.addStep(c, { date: "2026-03-01", step: "filed", note: "No. 2026-118" }).step);
  assert.ok(B.addStep(c, { date: "2026-03-01", step: "lost" }).error);
  const S = B.status(c);
  assert.strictEqual(S.filedOn, "2026-03-01");
  assert.strictEqual(S.followUp, "2026-04-30");
  const d = DeadlineRules.list(c, { now: "2026-03-05" }).find(x => x.id === "lbc-follow");
  assert.ok(d && d.due === "2026-04-30");
  assert.ok(B.warnings(c, { today: "2026-05-01" }).some(w => w.includes("No word since 2026-03-01")));
  B.addStep(c, { date: "2026-04-10", step: "ack" });
  assert.strictEqual(B.status(c).followUp, "2026-06-09");
  B.addStep(c, { date: "2026-07-01", step: "decision", note: "Probation" });
  assert.strictEqual(B.status(c).followUp, "");
  assert.deepStrictEqual(B.deadlineEntries(c, { today: "2026-07-02" }), []);
  const id = B.read(c).log[2].id;
  assert.ok(B.removeStep(c, id).removed);
  assert.deepStrictEqual(B.deadlineEntries({}), []);
});
