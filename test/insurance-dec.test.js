// Insurance declarations pages (#1192): reading a home and an auto declarations page by pattern, keeping a model's
// lines only where its quote is on the page, confirming into the policy, and "which policy" quoting coverages.
const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/insurance-dec");
const I = require("../modules/insurance-policies");

const HOME = [{ cite: "Exhibit 4, Pg 1", text: `HOMEOWNERS POLICY DECLARATIONS
Granite State Mutual Insurance Company
Named Insured: Jordan Q. Sample and Casey Sample
Policy Number: HO-4471-2290
Policy Period: 03/15/2026 to 03/15/2027 12:01 a.m. standard time
SECTION I COVERAGES LIMIT DEDUCTIBLE
Coverage A - Dwelling $325,000 $1,000
Coverage B - Other Structures $32,500
Coverage C - Personal Property $162,500
Coverage E - Personal Liability $300,000
All Perils Deductible $1,000
Total Annual Premium $1,842.00` }, { cite: "Exhibit 4, Pg 2", text: `FORMS AND ENDORSEMENTS
HO 00 03 05 11 Homeowners 3 - Special Form
HO 04 95 01 14 Water Back-Up and Sump Discharge or Overflow
Agent: Pat Rivera, Rivera Insurance Agency` }];
const AUTO = [{ cite: "Exhibit 2, Pg 1", text: `PERSONAL AUTO POLICY DECLARATIONS
Lakeshore Casualty Insurance Co.
Policy No. PA 88812345
Effective Date: Jan 5, 2026
Expiration Date: July 5, 2026
Named Insured
Riley Example
Bodily Injury Liability $100,000/$300,000
Collision $500 deductible
Total 6-month premium $612.40` }];

test("reads a homeowners declarations page by pattern", () => {
  const r = D.readText(HOME);
  const v = k => r.fields[k] && r.fields[k].value;
  assert.deepStrictEqual([v("carrier"), v("number"), v("insured"), v("start"), v("end"), v("premium"), v("deductible"), v("kind")],
    ["Granite State Mutual Insurance Company", "HO-4471-2290", "Jordan Q. Sample and Casey Sample", "2026-03-15", "2027-03-15", 184200, 100000, "home"]);
  assert.deepStrictEqual(r.coverages.map(c => [c.name, c.limitText, c.deductible]), [["Coverage A - Dwelling", "$325,000", 100000], ["Coverage B - Other Structures", "$32,500", 0], ["Coverage C - Personal Property", "$162,500", 0], ["Coverage E - Personal Liability", "$300,000", 0]]);
  assert.strictEqual(r.coverages[0].cite, "Exhibit 4, Pg 1");
  assert.deepStrictEqual(r.endorsements.map(e => [e.code, e.cite]), [["HO 00 03 05 11", "Exhibit 4, Pg 2"], ["HO 04 95 01 14", "Exhibit 4, Pg 2"]]);
});

test("reads an auto declarations page: split limits, a deductible with no limit, the insured on the next line", () => {
  const r = D.readText(AUTO);
  assert.deepStrictEqual([r.fields.number.value, r.fields.insured.value, r.fields.start.value, r.fields.end.value, r.fields.kind.value], ["PA 88812345", "Riley Example", "2026-01-05", "2026-07-05", "auto"]);
  assert.deepStrictEqual(r.coverages.map(c => [c.name, c.limitText, c.limit, c.deductible]), [["Bodily Injury Liability", "$100,000/$300,000", 10000000, 0], ["Collision", "", 0, 50000]]);
});

