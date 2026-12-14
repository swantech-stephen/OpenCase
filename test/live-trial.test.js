// Live trial mode (issue #280): witness checklists, notes, objections with rules and rulings, the exhibit status, a day report
const test = require("node:test");
const assert = require("node:assert");
const LiveTrial = require("../modules/live-trial");
const People = require("../modules/people");
const Presentation = require("../modules/presentation");
const TrialExhibits = require("../modules/trial-exhibits");
const ProductionExport = require("../modules/production-export");

function makeCase() {
  const ex = (n) => ({ id: `Exhibit ${n}`, uid: `u${n}`, tags: ["Exhibit"], userDescription: `Doc ${n}`, pages: [{ rawText: `Exhibit ${n} text` }] });
  const caseData = { partyRole: "PLAINTIFF", documents: [ex(1), ex(2)], timeline: [{ date: "2026-01-02", event: "Dana Smith signed the intake form", status: "Denied" }] };
  TrialExhibits.set(caseData, caseData.documents.map(d => ProductionExport.keyOf(d)));
  People.add(caseData, { name: "Dana Smith", role: "Witness" });
  People.add(caseData, { name: "Lee Law", role: "Counsel" });
  return caseData;
}

test("witnesses leave out counsel; the outline is a checklist whose ticks are saved", () => {
  const c = makeCase();
  const ws = LiveTrial.witnesses(c);
  assert.deepStrictEqual(ws.map(p => p.name), ["Dana Smith"]);
  const items = LiveTrial.checklist(c, ws[0].id);
  assert.ok(items.some(i => /intake form/.test(i.text)), "the denied fact is on the outline");
  LiveTrial.setCheck(c, ws[0].id, items[0].id, true);
  assert.strictEqual(LiveTrial.checklist(c, ws[0].id)[0].done, true);
  LiveTrial.setCheck(c, ws[0].id, items[0].id, false);
  assert.strictEqual(LiveTrial.checklist(c, ws[0].id)[0].done, false);
});

test("notes and objections are kept per witness and day, with the rule and the ruling", () => {
  const c = makeCase();
  const id = LiveTrial.witnesses(c)[0].id;
  const now = new Date(2026, 4, 4, 10, 15);
  assert.strictEqual(LiveTrial.addNote(c, { witness: id, text: "  ", now }), null);
  LiveTrial.addNote(c, { witness: id, text: "Said she never saw the invoice", now });
  const o = LiveTrial.logObjection(c, { objection: "hearsay", by: "us", ruling: "sustained", witness: id, now: new Date(2026, 4, 4, 10, 20) });
  assert.strictEqual(o.text, "Our objection: Hearsay (FRE 801, 802), sustained");
  LiveTrial.logObjection(c, { objection: "leading", by: "them", ruling: "bogus", now: new Date(2026, 4, 5, 9, 0) });
  assert.deepStrictEqual(LiveTrial.notes(c, { day: "2026-05-04", witness: id }).map(n => n.kind), ["note", "objection"]);
  assert.strictEqual(LiveTrial.notes(c, { day: "2026-05-05" })[0].text, "Their objection: Leading (FRE 611(c)), pending");
  assert.deepStrictEqual(LiveTrial.days(c), ["2026-05-05", "2026-05-04"]);
  assert.ok(LiveTrial.OBJECTIONS.every(x => x.id && x.label && x.rule && x.when));
});

test("exhibit status follows the log, and the day report lists exhibits, objections and notes by witness", () => {
  const c = makeCase();
  const [p1, p2] = LiveTrial.exhibits(c);
  assert.strictEqual(p1.status, "");
  const at = new Date(2026, 4, 4, 11, 0);
  Presentation.record(c, p1.key, "offered", { label: p1.label, now: at });
  Presentation.record(c, p1.key, "admitted", { label: p1.label, now: new Date(2026, 4, 4, 11, 5) });
  Presentation.record(c, p2.key, "excluded", { label: p2.label, now: new Date(2026, 4, 4, 11, 9) });
  assert.deepStrictEqual(LiveTrial.exhibits(c).map(x => `${x.label} ${x.status}`), ["P-1 admitted", "P-2 excluded"]);
  const id = LiveTrial.witnesses(c)[0].id;
  LiveTrial.addNote(c, { witness: id, text: "Admitted signing the form", now: new Date(2026, 4, 4, 11, 30) });
  const r = LiveTrial.dayReport(c, "2026-05-04");
  assert.match(r, /11:05 {2}P-1: admitted/);
  assert.match(r, /In evidence so far: P-1/);
  assert.match(r, /Dana Smith\n {4}11:30 {2}Admitted signing the form/);
  assert.match(LiveTrial.dayReport(c, "2026-06-01"), /None offered\.[\s\S]*No notes\./);
});
