// Keep or shred (#1122, part of #1071). For each kind of dated record (money lines, mileage, pay periods, pesticide
// applications, sales settlements, program payments, ended contracts, equipment that's gone, cancelled insurance) the
// person sets how many years they keep it. This shows how many records are older than that, the oldest date, and a
// log of what they cleared (shredded, archived or moved) and when. A hold stops it: while a lawsuit, claim or dispute
// is open or expected, nothing is listed as ready to clear, because getting rid of records then can be held against you.
// It never deletes anything in SuperSuit and never says how long the law requires: the person sets every period.
// Pure logic: shared with Node tests.
//   caseData.keepPlan = { years: { money: 7, ... }, hold: bool, holdNote, cleared: [{ id, kind, through, on, how, note }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KeepOrShred = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const KINDS = [
    { id: "money", label: "Money lines (statements and receipts)", dates: c => arr(obj(c.payments).lines).map(l => l && l.date) },
    { id: "mileage", label: "Mileage trips", dates: c => arr(c.vehicleTrips).map(t => t && t.on) },
    { id: "payroll", label: "Pay periods", dates: c => arr(obj(c.payrollRecords).periods).map(p => p && (p.paidOn || p.to)) },
    { id: "contracts", label: "Contracts that have ended", dates: c => arr(c.contracts).map(k => k && k.endsOn) },
    { id: "equipment", label: "Equipment sold or gone", dates: c => arr(c.equipment).map(e => e && e.gone) },
    { id: "insurance", label: "Cancelled insurance policies", dates: c => arr(c.insurancePolicies).map(p => p && p.cancelledOn) },
    { id: "pesticide", label: "Pesticide applications", farm: true, dates: c => arr(obj(c.pesticideRecords).applications).map(a => a && a.on) },
    { id: "sales", label: "Grain and livestock settlements", farm: true, dates: c => arr(obj(c.farmMarketing).settlements).map(s => s && s.on) },
    { id: "programs", label: "Farm program payments", farm: true, dates: c => arr(obj(c.farmPrograms).programs).flatMap(p => arr(p && p.payments).map(x => x && x.on)) }
  ];
  const KIND_IDS = KINDS.map(k => k.id);
  const HOWS = { shredded: "Shredded", archived: "Archived", moved: "Moved to storage", deleted: "Deleted (electronic)" };

  function read(caseData) {
    const p = obj(obj(caseData).keepPlan), years = {};
    for (const [k, v] of Object.entries(obj(p.years))) { const n = Number(v); if (KIND_IDS.includes(k) && Number.isFinite(n) && n > 0 && n <= 100) years[k] = Math.round(n * 10) / 10; }
    return { years, hold: !!p.hold, holdNote: str(p.holdNote),
      cleared: arr(p.cleared).filter(x => x && x.id && KIND_IDS.includes(x.kind) && date(x.through)).map(x => ({ id: str(x.id), kind: x.kind, through: date(x.through), on: date(x.on), how: HOWS[x.how] ? x.how : "shredded", note: str(x.note) })) };
  }
  const save = (caseData, p) => { caseData.keepPlan = p; return p; };

  /** Subtract whole years (and a fraction as months) from an ISO date */
  function minusYears(iso, years) {
    const [y, m, d] = iso.split("-").map(Number), months = Math.round(years * 12);
    const t = new Date(Date.UTC(y, m - 1 - months, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(d, last));
    return t.toISOString().slice(0, 10);
  }

  /** Is there a reason to hold everything? The person's own hold, or an open court matter */
  function holdReasons(caseData) {
    const p = read(caseData), out = [];
    if (p.hold) out.push(p.holdNote ? `You put a hold on: ${p.holdNote}` : "You put a hold on.");
    const M = mod("matter-type", "MatterType");
    try { if (M && M.isCourt(caseData)) out.push("This is a lawsuit. Keep everything that might relate to it until it's over."); } catch { /* not known */ }
    return out;
  }

  /** One row per kind: { id, label, total, oldest, years, cutoff, older, clearedThrough } */
  function status(caseData, { today = todayIso(), farm = true } = {}) {
    const c = obj(caseData), p = read(c), hold = holdReasons(c);
    const rows = KINDS.filter(k => farm || !k.farm).map(k => {
      let ds = [];
      try { ds = k.dates(c).map(date).filter(Boolean).sort(); } catch { ds = []; }
      const years = p.years[k.id] || 0, cutoff = years ? minusYears(today, years) : "";
      const clearedThrough = p.cleared.filter(x => x.kind === k.id).map(x => x.through).sort().pop() || "";
      const older = cutoff ? ds.filter(d => d < cutoff && (!clearedThrough || d > clearedThrough)).length : 0;
      return { id: k.id, label: k.label, farm: !!k.farm, total: ds.length, oldest: ds[0] || "", years, cutoff, older, clearedThrough };
    });
    return { rows, hold, ready: hold.length ? [] : rows.filter(r => r.older), unset: rows.filter(r => r.total && !r.years).map(r => r.id) };
  }

  function setYears(caseData, kind, years) {
    if (!KIND_IDS.includes(kind)) return { error: `Unknown kind of record: ${kind}` };
    const p = read(caseData), n = Number(years);
    if (years === "" || years == null || n === 0) delete p.years[kind];
    else if (!Number.isFinite(n) || n < 0 || n > 100) return { error: "Enter a number of years from 0.5 to 100, or leave it blank to keep them." };
    else p.years[kind] = Math.round(n * 10) / 10;
    save(caseData, p);
    return { years: p.years };
  }

  function setHold(caseData, hold, note) {
    const p = read(caseData);
    p.hold = !!hold;
    if (note != null) p.holdNote = str(note);
    save(caseData, p);
    return { hold: p.hold, holdNote: p.holdNote };
  }

  /** Log that records of a kind dated on or before `through` were cleared. Refused while there's a hold. */
  function logCleared(caseData, { kind, through, how = "shredded", note = "", on = todayIso(), id } = {}) {
    if (!KIND_IDS.includes(kind)) return { error: `Unknown kind of record: ${kind}` };
    if (!date(through)) return { error: "Enter the date the cleared records go through (YYYY-MM-DD)." };
    const hold = holdReasons(caseData);
    if (hold.length) return { error: `There's a hold, so nothing is logged as cleared. ${hold.join(" ")}` };
    const p = read(caseData), x = { id: id || `kc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, through: date(through), on: date(on) || todayIso(), how: HOWS[how] ? how : "shredded", note: str(note) };
    p.cleared.push(x);
    save(caseData, p);
    return { entry: x };
  }

  function removeCleared(caseData, id) {
    const p = read(caseData), n = p.cleared.length;
    p.cleared = p.cleared.filter(x => x.id !== id);
    save(caseData, p);
    return { removed: n - p.cleared.length };
  }

  const labelOf = id => (KINDS.find(k => k.id === id) || { label: id }).label;

  /** The disposal log as a page: shows routine clearing on a schedule, before any dispute */
  function logHtml(caseData, { owner = "", today = todayIso() } = {}) {
    const p = read(caseData), rows = p.cleared.slice().sort((a, b) => a.on.localeCompare(b.on));
    let h = `<h2 style="text-align:center">Records keeping and disposal log</h2>`;
    if (owner) h += `<p><strong>Kept by:</strong> ${esc(owner)}</p>`;
    h += `<p><strong>As of:</strong> ${esc(today)}</p><h3>How long each kind is kept</h3>`;
    const set = KINDS.filter(k => p.years[k.id]);
    h += set.length ? `<ul>${set.map(k => `<li>${esc(k.label)}: ${p.years[k.id]} year${p.years[k.id] === 1 ? "" : "s"}</li>`).join("")}</ul>` : `<p>No periods set; everything is kept.</p>`;
    h += `<h3>Cleared</h3>`;
    h += rows.length ? `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Logged on</th><th>Kind</th><th>Dated through</th><th>How</th><th>Note</th></tr>${rows.map(x => `<tr><td>${esc(x.on)}</td><td>${esc(labelOf(x.kind))}</td><td>${esc(x.through)}</td><td>${esc(HOWS[x.how])}</td><td>${esc(x.note)}</td></tr>`).join("")}</table>` : `<p>Nothing cleared yet.</p>`;
    if (p.hold) h += `<p><strong>Hold on${p.holdNote ? `: ${esc(p.holdNote)}` : ""}.</strong> Nothing is cleared while the hold is on.</p>`;
    h += `<p style="font-size:9pt">The periods above are the keeper's own choices. This log is a record, not advice on how long any law, agency, lender or insurer requires records to be kept.</p>`;
    return h;
  }

  function summaryText(s) {
    if (s.hold.length) return `Hold on: ${s.hold.join(" ")} Nothing is ready to clear.`;
    const parts = s.ready.map(r => `${r.label}: ${r.older} older than ${r.years} years (before ${r.cutoff})`);
    const unset = s.unset.length ? ` No keep period set for ${s.unset.map(labelOf).join(", ")}; those are all kept.` : "";
    return (parts.length ? `Ready to clear: ${parts.join("; ")}.` : "Nothing is past its keep period.") + unset;
  }

  return { KINDS: KINDS.map(k => ({ id: k.id, label: k.label, farm: !!k.farm })), KIND_IDS, HOWS, read, minusYears, holdReasons, status, setYears, setHold, logCleared, removeCleared, logHtml, summaryText };
});
