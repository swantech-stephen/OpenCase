// Equipment and property records (#1071): tractors, trucks, tools, buildings and other things owned, each with what
// it is (make, model, serial), when and from whom it was bought and for how much, its warranty, the paper behind it,
// and a log of service, repairs and inspections. Service intervals and warranty end dates show in the deadline list.
// The inventory CSV is what an insurer, lender, grant or police report asks for.
//
//   caseData.equipment = [{ id, name, kind, make, model, serial, bought, price (cents), from, warrantyEnds,
//                           serviceEvery (months, 0 = none), exhibitUid, notes, gone, log: [{ id, date, what, text, cost (cents), hours }] }]
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Equipment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const renewals = () => (isNode ? require("./renewals") : self.Renewals);
  const str = v => (v == null ? "" : String(v).trim());
  const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const newId = p => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  /** "$1,250.50", "1250.5" or a number of dollars -> cents (0 when blank or not a number) */
  const cents = v => { if (typeof v === "number") return Math.max(0, Math.round(v * 100)); const n = Number(str(v).replace(/[$,\s]/g, "")); return n > 0 ? Math.round(n * 100) : 0; };

  const KINDS = [
    { id: "machinery", label: "Machinery" },
    { id: "vehicle", label: "Vehicle or trailer" },
    { id: "tool", label: "Tool or device" },
    { id: "building", label: "Building or structure" },
    { id: "other", label: "Other" }
  ];
  const LOG_KINDS = [
    { id: "service", label: "Service" },
    { id: "repair", label: "Repair" },
    { id: "inspection", label: "Inspection" },
    { id: "note", label: "Note" }
  ];
  const kindOf = id => KINDS.find(k => k.id === id) || KINDS[KINDS.length - 1];

  function list(caseData) {
    const rows = caseData && Array.isArray(caseData.equipment) ? caseData.equipment : [];
    return rows.filter(r => r && r.id && r.name).slice().sort((a, b) => (!!a.gone !== !!b.gone ? (a.gone ? 1 : -1) : a.name.localeCompare(b.name)));
  }
  const find = (caseData, id) => list(caseData).find(r => r.id === id) || null;

  function normalize(input, prev = {}) {
    const has = k => Object.prototype.hasOwnProperty.call(input, k);
    const pick = (k, f = str) => (has(k) ? f(input[k]) : prev[k] !== undefined ? prev[k] : f(""));
    return {
      ...prev,
      name: pick("name").slice(0, 160),
      kind: KINDS.some(k => k.id === input.kind) ? input.kind : prev.kind || "other",
      make: pick("make").slice(0, 80), model: pick("model").slice(0, 80), serial: pick("serial").slice(0, 80),
      bought: pick("bought", iso), price: has("price") ? cents(input.price) : prev.price || 0, from: pick("from").slice(0, 120),
      warrantyEnds: pick("warrantyEnds", iso),
      serviceEvery: has("serviceEvery") ? Math.max(0, Math.min(120, Math.round(Number(input.serviceEvery) || 0))) : prev.serviceEvery || 0,
      exhibitUid: pick("exhibitUid"), notes: pick("notes").slice(0, 1000)
    };
  }

  /** Adds a thing; returns { item } or { error } */
  function add(caseData, input = {}) {
    const item = normalize(input);
    if (!item.name) return { error: "Give it a name." };
    item.id = newId("eq"); item.log = []; item.gone = "";
    (caseData.equipment = Array.isArray(caseData.equipment) ? caseData.equipment : []).push(item);
    return { item };
  }

  function update(caseData, id, input = {}) {
    const rows = caseData.equipment || [];
    const i = rows.findIndex(r => r && r.id === id);
    if (i < 0) return { error: "Not found." };
    const item = normalize(input, rows[i]);
    if (!item.name) return { error: "Give it a name." };
    if (Object.prototype.hasOwnProperty.call(input, "gone")) item.gone = iso(input.gone);
    rows[i] = item;
    return { item };
  }

  function remove(caseData, id) {
    const before = (caseData.equipment || []).length;
    caseData.equipment = (caseData.equipment || []).filter(r => r && r.id !== id);
    return caseData.equipment.length < before;
  }

  /** Adds a service, repair, inspection or note; returns { entry } or { error } */
  function logEntry(caseData, id, { date, what = "service", text = "", cost = 0, hours = "" } = {}) {
    const item = find(caseData, id);
    if (!item) return { error: "Not found." };
    const d = iso(date) || todayIso();
    const entry = { id: newId("log"), date: d, what: LOG_KINDS.some(k => k.id === what) ? what : "note", text: str(text).slice(0, 1000), cost: cents(cost), hours: str(hours).slice(0, 20) };
    if (!entry.text && entry.what === "note") return { error: "Say what happened." };
    (item.log = Array.isArray(item.log) ? item.log : []).push(entry);
    item.log.sort((a, b) => a.date.localeCompare(b.date));
    return { entry };
  }

  function removeEntry(caseData, id, entryId) {
    const item = find(caseData, id);
    if (!item || !Array.isArray(item.log)) return false;
    const n = item.log.length;
    item.log = item.log.filter(e => e.id !== entryId);
    return item.log.length < n;
  }

  /** The last service or repair date, or "" */
  function lastService(item) {
    const done = (item.log || []).filter(e => e.what === "service" || e.what === "repair").map(e => e.date).sort();
    return done.length ? done[done.length - 1] : "";
  }

  /** When the next service is due (serviceEvery months after the last service, or after it was bought), or "" */
  function nextService(item) {
    if (!item.serviceEvery) return "";
    const from = lastService(item) || item.bought;
    return from ? renewals().addMonths(from, item.serviceEvery) : "";
  }

  /** Money spent on its upkeep (service and repairs) */
  function upkeep(item) { return (item.log || []).reduce((s, e) => s + (e.cost || 0), 0); }

  const label = item => `${item.name}${item.serial ? ` (serial ${item.serial})` : ""}`;

  /** Warranty ends and service due, for the deadline list */
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    const base = { type: "equipment", kind: "equipment", servedOn: "", method: "", count: 1, steps: [], done: false };
    for (const item of list(caseData)) {
      if (item.gone) continue;
      if (item.warrantyEnds && item.warrantyEnds >= today) out.push({ ...base, id: `eq-w-${item.id}`, title: `Warranty ends: ${label(item)}`, due: item.warrantyEnds, rule: `Anything to fix under warranty${item.from ? ` (bought from ${item.from})` : ""} should be reported before this date. Check the warranty's terms.` });
      const next = nextService(item);
      if (next) out.push({ ...base, id: `eq-s-${item.id}`, title: `Service due: ${item.name}`, due: next, rule: `Every ${item.serviceEvery} month${item.serviceEvery === 1 ? "" : "s"}${lastService(item) ? `, last on ${lastService(item)}` : ""}` });
    }
    return out;
  }

  const dollars = c => (c ? (c / 100).toFixed(2) : "");
  const cell = v => { const s = str(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

  /** An inventory: one row per thing owned (sold or gone ones last, with the date) */
  function csv(caseData) {
    const head = ["Name", "Kind", "Make", "Model", "Serial", "Bought", "Price", "From", "Warranty ends", "Last service", "Next service", "Spent on upkeep", "Gone", "Notes"];
    const rows = list(caseData).map(r => [r.name, kindOf(r.kind).label, r.make, r.model, r.serial, r.bought, dollars(r.price), r.from, r.warrantyEnds, lastService(r), nextService(r), dollars(upkeep(r)), r.gone, r.notes]);
    return [head, ...rows].map(r => r.map(cell).join(",")).join("\n") + "\n";
  }

  /** A short text summary for the agent */
  function summary(caseData) {
    const rows = list(caseData);
    if (!rows.length) return "No equipment or property recorded.";
    return rows.map(r => `- ${label(r)}: ${kindOf(r.kind).label}${r.make || r.model ? `, ${[r.make, r.model].filter(Boolean).join(" ")}` : ""}${r.bought ? `, bought ${r.bought}` : ""}${r.price ? ` for $${dollars(r.price)}` : ""}${r.warrantyEnds ? `, warranty to ${r.warrantyEnds}` : ""}${nextService(r) ? `, service due ${nextService(r)}` : ""}${(r.log || []).length ? `, ${r.log.length} log entr${r.log.length === 1 ? "y" : "ies"}` : ""}${r.gone ? `, gone since ${r.gone}` : ""} [id ${r.id}]`).join("\n");
  }

  return { KINDS, LOG_KINDS, kindOf, list, find, add, update, remove, logEntry, removeEntry, lastService, nextService, upkeep, deadlineEntries, csv, summary };
});
