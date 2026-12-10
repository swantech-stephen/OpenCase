// Time and costs (issue #176): attorney time and case costs (filing fees, service, transcripts, copies), each with a
// date, a description and the receipt as an exhibit; totals, a fee and cost schedule for a fee petition or bill of
// costs, and the recoverable costs as one line in the damages table. Pure logic shared by the browser and the tests;
// the dialog is in open-time-costs.js. Amounts are in cents, as in damages.js.
//   caseData.timeCosts = { rate, entries: [{ id, kind: "time" | "cost", date, who, hours, rate, amount, category, description, receipt }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TimeCosts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v));
  const COST_CATEGORIES = ["Filing fees", "Service of process", "Deposition transcripts", "Copies and printing", "Witness fees", "Expert fees", "Other"];
  const when = d => { const t = Date.parse(d); return Number.isNaN(t) ? Infinity : t; };
  let seq = 0;

  function state(caseData) {
    const s = caseData.timeCosts && typeof caseData.timeCosts === "object" && !Array.isArray(caseData.timeCosts) ? caseData.timeCosts : {};
    s.entries = Array.isArray(s.entries) ? s.entries.filter(e => e && typeof e === "object") : [];
    s.rate = Number(s.rate) || 0;
    caseData.timeCosts = s;
    return s;
  }

  const cents = v => (typeof v === "number" ? Math.round(v) : damages().parseAmount(v) || 0);

  /** Adds an entry; returns it, or { error } */
  function add(caseData, { kind = "time", date = "", who = "", hours = 0, rate, amount, category = "", description = "", receipt = "" } = {}) {
    const s = state(caseData);
    const e = { id: `tc-${Date.now().toString(36)}-${(seq++).toString(36)}`, kind: kind === "cost" ? "cost" : "time", date: str(date), who: str(who).trim(), description: str(description).trim(), receipt: str(receipt) };
    if (e.kind === "time") {
      e.hours = Math.round((Number(hours) || 0) * 10) / 10;
      if (!(e.hours > 0)) return { error: "Enter the hours." };
      e.rate = rate == null || rate === "" ? s.rate : cents(rate);
    } else {
      e.amount = cents(amount);
      if (!e.amount) return { error: "Enter the amount." };
      e.category = COST_CATEGORIES.includes(category) ? category : "Other";
    }
    s.entries.push(e);
    return e;
  }

  function remove(caseData, id) {
    const s = state(caseData);
    s.entries = s.entries.filter(e => e.id !== id);
  }

  /** What an entry comes to, in cents */
  const valueOf = e => (e.kind === "time" ? Math.round((Number(e.hours) || 0) * (Number(e.rate) || 0)) : Number(e.amount) || 0);

  /** Entries in date order */
  function list(caseData) {
    return state(caseData).entries.slice().sort((a, b) => when(a.date) - when(b.date));
  }

  /** { hours, fees, costs, total, costsByCategory: [{ category, amount }] } */
  function totals(caseData) {
    const t = { hours: 0, fees: 0, costs: 0, total: 0, costsByCategory: [] };
    const by = new Map();
    list(caseData).forEach(e => {
      if (e.kind === "time") { t.hours += Number(e.hours) || 0; t.fees += valueOf(e); }
      else { t.costs += valueOf(e); by.set(e.category, (by.get(e.category) || 0) + valueOf(e)); }
    });
    t.hours = Math.round(t.hours * 10) / 10;
    t.total = t.fees + t.costs;
    t.costsByCategory = COST_CATEGORIES.filter(c => by.has(c)).map(c => ({ category: c, amount: by.get(c) }));
    return t;
  }

  /** The fee and cost schedule as CSV */
  function csv(caseData, receiptLabel = () => "") {
    const q = v => `"${str(v).replace(/"/g, '""')}"`;
    const m = v => (v / 100).toFixed(2);
    const rows = [["Date", "Type", "By", "Description", "Category", "Hours", "Rate", "Amount", "Receipt"]];
    list(caseData).forEach(e => rows.push([e.date, e.kind === "time" ? "Time" : "Cost", e.who, e.description, e.category || "", e.kind === "time" ? e.hours : "", e.kind === "time" ? m(e.rate) : "", m(valueOf(e)), receiptLabel(e.receipt)]));
    const t = totals(caseData);
    rows.push([], ["", "", "", "Total fees", "", t.hours, "", m(t.fees), ""], ["", "", "", "Total costs", "", "", "", m(t.costs), ""], ["", "", "", "Total", "", "", "", m(t.total), ""]);
    return rows.map(r => r.map(q).join(",")).join("\r\n");
  }

  /** The schedule as an HTML table: time, then costs by category, then totals ("fees", "costs" or "both") */
  function scheduleHtml(caseData, { include = "both", receiptLabel = () => "" } = {}) {
    const money = damages().money;
    const cell = "border: 1px solid #000; padding: 4pt 6pt; vertical-align: top; text-align: left;";
    const right = `${cell} text-align: right; white-space: nowrap;`;
    const esc = t => str(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const t = totals(caseData);
    const time = list(caseData).filter(e => e.kind === "time");
    const costs = list(caseData).filter(e => e.kind === "cost");
    const parts = [];
    if (include !== "costs" && time.length) parts.push(`<p><strong>Attorney time</strong></p><table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
      <thead><tr>${["Date", "By", "Work done", "Hours", "Rate", "Amount"].map(h => `<th style="${cell}">${h}</th>`).join("")}</tr></thead><tbody>
      ${time.map(e => `<tr><td style="${cell}">${esc(e.date)}</td><td style="${cell}">${esc(e.who)}</td><td style="${cell}">${esc(e.description)}</td><td style="${right}">${e.hours}</td><td style="${right}">${money(e.rate)}</td><td style="${right}">${money(valueOf(e))}</td></tr>`).join("")}
      <tr><td colspan="3" style="${cell} font-weight: bold;">Total fees</td><td style="${right} font-weight: bold;">${t.hours}</td><td style="${cell}"></td><td style="${right} font-weight: bold;">${money(t.fees)}</td></tr></tbody></table>`);
    if (include !== "fees" && costs.length) parts.push(`<p><strong>Costs</strong></p><table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
      <thead><tr>${["Date", "Category", "Item", "Receipt", "Amount"].map(h => `<th style="${cell}">${h}</th>`).join("")}</tr></thead><tbody>
      ${COST_CATEGORIES.flatMap(c => costs.filter(e => e.category === c)).map(e => `<tr><td style="${cell}">${esc(e.date)}</td><td style="${cell}">${esc(e.category)}</td><td style="${cell}">${esc(e.description)}</td><td style="${cell}">${esc(receiptLabel(e.receipt))}</td><td style="${right}">${money(e.amount)}</td></tr>`).join("")}
      <tr><td colspan="4" style="${cell} font-weight: bold;">Total costs</td><td style="${right} font-weight: bold;">${money(t.costs)}</td></tr></tbody></table>`);
    return parts.join("");
  }

  const DAMAGES_MARK = "Recoverable litigation costs (costs schedule)";
  /** Puts the costs total in the damages table as one line, or updates it; removes it when there are no costs */
  function syncDamages(caseData) {
    const D = damages();
    const d = D.state(caseData);
    const amount = totals(caseData).costs;
    const line = d.lines.find(l => l.fromCosts);
    if (!amount) { d.lines = d.lines.filter(l => !l.fromCosts); return null; }
    if (line) { line.amount = amount; return line; }
    const added = D.addLine(caseData, { category: "Out-of-pocket", description: DAMAGES_MARK, amount, cite: "Costs schedule" });
    if (added && !added.error) added.fromCosts = true;
    return added;
  }

  return { COST_CATEGORIES, state, add, remove, list, valueOf, totals, csv, scheduleHtml, syncDamages };
});
