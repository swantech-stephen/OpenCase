const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/waiting-on-you");
const UQ = require("../modules/user-questions");

const NOW = new Date("2026-03-10T15:00:00Z");

test("an empty case has nothing waiting", () => {
  const s = W.summary({}, { now: NOW });
  assert.strictEqual(s.total, 0);
  assert.match(W.text({}, { now: NOW }), /Nothing is waiting/);
});

test("questions, docket, phone inbox and missing papers, in order", () => {
  const c = { docketWatch: { entries: [{ number: 14, text: "ORDER setting hearing", date: "2026-03-09", reviewed: false }, { number: 13, text: "old", reviewed: true }] },
    payStubs: { stubs: ["2026-01-02", "2026-01-16", "2026-02-13", "2026-02-27"].map((d, i) => ({ id: `PS${i}`, employer: "Acme", payDate: d })) } };
  UQ.ask(c, { text: "What day did you move out of the unit?", about: "lease" });
  const s = W.summary(c, { now: NOW, inbox: { items: [{ app: "scanner" }, { app: "scanner" }, { app: "testify" }] } });
  assert.deepStrictEqual(s.groups.map(g => g.id), ["docket", "questions", "phone", "check", "missing"]);
  assert.match(s.groups[0].lines[0].title, /No\. 14: ORDER/);
  assert.strictEqual(s.groups[0].lines.length, 1);
  assert.match(s.groups[1].lines[0].title, /move out/);
  assert.match(s.groups[2].lines[0].title, /^3 things your phone sent/);
  assert.strictEqual(s.groups[2].lines[0].detail, "2 scanner, 1 testify");
  assert.match(s.groups[3].lines[0].title, /numbers and dates a reader filled in/);
  assert.match(s.groups[4].lines[0].title, /Pay stubs: Acme: 1 gap/);
  assert.strictEqual(s.groups[4].lines[0].open, "openMissingPapers");
  assert.strictEqual(s.total, 5);
  assert.match(W.text(c, { now: NOW }), /Questions for you:\n- What day/);
});

test("a deadline today or passed is urgent and comes first", () => {
  const c = { correspondence: [
    { id: "C1", with: "Landlord", promised: "return the deposit", followUp: "2026-03-14" },
    { id: "C2", with: "Insurer", promised: "call back", followUp: "2026-03-10" },
    { id: "C3", with: "Far off", promised: "x", followUp: "2026-05-01" }] };
  const s = W.summary(c, { now: NOW });
  const d = s.groups.find(g => g.id === "deadlines");
  assert.deepStrictEqual(d.lines.map(l => l.detail), ["due today", "due in 4 days (2026-03-14)"]);
  assert.strictEqual(s.urgent, 1);
  assert.strictEqual(d.lines[0].open, "openDeadlines");
});

test("another area can add its own lines, and a broken source is skipped", () => {
  W.register({ id: "test-extra", label: "Extra", rank: 5, lines: c => (c.extra ? [{ title: "Sign the draft", urgent: true, open: "openX" }] : []) });
  W.register({ id: "test-broken", label: "Broken", rank: 6, lines: () => { throw new Error("no"); } });
  const s = W.summary({ extra: true }, { now: NOW });
  assert.strictEqual(s.groups[0].id, "test-extra");
  assert.strictEqual(s.urgent, 1);
  assert.ok(!s.groups.some(g => g.id === "test-broken"));
  W.SOURCES.splice(W.SOURCES.findIndex(x => x.id === "test-extra"), 1);
  W.SOURCES.splice(W.SOURCES.findIndex(x => x.id === "test-broken"), 1);
});