test("a model's lines are kept only where the quote is on the page", () => {
  const got = D.fromModel({ fields: [{ key: "number", value: "HO-4471-2290", quote: "Policy Number: HO-4471-2290", page: 2 }, { key: "premium", value: "$9,999", quote: "Premium 9999", page: 1 }],
    coverages: [{ name: "Coverage A - Dwelling", limit: "$325,000", deductible: "$1,000", quote: "Coverage A - Dwelling $325,000", page: 1 }, { name: "Flood", limit: "$250,000", deductible: "", quote: "Flood coverage $250,000", page: 1 }],
    endorsements: [{ code: "HO 04 95", name: "Water Back-Up", quote: "HO 04 95 01 14 Water Back-Up", page: 1 }] }, HOME);
  assert.deepStrictEqual(Object.keys(got.fields), ["number"]);
  assert.strictEqual(got.fields.number.cite, "Exhibit 4, Pg 1", "the page holding the quote wins");
  assert.deepStrictEqual(got.coverages.map(c => [c.name, c.limit, c.deductible]), [["Coverage A - Dwelling", 32500000, 100000]]);
  assert.strictEqual(got.endorsements[0].cite, "Exhibit 4, Pg 2");
});

test("confirm fills the policy; a confirmed reading is kept; which policy quotes coverages", () => {
  const c = {};
  const p = I.add(c, { kind: "other", carrier: "Granite" }).policy;
  const a = I.add(c, { kind: "auto", carrier: "Lakeshore" }).policy;
  assert.match(D.confirm(c, p.id).error, /Read the declarations/);
  D.setReading(c, p.id, { ...D.readText(HOME), exhibitUid: "ex-1", cite: "Exhibit 4" });
  assert.match(D.setField(c, p.id, "end", "not a date").error, /give a date/);
  D.setField(c, p.id, "end", "2026-01-01");
  assert.match(D.confirm(c, p.id).error, /ends before it starts/);
  D.setField(c, p.id, "end", "03/15/2027");
  D.setCoverage(c, p.id, -1, { name: "Coverage D - Loss of Use", limit: "65,000" });
  D.setCoverage(c, p.id, 1, { remove: true });
  const r = D.confirm(c, p.id, { today: "2026-04-01" });
  assert.ok(r.filled.includes("renewal date") && r.filled.includes("limits"));
  const pol = I.list(c)[0];
  assert.deepStrictEqual([pol.kind, pol.carrier, pol.number, pol.insured, pol.startedOn, pol.renewsOn, pol.every, pol.premium, pol.deductible, pol.decUid],
    ["home", "Granite State Mutual Insurance Company", "HO-4471-2290", "Jordan Q. Sample and Casey Sample", "2026-03-15", "2027-03-15", 12, 184200, 100000, "ex-1"]);
  assert.match(pol.limits, /^Coverage A - Dwelling: \$325,000 \(deductible \$1,000\)\nCoverage C/);
  assert.match(pol.limits, /Coverage D - Loss of Use: \$65,000$/);
  assert.ok(I.deadlineEntries(c, { today: "2026-04-01" }).some(d => d.due === "2027-03-15"));
  assert.ok(D.setReading(c, p.id, { fields: {} }).kept, "a confirmed reading isn't replaced unless asked");
  assert.match(D.setField(c, p.id, "number", "x").error, /Undo the confirmation/);

  D.setReading(c, a.id, D.readText(AUTO));
  let w = D.ask(c, "a tree fell on the garage in the storm", { kindsLabel: I.KINDS });
  assert.deepStrictEqual(w.policies, [p.id]);
  assert.strictEqual(w.matches[0].coverage, "Coverage A - Dwelling");
  assert.match(w.note, /depends on the whole policy/);
  w = D.ask(c, "someone rear-ended my car, what about collision", { kindsLabel: I.KINDS });
  assert.strictEqual(w.matches[0].coverage, "Collision");
  assert.strictEqual(w.matches[0].deductible, 50000);
  assert.match(w.matches[0].policy, /^Auto: Lakeshore/);
  w = D.ask(c, "my basement flooded from a sewer backup", { kindsLabel: I.KINDS });
  assert.ok(w.matches.some(m => /Water Back-Up/.test(m.coverage)));
});

test("dates in several forms", () => {
  assert.deepStrictEqual(["03/15/2026", "3-15-26", "March 15, 2026", "Sept 1 2026", "2026-02-30", "soon"].map(D.isoDate), ["2026-03-15", "2026-03-15", "2026-03-15", "2026-09-01", "", ""]);
});
