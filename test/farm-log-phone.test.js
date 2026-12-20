// Farm log phone app (#1181): entries with photos and their source, damage, a season by field, the season sheet,
// filtering by field, kind and dates; the inbox line and the app's settings.
const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/farm-logs");
const CA = require("../modules/companion-apps");

test("field work from a phone, damage, the season by field and its sheet", () => {
  const c = {};
  const north = F.addField(c, { name: "North 40", acres: "40" }).field;
  const creek = F.addField(c, { name: "Creek bottom", acres: "12.5" }).field;
  F.logField(c, { fieldId: north.id, date: "2026-04-20", what: "planted", crop: "Corn", rate: "32,000 seeds/ac" });
  const spray = F.logField(c, { fieldId: north.id, date: "2026-05-15", what: "applied", crop: "Corn", product: "Atrazine 4L", epaReg: "100-497", amount: "40 qt", rate: "1 qt/ac", photos: ["ex-1"], source: "phone" }).entry;
  assert.deepStrictEqual([spray.area, spray.photos, spray.source], [40, ["ex-1"], "phone"]);
  assert.match(F.logField(c, { fieldId: north.id, what: "damage" }).error, /Say what happened/);
  assert.ok(F.logField(c, { fieldId: north.id, date: "2026-06-02", what: "damage", photos: ["ex-2"], source: "phone" }).entry, "a photo alone is enough for damage");
  F.logField(c, { fieldId: north.id, date: "2026-10-01", what: "harvested", crop: "Corn", yieldText: "180 bu/ac" });
  F.logField(c, { fieldId: creek.id, date: "2025-08-01", what: "harvested", crop: "Hay", yieldText: "42 bales" });
  const plain = F.logField(c, { fieldId: creek.id, date: "2026-03-01", what: "note", notes: "Fence down" }).entry;
  assert.ok(!("photos" in plain) && !("source" in plain), "older-style entries stay as they were");

  const s = F.season(c, { year: "2026" });
  const n = s.find(x => x.field.id === north.id);
  assert.deepStrictEqual([n.crop, n.plantedOn, n.applications, n.harvestedOn, n.yieldText, n.damage, n.photos, n.entries.length], ["Corn", "2026-04-20", 1, "2026-10-01", "180 bu/ac", 1, 2, 4]);
  assert.deepStrictEqual(s.find(x => x.field.id === creek.id).entries.map(e => e.what), ["note"]);
  assert.deepStrictEqual(F.entries(c, { fieldId: north.id, what: "applied" }).map(e => e.product), ["Atrazine 4L"]);
  assert.deepStrictEqual(F.entries(c, { from: "2026-05-01", to: "2026-06-30" }).map(e => e.what), ["applied", "damage"]);
  const csv = F.seasonCsv(c, "2026");
  assert.match(csv.split("\n")[0], /^Date,Field,Acres,What,Crop,Product/);
  assert.match(csv, /2026-05-15,North 40,40,Sprayed or applied,Corn,Atrazine 4L,100-497,40 qt,1 qt\/ac,40,,,1,yes/);
  assert.ok(!/2025-08-01/.test(csv));

  const cow = F.addAnimal(c, { tag: "12", species: "cattle" }).animal;
  const t = F.treat(c, { animalIds: [cow.id], date: "2026-05-01", product: "LA-200", meatDays: 28, photos: ["ex-3"], source: "phone" }).treatment;
  assert.deepStrictEqual([t.photos, t.source], [["ex-3"], "phone"]);
});

test("inbox lines and the app's settings", () => {
  assert.strictEqual(CA.farmLine({ meta: { entry: "spray", on: "2026-05-15", time: "07:30", field: "North 40", crop: "Corn", product: "Atrazine 4L", amount: "40 qt", rate: "1 qt/ac" } }),
    "2026-05-15 07:30: Spray, North 40 (Corn, Atrazine 4L, total 40 qt, rate 1 qt/ac)");
  assert.strictEqual(CA.farmLine({ meta: { entry: "treat", on: "2026-05-01", group: "cattle", product: "LA-200", meatDays: "28" } }), "2026-05-01: Animal treatment, all cattle (LA-200, meat withdrawal 28 days)");
  assert.strictEqual(CA.farmLine({ meta: { entry: "harvest", on: "2026-10-01", field: "North 40", yieldText: "180 bu/ac" } }), "2026-10-01: Harvest, North 40 (yield 180 bu/ac)");
  const cfg = CA.cleanConfig("farmlog", { fields: [{ id: "fld-abc-12345", name: "North 40", acres: "40.5" }, { id: "x", name: "bad" }], animals: [{ id: "an-x1-abcde", tag: "12", species: "cattle" }, { id: "an-x2-abcde", tag: "" }],
    products: [{ name: "LA-200", use: "animal" }, { name: "" }] });
  assert.deepStrictEqual(cfg, { fields: [{ id: "fld-abc-12345", name: "North 40", acres: 40.5 }], animals: [{ id: "an-x1-abcde", tag: "12", species: "cattle" }], products: [{ name: "LA-200", epaReg: "", use: "animal" }] });
  assert.ok(CA.find("farmlog") && CA.scripts().includes("companion-farmlog.js"));
  assert.ok(CA.FARM.WORK.spray === "applied" && F.FIELD_WORK.some(w => w.id === CA.FARM.WORK.damage));
});
