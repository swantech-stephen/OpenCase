const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/property-tax-notice");
const PropertyTax = require("../modules/property-tax");
const DeadlineRules = require("../modules/deadline-rules");

// Two made-up notices in different layouts
const TABLE = [{ cite: "EX-1, Pg 1", text: `ANNUAL NOTICE OF ASSESSMENT
Fulton County Board of Assessors
Notice Date: 05/30/2026
Tax Year: 2026
Parcel ID: 14 0123 0004 056 7
Owner: JORDAN SAMPLE
Property Address: 123 ELM ST
LAST DATE TO FILE A WRITTEN APPEAL: 07/14/2026
                 Previous Year Fair Market Value     Current Year Fair Market Value
Land             60,000                              65,000
Improvements     210,000                             265,000
Total            270,000                             330,000
Homestead Exemption: H1` }];
const LABELLED = [{ cite: "EX-2, Pg 1", text: `NOTICE OF APPRAISED VALUE
Travis Central Appraisal District
Date of Notice: April 15, 2026
Account Number: R123456
Owner Name: PAT SAMPLE
Situs Address: 45 OAK LANE
Appraisal Year 2026
Land Market Value: $80,000 (2025: $75,000)
Improvement Value: $240,000 (2025: $200,000)
Market Value: $320,000  Prior Year: $275,000
Assessed Value: $300,000
Exemptions: HS, OV65` }, { cite: "EX-2, Pg 2", text: `HOW TO PROTEST
Protest Deadline: May 15, 2026` }];

test("reads a table layout: fields, both years' values, exemption, printed deadline, each with its words", () => {
  const r = N.readText(TABLE);
  assert.deepStrictEqual(r.fields, { noticeOn: "2026-05-30", taxYear: "2026", parcel: "14 0123 0004 056 7", owner: "JORDAN SAMPLE", address: "123 ELM ST", appealBy: "2026-07-14" });
  assert.strictEqual(r.county, "Fulton");
  assert.deepStrictEqual([r.values.land.prior, r.values.land.current, r.values.total.prior, r.values.total.current], [6000000, 6500000, 27000000, 33000000]);
  assert.strictEqual(r.values.building.current, 26500000);
  assert.deepStrictEqual(N.change(r.values.total), { dollars: 6000000, percent: 22.2 });
  assert.deepStrictEqual(r.exemptions.map(x => x.key), ["homestead"]);
  assert.match(r.quotes.appealBy.quote, /LAST DATE TO FILE A WRITTEN APPEAL: 07\/14\/2026/);
  assert.strictEqual(r.quotes.appealBy.cite, "EX-1, Pg 1");
});

test("reads a labelled layout with last year in parentheses and the deadline on page 2", () => {
  const r = N.readText(LABELLED);
  assert.strictEqual(r.fields.noticeOn, "2026-04-15");
  assert.strictEqual(r.fields.parcel, "R123456");
  assert.strictEqual(r.fields.owner, "PAT SAMPLE");
  assert.strictEqual(r.fields.address, "45 OAK LANE");
  assert.strictEqual(r.fields.taxYear, "2026");
  assert.strictEqual(r.fields.appealBy, "2026-05-15");
  assert.strictEqual(r.quotes.appealBy.cite, "EX-2, Pg 2");
  assert.deepStrictEqual([r.values.land.current, r.values.land.prior], [8000000, 7500000]);
  assert.deepStrictEqual([r.values.building.current, r.values.building.prior], [24000000, 20000000]);
  assert.deepStrictEqual([r.values.total.current, r.values.total.prior], [32000000, 27500000]);
  assert.strictEqual(r.values.assessed.current, 30000000);
  assert.deepStrictEqual(r.exemptions.map(x => x.key).sort(), ["homestead", "senior"]);
});

test("confirming fills Property tax appeal and a printed deadline goes on the calendar; none printed keeps the user's period", () => {
  const c = {};
  const res = N.apply(c, N.readText(TABLE), PropertyTax, { exhibitUid: "u1", cite: "EX-1" });
  assert.ok(res.record && res.deadline);
  const t = PropertyTax.read(c);
  assert.deepStrictEqual([t.parcel, t.owner, t.county, t.noticeOn, t.appealBy, t.noticeValue, t.lastYear, t.exemptions.homestead], ["14 0123 0004 056 7", "JORDAN SAMPLE", "Fulton", "2026-05-30", "2026-07-14", 33000000, 27000000, "claimed"]);
  assert.strictEqual(PropertyTax.appealDue(t), "2026-07-14");
  assert.strictEqual(t.notice.cite, "EX-1");
  const d = DeadlineRules.list(c).find(e => e.kind === "property-tax");
  assert.strictEqual(d.due, "2026-07-14");
  assert.match(d.rule, /printed on the notice dated 2026-05-30/);
  // Without a printed deadline the period the user typed stays
  const c2 = {};
  PropertyTax.set(c2, { appealDays: 45 });
  const noDeadline = N.readText([{ cite: "X, Pg 1", text: TABLE[0].text.replace(/LAST DATE.*\n/, "") }]);
  assert.ok(!noDeadline.fields.appealBy);
  N.apply(c2, noDeadline, PropertyTax);
  assert.strictEqual(PropertyTax.appealDue(PropertyTax.read(c2)), "2026-07-14");
  assert.strictEqual(PropertyTax.read(c2).appealDays, 45);
  assert.ok(N.apply({}, { fields: {}, values: {}, exemptions: [], exemptionsListed: [], quotes: {} }, PropertyTax).error);
});

test("the model's reading keeps only what its words show on the page", () => {
  const parsed = { parcel: { value: "R123456", quote: "Account Number: R123456", page: 1 }, owner: { value: "SOMEONE ELSE", quote: "Owner: SOMEONE ELSE", page: 1 }, address: { value: "", quote: "", page: 0 },
    taxYear: { value: "2026", quote: "Appraisal Year 2026", page: 1 }, noticeOn: { value: "April 15, 2026", quote: "Date of Notice: April 15, 2026", page: 1 }, appealBy: { value: "2026-05-15", quote: "Protest Deadline: May 15, 2026", page: 1 },
    county: { value: "", quote: "", page: 0 }, land: { current: "80000", prior: "75000", quote: "Land Market Value: $80,000 (2025: $75,000)", page: 1 }, building: { current: "999999", prior: "", quote: "Improvement Value: $240,000", page: 1 },
    total: { current: "$320,000", prior: "$275,000", quote: "Market Value: $320,000  Prior Year: $275,000", page: 1 }, assessed: { current: "", prior: "", quote: "", page: 0 },
    exemptions: [{ name: "Homestead", quote: "Exemptions: HS, OV65", page: 1 }] };
  const m = N.fromModel(parsed, LABELLED);
  assert.deepStrictEqual(Object.keys(m.fields).sort(), ["appealBy", "noticeOn", "parcel", "taxYear"]);
  assert.strictEqual(m.quotes.appealBy.cite, "EX-2, Pg 2", "found on the page it's on even when the model said page 1");
  assert.strictEqual(m.values.building, undefined, "an amount its words don't show is dropped");
  assert.deepStrictEqual([m.values.total.current, m.values.total.prior], [32000000, 27500000]);
  const merged = N.merge(m, N.readText(LABELLED));
  assert.strictEqual(merged.fields.owner, "PAT SAMPLE");
  assert.strictEqual(merged.values.building.current, 24000000);
});
