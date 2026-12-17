// Pretrial disclosures (#774): witnesses, deposition testimony and exhibits, due dates, warnings and the draft
const test = require("node:test");
const assert = require("node:assert/strict");
const PD = require("../modules/pretrial-disclosures");
const People = require("../modules/people");
const T = require("../modules/trial-exhibits");
const DD = require("../modules/depo-designations");
const docs = require("../modules/case-documents");
const keyOf = require("../modules/production-export").keyOf;
const { DEMO_CASES } = require("../modules/demo-cases");

const sheet = (page, rows) => `${page}\n` + rows.map((r, i) => `${i + 1}   ${r}`).join("\n");
const demo = () => {
  const c = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  c.people = [];
  People.add(c, { name: "Hazel Hedgehog", role: "Witness", contact: "12 Meadow Lane, 555-0100" });
  People.add(c, { name: "Dr. Owl", role: "Expert" });
  People.add(c, { name: "Big Bad Wolf", role: "Party" });
  c.exhibits = [...(c.exhibits || []), { id: "Exhibit 9", deposition: { witness: "Hazel Hedgehog", date: "2026-05-01" },
    pages: [{ rawText: sheet(41, ["Q. Where were you?", "A. In my garden.", "Q. What did you see?"]) }] }];
  const ex = docs.exhibits(c);
  T.set(c, [keyOf(ex[0]), keyOf(ex[1])]);
  return c;
};
const idOf = (c, name) => People.kept(c).find(p => p.name === name).id;

test("defaults: witnesses and experts may be called, parties aren't, exhibits are expected", () => {
  const c = demo();
  assert.deepEqual(PD.witnesses(c).map(w => [w.name, w.choice]), [["Hazel Hedgehog", "may"], ["Dr. Owl", "may"], ["Big Bad Wolf", "no"]]);
  assert.deepEqual(PD.exhibits(c).map(e => [e.label, e.choice]), [["P-1", "will"], ["P-2", "will"]]);
  assert.equal(c.pretrialDisclosures, undefined, "reading doesn't add state");
});

test("due 30 days before trial, objections 14 days after theirs; the court's date wins", () => {
  const c = demo();
  assert.equal(PD.dueOn(c), "");
  assert.equal(PD.set(c, { trialOn: "2027-03-01" }).state.trialOn, "2027-03-01");
  assert.equal(PD.dueOn(c), "2027-01-30");
  assert.equal(PD.dueOn(c, { law: "GA" }), "", "Georgia: the court's order sets it");
  PD.set(c, { dueOn: "2027-02-01", theirsServedOn: "2027-02-02" });
  assert.equal(PD.dueOn(c), "2027-02-01");
  assert.equal(PD.objectionsDue(c), "2027-02-16");
  const d = PD.deadlineEntries(c, { today: "2027-01-15" });
  assert.deepEqual(d.map(e => [e.id, e.due]), [["pretrial-disclosures", "2027-02-01"], ["pretrial-disclosure-objections", "2027-02-16"]]);
  PD.set(c, { servedOn: "2027-01-31", objectionsServedOn: "2027-02-10" });
  assert.equal(PD.deadlineEntries(c, { today: "2027-01-15" }).length, 0);
});

test("set checks people, exhibits and values", () => {
  const c = demo();
  assert.match(PD.set(c, { trialOn: "March 1" }).error, /date/);
  assert.match(PD.set(c, { witnesses: { nobody: "will" } }).error, /No person/);
  assert.match(PD.set(c, { witnesses: { [idOf(c, "Dr. Owl")]: "maybe" } }).error, /one of/);
  assert.match(PD.set(c, { exhibits: { "P-9": "may" } }).error, /trial exhibit/);
  PD.set(c, { witnesses: { [idOf(c, "Hazel Hedgehog")]: "will", [idOf(c, "Dr. Owl")]: "impeach" }, exhibits: { "p-2": "may" } });
  assert.deepEqual(PD.witnesses(c).map(w => w.listed), [true, false, false]);
  assert.deepEqual(PD.exhibits(c).map(e => e.choice), ["will", "may"]);
});

test("warnings: late, missing contact info, not in initial disclosures, Georgia", () => {
  const c = demo();
  PD.set(c, { trialOn: "2027-03-01", witnesses: { [idOf(c, "Dr. Owl")]: "will" } });
  const w = PD.warnings(c, { today: "2027-02-05" });
  assert.ok(w.some(t => /were due January 30, 2027/.test(t) && /37\(c\)\(1\)/.test(t)));
  assert.ok(w.some(t => /No address or phone for Dr\. Owl/.test(t)));
  c.disclosures = { servedAt: "2026-01-01T00:00:00Z", listed: { people: [idOf(c, "Hazel Hedgehog")], documents: [] } };
  assert.ok(PD.warnings(c, { today: "2027-01-01" }).some(t => /Dr\. Owl wasn't in your initial disclosures/.test(t)));
  assert.ok(PD.warnings(c, { law: "GA", today: "2027-01-01" }).some(t => /pretrial order/.test(t)));
});

test("the draft lists will/may witnesses with contact, deposition pages and exhibits, not impeachment ones", () => {
  const c = demo();
  PD.set(c, { witnesses: { [idOf(c, "Hazel Hedgehog")]: "will", [idOf(c, "Dr. Owl")]: "impeach" }, exhibits: { "P-2": "may" } });
  DD.add(c, { exhibit: "Exhibit 9", from: "41:1", to: "41:2" });
  const html = PD.disclosuresHtml(c, { party: "Plaintiff" });
  assert.match(html, /26\(a\)\(3\)/);
  assert.match(html, /Hazel Hedgehog/);
  assert.match(html, /12 Meadow Lane/);
  assert.doesNotMatch(html, /Dr\. Owl/);
  assert.match(html, /Deposition of Hazel Hedgehog/);
  assert.match(html, /41:1–41:2/);
  assert.match(html, /P-1/);
  assert.match(html, /E\. Exhibits Plaintiff may offer[\s\S]*P-2/);
  assert.equal(PD.checklist(c).find(s => /Deposition/.test(s.text)).done, true);
});
