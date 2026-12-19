const test = require("node:test");
const assert = require("node:assert");
const FarmLogs = require("../modules/farm-logs");
const DeadlineRules = require("../modules/deadline-rules");

test("farm logs: fields and an application record", () => {
  const c = {};
  assert.ok(FarmLogs.addField(c, {}).error);
  const { field } = FarmLogs.addField(c, { name: "North 40", acres: "41.5", fsa: "F1234 T567 Fld 3" });
  assert.deepStrictEqual(FarmLogs.logField(c, { fieldId: field.id, what: "applied" }), { error: "Name the product applied." });
  FarmLogs.logField(c, { fieldId: field.id, date: "2026-05-02", what: "planted", crop: "Corn" });
  const { entry } = FarmLogs.logField(c, { fieldId: field.id, date: "2026-05-20", what: "applied", crop: "Corn", product: "Atrazine 4L", epaReg: "100-497", amount: "41.5 qt", rate: "1 qt/ac", applicator: "J. Doe", cert: "AP-99" });
  assert.strictEqual(entry.area, 41.5, "area defaults to the field's acres");
  const rows = FarmLogs.applicationsCsv(c, 2026).trim().split("\n");
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[1], "2026-05-20,North 40,F1234 T567 Fld 3,Corn,Atrazine 4L,100-497,41.5 qt,1 qt/ac,41.5,J. Doe,AP-99,");
  assert.strictEqual(FarmLogs.fieldLog(c, field.id)[0].what, "applied");
});

test("farm logs: treatments, withdrawal deadlines, and a warning when sold too soon", () => {
  const c = { matterType: "farm" };
  const a = FarmLogs.addAnimal(c, { tag: "104", species: "Cattle", born: "2024-02-01" }).animal;
  const b = FarmLogs.addAnimal(c, { tag: "105", species: "Cattle" }).animal;
  assert.ok(FarmLogs.addAnimal(c, { tag: "104" }).error);
  assert.deepStrictEqual(FarmLogs.treat(c, { animalIds: [a.id] }), { error: "Name the product given." });
  FarmLogs.treat(c, { animalIds: [a.id, b.id], date: "2026-06-01", product: "Oxytetracycline", dose: "10 ml", route: "IM", meatDays: 28 });
  const w = FarmLogs.withdrawals(c, { today: "2026-06-10" });
  assert.deepStrictEqual(w.map(x => [x.tag, x.meatEnds]), [["104", "2026-06-29"], ["105", "2026-06-29"]]);
  const titles = DeadlineRules.list(c, { now: "2026-06-10" }).map(d => `${d.title} ${d.due}`);
  assert.ok(titles.includes("Meat withdrawal ends: 104 (Oxytetracycline) 2026-06-29"));
  const sold = FarmLogs.animalGone(c, a.id, { date: "2026-06-15", how: "sold", to: "Sale barn" });
  assert.match(sold.warning, /runs until 2026-06-29/);
  assert.strictEqual(FarmLogs.animals(c).length, 1);
  assert.strictEqual(FarmLogs.withdrawals(c, { today: "2026-07-01" }).length, 0);
  assert.match(FarmLogs.treatmentsCsv(c), /2026-06-01,104 105,Oxytetracycline,,10 ml,IM,,,2026-06-29,/);
  assert.match(FarmLogs.summary(c, { today: "2026-06-10" }), /meat until 2026-06-29/);
});
