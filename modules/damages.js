// Damages (issue #127): one line per item (category, amount, date, the exhibit page behind it), totals by category,
// simple prejudgment interest, and a schedule for the binder. Pure logic shared by the browser and the tests.
//
//   caseData.damages = { lines: [{ id, category, description, amount, date, cite, proposed }], interest: { rate, from, to } }
//   amount is in cents; date and interest dates are "YYYY-MM-DD"; cite is an exhibit tag's text ("Exhibit 3, Pg 2").
//   A proposed line (from the exhibits' text or the agent) counts only once kept.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Damages = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CATEGORIES = ["Repair and replacement", "Medical expenses", "Lost wages", "Rent and housing", "Out-of-pocket", "Other"];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  function state(caseData) {
    const d = caseData.damages && typeof caseData.damages === "object" && !Array.isArray(caseData.damages) ? caseData.damages : {};
    if (!Array.isArray(d.lines)) d.lines = [];
    if (!d.interest || typeof d.interest !== "object") d.interest = { rate: 0, from: "", to: "" };
    caseData.damages = d;
    return d;
  }

  /** "$1,234.56", "1234.5", "USD 1,200" -> cents, or null */
  function parseAmount(text) {
    const m = /-?\d[\d,]*(?:\.\d{1,2})?|-?\.\d{1,2}/.exec(str(text).replace(/\s/g, ""));
    if (!m) return null;
    const n = Number(m[0].replace(/,/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }

  const money = cents => `${cents < 0 ? "-" : ""}$${(Math.abs(Number(cents) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const isoDay = v => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : "");
  const dayMs = iso => Date.parse(`${iso}T00:00:00Z`);

  let seq = 0;
  const newId = () => `dmg-${Date.now().toString(36)}-${(seq++).toString(36)}`;

  /** Adds a line; returns it, or { error } */
  function addLine(caseData, { category, description, amount, date, cite, proposed = false } = {}) {
    const cents = typeof amount === "number" ? Math.round(amount) : parseAmount(amount);
    if (cents == null || cents === 0) return { error: "The amount is missing or zero." };
    const line = {
      id: newId(),
      category: CATEGORIES.includes(category) ? category : "Other",
      description: str(description).replace(/\s+/g, " ").trim().slice(0, 300),
      amount: cents,
      date: isoDay(date),
      cite: str(cite).replace(/^#\[|\]$/g, "").trim().slice(0, 80),
      proposed: Boolean(proposed)
    };
    state(caseData).lines.push(line);
    return line;
  }

  /** Kept lines only */
  function kept(caseData) {
    return state(caseData).lines.filter(l => !l.proposed);
  }

  /**
   * Simple (not compound) interest on each kept line from its own date, or the interest start date when later or the
   * line has none, to the end date (today when blank). Rate is a yearly percentage.
   */
  function interestOn(line, interest, today) {
    const rate = Number(interest && interest.rate) || 0;
    if (rate <= 0) return 0;
    const fromSetting = isoDay(interest.from);
    const from = [isoDay(line.date), fromSetting].filter(Boolean).sort().pop();
    if (!from) return 0;
    const to = isoDay(interest.to) || isoDay(today) || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const days = Math.max(0, Math.round((dayMs(to) - dayMs(from)) / DAY_MS));
    return Math.round(line.amount * (rate / 100) * (days / 365));
  }

  /** { byCategory: [{ category, amount }], principal, interest, total } over kept lines */
  function totals(caseData, today) {
    const d = state(caseData);
    const by = new Map();
    let principal = 0, interest = 0;
    kept(caseData).forEach(l => {
      by.set(l.category, (by.get(l.category) || 0) + l.amount);
      principal += l.amount;
      interest += interestOn(l, d.interest, today);
    });
    const byCategory = CATEGORIES.filter(c => by.has(c)).map(c => ({ category: c, amount: by.get(c) }));
    return { byCategory, principal, interest, total: principal + interest };
  }

  /**
   * Amounts in an exhibit's page text that look like money owed or paid ("$1,200.00", "Total: 845.10"), as proposed
   * lines: [{ amount, description, cite }], at most `max`. The description is the text around the amount.
   */
  function findAmounts(pages, label, { max = 10 } = {}) {
    const out = [];
    (pages || []).forEach((text, p) => {
      const t = str(text);
      const re = /(?:\$\s?\d[\d,]*(?:\.\d{2})?|\b(?:total|amount due|balance|paid|invoice total)\b[^\d$\n]{0,20}\d[\d,]*\.\d{2})/gi;
      let m;
      while ((m = re.exec(t)) && out.length < max) {
        const amount = parseAmount(m[0].replace(/^[^\d$-]*/, ""));
        if (!amount || amount < 100) continue; // under $1 is noise
        const start = Math.max(0, m.index - 60), end = Math.min(t.length, m.index + m[0].length + 40);
        const around = t.slice(start, end).replace(/\s+/g, " ").trim();
        if (out.some(o => o.amount === amount && o.cite === `${label}, Pg ${p + 1}`)) continue;
        out.push({ amount, description: around, cite: `${label}, Pg ${p + 1}` });
      }
    });
    // The largest amount on a page is usually the total; list those first
    return out.sort((a, b) => b.amount - a.amount);
  }

  /** The schedule as an HTML table (for the binder and documents) */
  function scheduleHtml(caseData, { today } = {}) {
    const d = state(caseData);
    const lines = kept(caseData);
    if (!lines.length) return "";
    const t = totals(caseData, today);
    const cell = "border: 1px solid #000; padding: 4pt 6pt; vertical-align: top; text-align: left;";
    const right = `${cell} text-align: right; white-space: nowrap;`;
    const rows = CATEGORIES.flatMap(c => lines.filter(l => l.category === c).map(l => `<tr><td style="${cell}">${esc(l.category)}</td><td style="${cell}">${esc(l.description)}</td><td style="${cell}">${esc(l.date)}</td><td style="${cell}">${esc(l.cite)}</td><td style="${right}">${money(l.amount)}</td></tr>`)).join("");
    const sub = t.byCategory.map(c => `<tr><td colspan="4" style="${cell}">Subtotal: ${esc(c.category)}</td><td style="${right}">${money(c.amount)}</td></tr>`).join("");
    const rate = Number(d.interest.rate) || 0;
    const interestRow = rate > 0 ? `<tr><td colspan="4" style="${cell}">Prejudgment interest at ${rate}% a year, simple, from each item's date${d.interest.from ? ` (or ${esc(d.interest.from)}, if later)` : ""} to ${esc(d.interest.to || "today")}</td><td style="${right}">${money(t.interest)}</td></tr>` : "";
    return `<table data-damages-schedule style="width: 100%; border-collapse: collapse; font-size: 10pt; line-height: 1.3;">
      <thead><tr>${["Category", "Item", "Date", "Supported by", "Amount"].map(h => `<th style="${cell}">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows}${sub}<tr><td colspan="4" style="${cell} font-weight: bold;">Total damages</td><td style="${right} font-weight: bold;">${money(t.principal)}</td></tr>${interestRow}${rate > 0 ? `<tr><td colspan="4" style="${cell} font-weight: bold;">Total with interest</td><td style="${right} font-weight: bold;">${money(t.total)}</td></tr>` : ""}</tbody>
    </table>`;
  }

  /** A prayer-for-relief line for the total, or "" when there are no kept lines */
  function prayerText(caseData, today) {
    const t = totals(caseData, today);
    if (!t.principal) return "";
    return `Special damages in the amount of ${money(t.principal)}, as itemized in the damages schedule${(Number(state(caseData).interest.rate) || 0) > 0 ? ", together with prejudgment interest" : ""}`;
  }
  const PRAYER_PREFIX = "Special damages in the amount of ";

  return { CATEGORIES, state, parseAmount, money, addLine, kept, interestOn, totals, findAmounts, scheduleHtml, prayerText, PRAYER_PREFIX };
});
