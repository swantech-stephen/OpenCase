// Emergency binder (#1116)
const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/emergency-binder");
const InsurancePolicies = require("../modules/insurance-policies");
const ImportantPapers = require("../modules/important-papers");
const BusinessRecords = require("../modules/business-records");
const Equipment = require("../modules/equipment");

function sample() {
  const c = { people: [{ id: "p1", name: "Dana Smith", role: "Other", contact: "555-0101" }, { id: "p2", name: "No Contact" }] };
  ImportantPapers.add(c, { kind: "will", where: "Fire safe, hall closet", tellWho: "Dana" });
  ImportantPapers.add(c, { kind: "deed" });
  InsurancePolicies.add(c, { kind: "home", carrier: "Acme Mutual", number: "HO-12345678", agent: "Lee", renewsOn: "2027-01-10" });
  InsurancePolicies.add(c, { kind: "auto", carrier: "Gone Ins", cancelledOn: "2026-01-01" });
  Equipment.add(c, { name: "Pickup", kind: "vehicle", serial: "1FTFW1E50KFA12345" });
  Equipment.add(c, { name: "Tractor", kind: "machinery" });
  BusinessRecords.addEntity(c, { name: "Smith Farms LLC", kind: "llc", state: "GA", number: "2019-0004567" });
  return c;
}

test("mask keeps only the last four", () => {
  assert.strictEqual(B.mask("HO-12345678"), "••••5678");
  assert.strictEqual(B.mask("1234"), "1234");
  assert.strictEqual(B.mask(""), "");
});

test("gather pulls every area, masks numbers and skips cancelled policies and people without contact", () => {
  const g = B.gather(sample(), { today: "2026-12-19" });
  assert.strictEqual(g.counts.insurance, 1);
  assert.strictEqual(g.sections.insurance[0].number, "••••5678");
  assert.strictEqual(g.counts.people, 1);
  assert.strictEqual(g.sections.property[0].name, "Pickup", "vehicles first");
  assert.strictEqual(g.sections.property[0].serial, "••••2345");
  assert.strictEqual(g.sections.business[0].number, "••••4567");
  assert.ok(g.missing.some(m => /where the original/.test(m)));
  assert.ok(g.missing.some(m => /agent phone/.test(m)));
  assert.ok(g.missing.some(m => /agreement/.test(m)));
});

test("full shows numbers; sections and farm narrow the binder", () => {
  const c = sample();
  assert.strictEqual(B.gather(c, { full: true }).sections.insurance[0].number, "HO-12345678");
  assert.deepStrictEqual(Object.keys(B.gather(c, { sections: ["people", "insurance"] }).sections).sort(), ["insurance", "people"]);
  assert.ok(!("farm" in B.gather(c, { farm: false }).sections));
  assert.ok("farm" in B.gather(c).sections);
});

test("html lists each section, the dates due, and says it is not a will or advice", () => {
  const h = B.html(sample(), { owner: "Pat <Smith>", today: "2026-12-19" });
  assert.match(h, /Emergency binder: Pat &lt;Smith&gt;/);
  assert.match(h, /Fire safe, hall closet/);
  assert.match(h, /Acme Mutual/);
  assert.match(h, /••••5678/);
  assert.doesNotMatch(h, /12345678/);
  assert.match(h, /2027-01-10/, "insurance renewal shows in dates coming due");
  assert.match(h, /not a will, a power of attorney or advice/);
});

test("an empty case still prints and lists what's missing; it doesn't change the case", () => {
  const c = {}, before = JSON.stringify(c);
  assert.match(B.html(c), /None listed/);
  assert.ok(B.summaryText(c).includes("Missing"));
  assert.strictEqual(JSON.stringify(c), before);
});

test("maskText hides long numbers in free text but keeps dates and short numbers", () => {
  assert.strictEqual(B.maskText("Renews: Acme #HO-12345678 on 2027-01-10, unit 12"), "Renews: Acme ••••5678 on 2027-01-10, unit 12");
});
