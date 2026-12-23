// Unpaid wages and overtime (#781). A week-by-week log of hours, the rate and what was paid; works out straight time at
// no less than the minimum wage, overtime at 1.5 times the regular rate for hours over 40 in a workweek (29 U.S.C.
// § 207), the shortfall each week and in all, which weeks fall outside the Fair Labor Standards Act's 2-year limit
// (3 if willful, 29 U.S.C. § 255), and the equal amount of liquidated damages that may be added (§ 216(b)). Drafts a
// demand letter and a table for Damages. Kept as:
//
//   caseData.wageClaim = { employer, rate, stateMinimum, filedOn, willful, damagesLineId,
//                          weeks: [{ id, weekOf, hours, paid, rate? }] }      rate/paid in cents, hours as a number
//
// Pure logic with no DOM code, shared by the browser (window.WageClaim) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WageClaim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(Math.round(Number(c) || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const truthy = v => v === true || v === "true" || v === "on";

  const FEDERAL_MINIMUM = 725;   // $7.25 an hour, in cents
  const OVERTIME_AFTER = 40;
  const LIMIT_YEARS = 2, WILLFUL_YEARS = 3;

  /** "$15.50", "15.5", "1,200" -> cents, or null */
  function cents(v) {
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
    const m = /-?\d[\d,]*(?:\.\d+)?|-?\.\d+/.exec(str(v).replace(/\s/g, ""));
    if (!m) return null;
    const n = Number(m[0].replace(/,/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  const hours = v => { const n = Number(str(v).replace(/[^\d.]/g, "")); return str(v) && Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };

  function state(caseData) {
    const s = caseData.wageClaim && typeof caseData.wageClaim === "object" && !Array.isArray(caseData.wageClaim) ? caseData.wageClaim : {};
    if (!Array.isArray(s.weeks)) s.weeks = [];
    caseData.wageClaim = s;
    return s;
  }
  const read = caseData => { const s = (caseData && caseData.wageClaim) || {}; return { ...s, weeks: Array.isArray(s.weeks) ? s.weeks : [] }; };

  function set(caseData, fields = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const s = state(caseData);
    if ("employer" in fields) s.employer = str(fields.employer).slice(0, 200);
    for (const k of ["rate", "stateMinimum"]) {
      if (!(k in fields)) continue;
      if (!str(fields[k])) { s[k] = 0; continue; }
      const c = cents(fields[k]);
      if (c == null || c < 0) return { error: `${k === "rate" ? "The hourly rate" : "The state minimum wage"} should be an amount like 15.50.` };
      s[k] = c;
    }
    if ("filedOn" in fields) { const v = str(fields.filedOn); if (v && !ISO.test(v)) return { error: "filedOn must be a date (YYYY-MM-DD)." }; s.filedOn = v; }
    if ("willful" in fields) s.willful = truthy(fields.willful);
    return { state: s };
  }

  /** Adds or replaces the week starting weekOf */
  function addWeek(caseData, { weekOf, hours: h, paid, rate } = {}) {
    if (!ISO.test(str(weekOf))) return { error: "Which week? Give the date it started (YYYY-MM-DD)." };
    const hrs = hours(h);
    if (hrs == null || hrs < 0 || hrs > 168) return { error: "Hours worked should be a number from 0 to 168." };
    const p = str(paid) ? cents(paid) : 0;
    if (p == null || p < 0) return { error: "What was paid should be an amount like 600 or $612.50." };
    const r = str(rate) ? cents(rate) : null;
    if (str(rate) && (r == null || r <= 0)) return { error: "The rate should be an amount like 15.50." };
    const s = state(caseData);
    const existing = s.weeks.find(w => w.weekOf === str(weekOf));
    const week = { id: existing ? existing.id : `W${s.weeks.reduce((m, w) => Math.max(m, Number(String(w.id).slice(1)) || 0), 0) + 1}`, weekOf: str(weekOf), hours: hrs, paid: p };
    if (r) week.rate = r;
    s.weeks = s.weeks.filter(w => w.weekOf !== week.weekOf).concat(week).sort((a, b) => a.weekOf.localeCompare(b.weekOf));
    return { week, replaced: !!existing };
  }
  function removeWeek(caseData, id) {
    const s = state(caseData), n = s.weeks.length;
    s.weeks = s.weeks.filter(w => w.id !== id);
    return s.weeks.length < n;
  }

  /** Pasted rows "2026-03-02, 48, 600[, 15]" (tabs, commas or spaces); returns { added, errors } */
  function importRows(caseData, text) {
    const added = [], errors = [];
    str(text).split(/\r?\n/).forEach((line, i) => {
      const t = line.trim();
      if (!t || /^week|^date/i.test(t)) return;
      const parts = t.split(/\s*[,\t;]\s*|\s{2,}/).filter(Boolean);
      const r = addWeek(caseData, { weekOf: parts[0], hours: parts[1], paid: parts[2], rate: parts[3] });
      if (r.error) errors.push(`Line ${i + 1}: ${r.error}`); else added.push(r.week.id);
    });
    return { added, errors };
  }

  const minimumWage = s => Math.max(FEDERAL_MINIMUM, Number(s.stateMinimum) || 0);
  const lookbackStart = (s, today) => {
    const from = ISO.test(str(s.filedOn)) ? s.filedOn : today;
    const [y, m, d] = from.split("-").map(Number);
    return new Date(Date.UTC(y - (s.willful ? WILLFUL_YEARS : LIMIT_YEARS), m - 1, d)).toISOString().slice(0, 10);
  };

  /** Each week worked out: [{ ...week, rate, regular, overtimeHours, owed, short, inTime }] in cents */
  function weeks(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), min = minimumWage(s), start = lookbackStart(s, today);
    return s.weeks.map(w => {
      const rate = Number(w.rate || s.rate) || 0, regular = Math.max(rate, min);
      const straight = Math.min(w.hours, OVERTIME_AFTER), overtimeHours = Math.max(0, Math.round((w.hours - OVERTIME_AFTER) * 100) / 100);
      const owed = Math.round(straight * regular + overtimeHours * regular * 1.5);
      return { ...w, rate, regular, belowMinimum: rate > 0 && rate < min, overtimeHours, owed, short: Math.max(0, owed - (Number(w.paid) || 0)), inTime: w.weekOf >= start };
    });
  }

  function totals(caseData, opts = {}) {
    const list = weeks(caseData, opts), inTime = list.filter(w => w.inTime);
    const sum = (arr, k) => arr.reduce((t, w) => t + (Number(w[k]) || 0), 0);
    const unpaid = sum(inTime, "short");
    return { weeks: list.length, overtimeHours: Math.round(sum(list, "overtimeHours") * 100) / 100, owed: sum(inTime, "owed"), paid: sum(inTime, "paid"), unpaid, liquidated: unpaid, withLiquidated: unpaid * 2, outside: sum(list.filter(w => !w.inTime), "short"), outsideWeeks: list.filter(w => !w.inTime && w.short > 0).length };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), t = totals(caseData, { today }), list = weeks(caseData, { today }), out = [];
    if (!s.weeks.length) return ["Add each week: the date it started, the hours you worked, and what you were paid. Pay stubs, texts about your schedule and your own notes all help."];
    if (!s.rate && list.some(w => !w.rate)) out.push("Enter your hourly rate (or a rate for each week) so the shortfall can be worked out.");
    if (list.some(w => w.belowMinimum)) out.push(`Some weeks were paid below the minimum wage of ${money(minimumWage(s))} an hour; they're figured at the minimum.${s.stateMinimum ? "" : " Your state's or city's minimum may be higher: enter it."}`);
    if (t.outsideWeeks) out.push(`${t.outsideWeeks} week${t.outsideWeeks === 1 ? "" : "s"} (${money(t.outside)}) fall before ${longDate(lookbackStart(s, today))}, outside the federal ${s.willful ? 3 : 2}-year limit${s.filedOn ? "" : " counted back from today; it stops when you file"}. State law may allow more time.`);
    if (t.unpaid > 0) out.push(`Under the Fair Labor Standards Act a court may add an equal amount (${money(t.liquidated)}) as liquidated damages unless the employer shows it acted in good faith, plus costs and attorney's fees if you have a lawyer.`);
    out.push("Overtime applies to most hourly workers, but some jobs are exempt (certain salaried managers and professionals, some farm and seasonal work). Being paid 'salary' or called a contractor doesn't by itself make you exempt.");
    return out;
  }

  const RECORDS = ["Time cards, clock-in and clock-out records, and any time-keeping app data", "Pay stubs and payroll records showing hours, rate and deductions", "Work schedules and shift assignments", "Your personnel file, including your job title, duties and pay rate", "Any policy on overtime, breaks, meal periods and off-the-clock work"];

  function tableHtml(caseData, opts = {}) {
    const cell = "border: 1px solid #000; padding: 3px 6px;", r = `${cell} text-align: right;`;
    const list = weeks(caseData, opts), t = totals(caseData, opts);
    return `<table style="width: 100%; border-collapse: collapse; font-size: 10.5pt;"><tr><th style="${cell}">Week of</th><th style="${cell}">Hours</th><th style="${cell}">Overtime hours</th><th style="${cell}">Rate</th><th style="${cell}">Owed</th><th style="${cell}">Paid</th><th style="${cell}">Unpaid</th></tr>${list.map(w => `<tr${w.inTime ? "" : ' style="color: #666;"'}><td style="${cell}">${esc(longDate(w.weekOf))}${w.inTime ? "" : " *"}</td><td style="${r}">${w.hours}</td><td style="${r}">${w.overtimeHours}</td><td style="${r}">${money(w.regular)}</td><td style="${r}">${money(w.owed)}</td><td style="${r}">${money(w.paid)}</td><td style="${r}">${money(w.short)}</td></tr>`).join("")}<tr><td style="${cell}" colspan="6"><strong>Unpaid wages within the time limit</strong></td><td style="${r}"><strong>${money(t.unpaid)}</strong></td></tr></table>${t.outsideWeeks ? `<p style="font-size: 10pt;">* Outside the federal time limit; not counted in the total.</p>` : ""}`;
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), t = totals(caseData, { today });
    const p = x => `<p>${x}</p>`;
    return [
      p(esc(longDate(today))), p(`To: ${esc(s.employer || "[employer]")}`), p("<strong>Re: Unpaid wages and overtime</strong>"),
      p(`I worked for ${esc(s.employer || "you")} and was not paid all the wages I earned. By my records, for the weeks below I am owed ${money(t.unpaid)} in unpaid wages${t.overtimeHours ? `, including overtime for ${t.overtimeHours} hours worked over 40 in a week at one and a half times my regular rate` : ""}.`),
      tableHtml(caseData, { today }),
      p(`Please pay ${money(t.unpaid)} within 14 days of this letter. Please also send me copies of my time records and pay records for this period.`),
      p("If this is not resolved, I intend to pursue my claim, which under the Fair Labor Standards Act may include an equal amount in liquidated damages and costs."),
      p(`Sincerely,<br><br>${esc(name || "[your name]")}`)
    ].join("");
  }

  return { FEDERAL_MINIMUM, OVERTIME_AFTER, RECORDS, cents, money, state, read, set, addWeek, removeWeek, importRows, minimumWage, lookbackStart, weeks, totals, warnings, tableHtml, demandHtml };
});
