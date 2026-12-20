const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../modules/explain-text");

const ORDER = "ORDER. Plaintiff shall file a response to Defendant's Motion to Compel within fourteen (14) days after entry of this Order. SO ORDERED this 2nd day of March, 2026 (2026-03-02).";

test("a counted deadline is read from the text and the date counted here, off weekends and holidays", () => {
  const out = E.normalize({
    plain: "The judge wants your response.", forYou: "You must respond.", mustDo: ["File a response"], terms: [{ term: "Motion to Compel", meaning: "A request…" }],
    deadline: { kind: "counted", what: "File a response to the motion to compel", date: "2026-03-20", amount: 14, unit: "day", business: false, direction: 1, from: "entry of this Order", startDate: "2026-03-02", quote: "within fourteen (14) days after entry of this Order" }
  }, ORDER);
  assert.equal(out.deadline.kind, "counted");
  assert.equal(out.deadline.startDate, "2026-03-02");
  assert.equal(out.deadline.date, "2026-03-16", "14 days after Mar 2 is Mon Mar 16; the AI's own date is ignored");
  const ev = E.calendarEvent(out.deadline, { source: "Order on motion" });
  assert.equal(ev.type, "Deadline");
  assert.match(ev.title, /File a response/);
  assert.match(ev.notes, /14 days after entry of this Order \(2026-03-02\)/);
  assert.equal(ev.sourceQuote, "within fourteen (14) days after entry of this Order");
  const c = {};
  assert.equal(E.addToCalendar(c, ev), true);
  assert.equal(E.addToCalendar(c, { ...ev }), false, "not added twice");
  assert.equal(c.clerkCalendarEvents.length, 1);
});

test("deadlines that can't be traced to the text are dropped; a counted one waits for a start date", () => {
  const made = (d, text = ORDER) => E.normalize({ plain: "x", forYou: "", mustDo: [], terms: [], deadline: d }, text).deadline;
  const base = { kind: "counted", what: "Respond", date: "", amount: 14, unit: "day", business: false, direction: 1, from: "service", startDate: "", quote: "within fourteen (14) days after entry of this Order" };
  assert.equal(made({ ...base, amount: 30 }), null, "30 isn't in the text");
  assert.equal(made({ ...base, quote: "within 30 days" }), null, "the quote isn't in the text");
  assert.equal(made({ ...base, kind: "date", date: "2026-04-01", quote: "" }), null, "a stated date must be in the text");
  assert.equal(made({ ...base, kind: "none" }), null);
  const waiting = made(base);
  assert.equal(waiting.date, "");
  assert.equal(E.calendarEvent(waiting), null);
  assert.equal(E.countDeadline(waiting, "2026-03-06").date, "2026-03-20");
  const stated = made({ ...base, kind: "date", date: "2026-03-02", quote: "" });
  assert.equal(stated.date, "2026-03-02");
});

test("the prompt asks for the rule, not a worked-out date, and names the reader's side", () => {
  const m = E.buildMessages("Rule 12(a)…", { role: "defendant", jurisdiction: "Georgia", today: "2026-03-01", source: "O.C.G.A." });
  assert.match(m[0].content, /reader is the defendant in the case, in Georgia/);
  assert.match(m[0].content, /Never work out the date yourself/);
  assert.match(m[1].content, /From: O\.C\.G\.A\./);
});

test("a calendar event isn't made without a date, and the disclaimer stays plain", () => {
  assert.equal(E.calendarEvent(null), null);
  assert.equal(E.addToCalendar({}, null), false);
  assert.ok(E.DISCLAIMER.length > 20);
  assert.doesNotMatch(E.DISCLAIMER, /legal advice from SuperSuit/i);
  const out = E.normalize({ plain: "", forYou: "", mustDo: "not a list", terms: null, deadline: null }, "text");
  assert.deepEqual(out.mustDo, []);
  assert.equal(out.deadline, null);
});

test("a small model's deadline fields are read loosely", () => {
  const out = E.normalize({ plain: "x", forYou: "", mustDo: [], terms: [], deadline: { kind: "Counted", what: "Respond", amount: "14", unit: "Days", business: "false", direction: "1", from: "entry of this Order", startDate: "2026-03-02", quote: "within fourteen (14) days after entry of this Order" } }, ORDER).deadline;
  assert.equal(out.kind, "counted");
  assert.equal(out.unit, "day");
  assert.equal(out.business, false);
  assert.equal(out.direction, 1);
  const before = E.normalize({ plain: "x", forYou: "", mustDo: [], terms: [], deadline: { kind: "counted", amount: 14, unit: "week", business: "true", direction: "-1", startDate: "2026-03-02", quote: "within fourteen (14) days after entry of this Order" } }, ORDER).deadline;
  assert.equal(before.business, true);
  assert.equal(before.direction, -1);
});
