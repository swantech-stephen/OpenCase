// Field and animal records for a farm (#1071). Fields with their acres and FSA farm/tract numbers, and a log of what
// was done on each (planted, sprayed or fertilized, harvested); animals with tag, birth, source and sale or death,
// and treatments with the withdrawal time before meat or milk can be sold. Withdrawal end dates show in the deadline
// list. Exports: an application record (the columns commonly kept for restricted-use pesticides) and a treatment log.
//
//   caseData.farm = { fields: [{ id, name, acres, fsa, notes }],
//                     fieldLog: [{ id, fieldId, date, what, crop, product, epaReg, amount, rate, area, applicator, cert, yieldText, notes }],
//                     animals: [{ id, tag, species, breed, sex, born, dam, from, gone, goneHow, goneTo, notes }],
//                     treatments: [{ id, animalIds: [], date, product, lot, dose, route, reason, givenBy, meatDays, milkDays, notes }] }
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FarmLogs = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v).trim());
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const newId = p => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const num = v => { const n = Number(str(v).replace(/,/g, "")); return n > 0 ? n : 0; };
  const days = v => Math.max(0, Math.min(3650, Math.round(Number(v) || 0)));
  const addDays = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

  const FIELD_WORK = [
    { id: "planted", label: "Planted" }, { id: "applied", label: "Sprayed or applied" }, { id: "fertilized", label: "Fertilized" },
    { id: "tilled", label: "Tilled" }, { id: "irrigated", label: "Irrigated" }, { id: "scouted", label: "Scouted" },
    { id: "harvested", label: "Harvested" }, { id: "note", label: "Note" }
  ];
  const GONE = [{ id: "sold", label: "Sold" }, { id: "died", label: "Died" }, { id: "butchered", label: "Butchered" }, { id: "other", label: "Other" }];

  function state(caseData) {
    const f = caseData.farm && typeof caseData.farm === "object" ? caseData.farm : (caseData.farm = {});
    for (const k of ["fields", "fieldLog", "animals", "treatments"]) if (!Array.isArray(f[k])) f[k] = [];
    return f;
  }

  // ---- Fields
  function addField(caseData, { name, acres, fsa, notes } = {}) {
    if (!str(name)) return { error: "Give the field a name." };
    const field = { id: newId("fld"), name: str(name).slice(0, 120), acres: num(acres), fsa: str(fsa).slice(0, 80), notes: str(notes).slice(0, 500) };
    state(caseData).fields.push(field);
    return { field };
  }
  const fieldOf = (caseData, id) => state(caseData).fields.find(f => f.id === id) || null;

  function logField(caseData, input = {}) {
    const field = fieldOf(caseData, input.fieldId);
    if (!field) return { error: "Pick the field." };
    const what = FIELD_WORK.some(w => w.id === input.what) ? input.what : "note";
    const e = {
      id: newId("fl"), fieldId: field.id, date: iso(input.date) || todayIso(), what,
      crop: str(input.crop).slice(0, 80), product: str(input.product).slice(0, 120), epaReg: str(input.epaReg).slice(0, 40),
      amount: str(input.amount).slice(0, 40), rate: str(input.rate).slice(0, 40), area: num(input.area) || (what === "applied" || what === "fertilized" ? field.acres : 0),
      applicator: str(input.applicator).slice(0, 80), cert: str(input.cert).slice(0, 40), yieldText: str(input.yieldText).slice(0, 80), notes: str(input.notes).slice(0, 500)
    };
    if ((what === "applied" || what === "fertilized") && !e.product) return { error: "Name the product applied." };
    if (what === "note" && !e.notes) return { error: "Say what happened." };
    state(caseData).fieldLog.push(e);
    return { entry: e };
  }

  function fieldLog(caseData, fieldId) {
    return state(caseData).fieldLog.filter(e => !fieldId || e.fieldId === fieldId).slice().sort((a, b) => b.date.localeCompare(a.date));
  }

  // ---- Animals
  function addAnimal(caseData, { tag, species, breed, sex, born, dam, from, notes } = {}) {
    if (!str(tag)) return { error: "Give the tag or name." };
    const f = state(caseData);
    if (f.animals.some(a => a.tag.toLowerCase() === str(tag).toLowerCase() && !a.gone)) return { error: "An animal with that tag is already on the list." };
    const animal = { id: newId("an"), tag: str(tag).slice(0, 40), species: str(species).slice(0, 40), breed: str(breed).slice(0, 60), sex: str(sex).slice(0, 20), born: iso(born), dam: str(dam).slice(0, 40), from: str(from).slice(0, 120), gone: "", goneHow: "", goneTo: "", notes: str(notes).slice(0, 500) };
    f.animals.push(animal);
    return { animal };
  }
  const animalOf = (caseData, id) => state(caseData).animals.find(a => a.id === id) || null;
  const animals = (caseData, { all = false } = {}) => state(caseData).animals.filter(a => all || !a.gone).slice().sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }));

  function animalGone(caseData, id, { date, how = "sold", to = "" } = {}) {
    const a = animalOf(caseData, id);
    if (!a) return { error: "Not found." };
    const d = iso(date) || todayIso();
    const hold = withdrawals(caseData, { today: d }).filter(w => w.animalId === id && w.meatEnds && w.meatEnds > d);
    a.gone = d; a.goneHow = GONE.some(g => g.id === how) ? how : "other"; a.goneTo = str(to).slice(0, 120);
    return { animal: a, warning: hold.length && (a.goneHow === "sold" || a.goneHow === "butchered") ? `${a.tag} was treated with ${hold.map(h => h.product).join(", ")}; the meat withdrawal time runs until ${hold.map(h => h.meatEnds).sort().pop()}.` : "" };
  }

  function treat(caseData, input = {}) {
    const ids = (Array.isArray(input.animalIds) ? input.animalIds : [input.animalIds]).filter(id => animalOf(caseData, id));
    if (!ids.length) return { error: "Pick the animal or animals." };
    if (!str(input.product)) return { error: "Name the product given." };
    const t = { id: newId("tx"), animalIds: ids, date: iso(input.date) || todayIso(), product: str(input.product).slice(0, 120), lot: str(input.lot).slice(0, 40), dose: str(input.dose).slice(0, 40), route: str(input.route).slice(0, 40), reason: str(input.reason).slice(0, 200), givenBy: str(input.givenBy).slice(0, 80), meatDays: days(input.meatDays), milkDays: days(input.milkDays), notes: str(input.notes).slice(0, 500) };
    state(caseData).treatments.push(t);
    return { treatment: t };
  }

  /** Withdrawal times still running (or ended within `since` days): [{ animalId, tag, product, date, meatEnds, milkEnds }] */
  function withdrawals(caseData, { today = todayIso() } = {}) {
    const out = [];
    for (const t of state(caseData).treatments) {
      const meatEnds = t.meatDays ? addDays(t.date, t.meatDays) : "", milkEnds = t.milkDays ? addDays(t.date, t.milkDays) : "";
      if ((meatEnds || "") <= today && (milkEnds || "") <= today) continue;
      for (const id of t.animalIds) {
        const a = animalOf(caseData, id);
        if (!a || (a.gone && a.gone <= t.date)) continue;
        out.push({ animalId: id, tag: a.tag, product: t.product, date: t.date, meatEnds, milkEnds });
      }
    }
    return out.sort((a, b) => (a.meatEnds || a.milkEnds).localeCompare(b.meatEnds || b.milkEnds));
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const base = { type: "farm", kind: "farm", servedOn: "", method: "", count: 1, steps: [], done: false };
    const out = [];
    for (const w of withdrawals(caseData, { today })) {
      if (w.meatEnds && w.meatEnds > today) out.push({ ...base, id: `wd-m-${w.animalId}-${w.date}-${w.product}`, title: `Meat withdrawal ends: ${w.tag} (${w.product})`, due: w.meatEnds, rule: `Treated ${w.date}. Check the product label for its withdrawal time.` });
      if (w.milkEnds && w.milkEnds > today) out.push({ ...base, id: `wd-k-${w.animalId}-${w.date}-${w.product}`, title: `Milk withdrawal ends: ${w.tag} (${w.product})`, due: w.milkEnds, rule: `Treated ${w.date}. Check the product label for its withdrawal time.` });
    }
    return out;
  }

  const cell = v => { const s = str(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCsv = rows => rows.map(r => r.map(cell).join(",")).join("\n") + "\n";

  /** Spraying and fertilizer applications for a year (or all) */
  function applicationsCsv(caseData, year = "") {
    const rows = state(caseData).fieldLog.filter(e => (e.what === "applied" || e.what === "fertilized") && (!year || e.date.startsWith(String(year)))).sort((a, b) => a.date.localeCompare(b.date));
    return toCsv([["Date", "Field", "FSA farm/tract/field", "Crop", "Product (brand name)", "EPA reg. no.", "Total amount applied", "Rate", "Acres treated", "Applicator", "Certification no.", "Notes"],
      ...rows.map(e => { const f = fieldOf(caseData, e.fieldId) || {}; return [e.date, f.name, f.fsa, e.crop, e.product, e.epaReg, e.amount, e.rate, e.area || "", e.applicator, e.cert, e.notes]; })]);
  }

  function treatmentsCsv(caseData, year = "") {
    const rows = state(caseData).treatments.filter(t => !year || t.date.startsWith(String(year))).sort((a, b) => a.date.localeCompare(b.date));
    return toCsv([["Date", "Animals", "Product", "Lot", "Dose", "Route", "Reason", "Given by", "Meat withdrawal ends", "Milk withdrawal ends"],
      ...rows.map(t => [t.date, t.animalIds.map(id => (animalOf(caseData, id) || {}).tag).filter(Boolean).join(" "), t.product, t.lot, t.dose, t.route, t.reason, t.givenBy, t.meatDays ? addDays(t.date, t.meatDays) : "", t.milkDays ? addDays(t.date, t.milkDays) : ""])]);
  }

  function summary(caseData, { today = todayIso() } = {}) {
    const f = state(caseData);
    const lines = [];
    lines.push(f.fields.length ? `Fields: ${f.fields.map(x => `${x.name}${x.acres ? ` (${x.acres} ac)` : ""} [id ${x.id}]`).join("; ")}` : "No fields recorded.");
    const recent = fieldLog(caseData).slice(0, 10);
    if (recent.length) lines.push("Recent field work:", ...recent.map(e => `- ${e.date} ${(fieldOf(caseData, e.fieldId) || {}).name}: ${(FIELD_WORK.find(w => w.id === e.what) || {}).label}${e.crop ? ` ${e.crop}` : ""}${e.product ? `, ${e.product}` : ""}${e.amount ? ` ${e.amount}` : ""}`));
    const herd = animals(caseData);
    lines.push(herd.length ? `Animals on hand: ${herd.length} (${herd.slice(0, 30).map(a => `${a.tag} [id ${a.id}]`).join(", ")}${herd.length > 30 ? ", ..." : ""})` : "No animals recorded.");
    const w = withdrawals(caseData, { today });
    if (w.length) lines.push("Withdrawal times still running:", ...w.map(x => `- ${x.tag}: ${x.product} on ${x.date}${x.meatEnds ? `, meat until ${x.meatEnds}` : ""}${x.milkEnds ? `, milk until ${x.milkEnds}` : ""}`));
    return lines.join("\n");
  }

  return { FIELD_WORK, GONE, state, addField, fieldOf, logField, fieldLog, addAnimal, animalOf, animals, animalGone, treat, withdrawals, deadlineEntries, applicationsCsv, treatmentsCsv, summary, addDays };
});
