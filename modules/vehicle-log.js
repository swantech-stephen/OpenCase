// Vehicle log (#1108, part of #1071): for vehicles in Equipment (kind "vehicle"), a trip and mileage log, odometer
// readings from service entries, repairs for the same problem more than once, and a printable service history for a
// repair, warranty, lemon-law or total-loss dispute or a sale. Records only: no tax advice about mileage.
//   caseData.vehicleTrips = [{ id, vehicleId, on, miles, purpose, from, to, business }]
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VehicleLog = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const clean = (v, n = 160) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const miles = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "").replace(/mi(les)?$/i, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0; };
  const STOP = new Set("the a an and or of to for on in at with from was were is it its my new old replace replaced replacement repair repaired fix fixed check checked again still issue problem service part parts labor oil change front rear left right side".split(" "));

  const vehicles = caseData => (caseData && Array.isArray(caseData.equipment) ? caseData.equipment : []).filter(r => r && r.id && r.name && r.kind === "vehicle");
  const trips = caseData => (caseData && Array.isArray(caseData.vehicleTrips) ? caseData.vehicleTrips : []).filter(t => t && t.id);

  /** Adds a trip: { vehicleId, on, miles, purpose, from, to, business } or a start and end odometer { start, end } */
  function addTrip(caseData, input = {}) {
    const v = vehicles(caseData).find(x => x.id === input.vehicleId); if (!v) return { error: "Pick a vehicle (add it in Equipment as a vehicle)." };
    if (!ISO.test(String(input.on || ""))) return { error: "Enter the trip's date." };
    const m = input.start != null && input.end != null && input.start !== "" && input.end !== "" ? miles(input.end) - miles(input.start) : miles(input.miles);
    if (!(m > 0) || m > 5000) return { error: "Enter the miles (or a start and end odometer reading)." };
    if (!Array.isArray(caseData.vehicleTrips)) caseData.vehicleTrips = [];
    const id = "VT" + (caseData.vehicleTrips.reduce((mx, t) => Math.max(mx, Number(String(t.id).slice(2)) || 0), 0) + 1);
    const trip = { id, vehicleId: v.id, on: input.on, miles: Math.round(m * 10) / 10, purpose: clean(input.purpose, 200), from: clean(input.from, 120), to: clean(input.to, 120), business: input.business === true || input.business === "true" || input.business === "yes" };
    caseData.vehicleTrips.push(trip);
    return { trip };
  }
  function removeTrip(caseData, id) {
    const n = trips(caseData).length;
    caseData.vehicleTrips = trips(caseData).filter(t => t.id !== id);
    return caseData.vehicleTrips.length < n ? { ok: true } : { error: `No trip ${id}.` };
  }

  /** Miles by vehicle and year, split business and personal */
  function totals(caseData, { year = "" } = {}) {
    const out = {};
    for (const t of trips(caseData)) {
      if (year && !t.on.startsWith(String(year))) continue;
      const o = out[t.vehicleId] || (out[t.vehicleId] = { trips: 0, miles: 0, business: 0, personal: 0 });
      o.trips++; o.miles += t.miles; o[t.business ? "business" : "personal"] += t.miles;
    }
    for (const o of Object.values(out)) for (const k of ["miles", "business", "personal"]) o[k] = Math.round(o[k] * 10) / 10;
    return out;
  }

  /** Odometer readings from service, repair and inspection entries (the "Hours or miles" field) */
  function odometer(item) {
    return (item.log || []).map(e => ({ date: e.date, miles: miles(e.hours) })).filter(r => r.miles).sort((a, b) => a.date.localeCompare(b.date));
  }
  const words = text => [...new Set(String(text || "").toLowerCase().match(/[a-z][a-z-]{3,}/g) || [])].filter(w => !STOP.has(w));
  /** Repairs that share a problem word, 2 or more times: [{ word, entries: [{ id, date, text }] }] */
  function repeatRepairs(item) {
    const repairs = (item.log || []).filter(e => e.what === "repair"), by = {};
    for (const e of repairs) for (const w of words(e.text)) (by[w] = by[w] || []).push(e);
    const groups = Object.entries(by).filter(([, es]) => es.length >= 2).map(([word, es]) => ({ word, entries: es.map(e => ({ id: e.id, date: e.date, text: e.text })) }));
    groups.sort((a, b) => b.entries.length - a.entries.length || a.word.localeCompare(b.word));
    const seen = new Set();
    return groups.filter(g => { const key = g.entries.map(e => e.id).join(","); if (seen.has(key)) return false; seen.add(key); return true; });
  }

  function warnings(caseData) {
    const out = [];
    for (const v of vehicles(caseData)) {
      if (!v.serial) out.push(`${v.name}: add the VIN (in Equipment, the serial field).`);
      for (const g of repeatRepairs(v).slice(0, 3)) out.push(`${v.name}: repaired for "${g.word}" ${g.entries.length} times (${g.entries.map(e => e.date).join(", ")}). Keep every repair order; repeat repairs matter in warranty and lemon-law claims.`);
      const odo = odometer(v);
      for (let i = 1; i < odo.length; i++) if (odo[i].miles < odo[i - 1].miles) { out.push(`${v.name}: odometer reads ${odo[i].miles} on ${odo[i].date}, lower than ${odo[i - 1].miles} on ${odo[i - 1].date}. Check the entry or the repair order.`); break; }
    }
    return out;
  }

  /** A vehicle's service history (and optionally its trips for a year) as HTML */
  function historyHtml(caseData, vehicleId, { year = "", LOG_KINDS = [] } = {}) {
    const v = vehicles(caseData).find(x => x.id === vehicleId); if (!v) return "";
    const kind = id => (LOG_KINDS.find(k => k.id === id) || {}).label || id;
    const log = (v.log || []).slice().sort((a, b) => a.date.localeCompare(b.date)), spent = log.reduce((s, e) => s + (e.cost || 0), 0);
    const tr = trips(caseData).filter(t => t.vehicleId === v.id && (!year || t.on.startsWith(String(year)))).sort((a, b) => a.on.localeCompare(b.on)), tot = totals(caseData, { year })[v.id];
    const rep = repeatRepairs(v);
    return `<h2 style="text-align:center;">Vehicle Service History</h2>
      <p><strong>${esc(v.name)}</strong>${v.make || v.model ? ` · ${esc([v.make, v.model].filter(Boolean).join(" "))}` : ""}${v.serial ? ` · VIN ${esc(v.serial)}` : ""}${v.bought ? ` · bought ${esc(v.bought)}${v.from ? ` from ${esc(v.from)}` : ""}` : ""}</p>
      <table style="width:100%; border-collapse:collapse; font-size:10pt;" border="1" cellpadding="4"><tr><th>Date</th><th>Kind</th><th>Work</th><th>Odometer</th><th>Cost</th></tr>
      ${log.map(e => `<tr><td>${esc(e.date)}</td><td>${esc(kind(e.what))}</td><td>${esc(e.text)}</td><td>${esc(e.hours)}</td><td style="text-align:right;">${e.cost ? money(e.cost) : ""}</td></tr>`).join("") || `<tr><td colspan="5">No entries.</td></tr>`}</table>
      <p>Total spent on service and repairs: <strong>${money(spent)}</strong></p>
      ${rep.length ? `<h3>Repeat repairs</h3><ul>${rep.map(g => `<li>"${esc(g.word)}": ${g.entries.length} times (${g.entries.map(e => esc(e.date)).join(", ")})</li>`).join("")}</ul>` : ""}
      ${tr.length ? `<h3>Trips${year ? ` in ${esc(year)}` : ""}</h3><table style="width:100%; border-collapse:collapse; font-size:10pt;" border="1" cellpadding="4"><tr><th>Date</th><th>From</th><th>To</th><th>Purpose</th><th>Business</th><th>Miles</th></tr>
        ${tr.map(t => `<tr><td>${esc(t.on)}</td><td>${esc(t.from)}</td><td>${esc(t.to)}</td><td>${esc(t.purpose)}</td><td>${t.business ? "Yes" : ""}</td><td style="text-align:right;">${t.miles}</td></tr>`).join("")}</table>
        <p>${tot.trips} trips, ${tot.miles} miles (${tot.business} business, ${tot.personal} personal).</p>` : ""}`;
  }

  /** Trips as CSV, for whoever prepares the taxes */
  function tripsCsv(caseData, { year = "" } = {}) {
    const name = id => (vehicles(caseData).find(v => v.id === id) || {}).name || id;
    const cell = v => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = trips(caseData).filter(t => !year || t.on.startsWith(String(year))).sort((a, b) => a.on.localeCompare(b.on)).map(t => [t.on, name(t.vehicleId), t.from, t.to, t.purpose, t.business ? "business" : "personal", t.miles]);
    return [["Date", "Vehicle", "From", "To", "Purpose", "Use", "Miles"], ...rows].map(r => r.map(cell).join(",")).join("\n") + "\n";
  }

  return { vehicles, trips, addTrip, removeTrip, totals, odometer, repeatRepairs, warnings, historyHtml, tripsCsv };
});
