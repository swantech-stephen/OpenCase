// Missing papers (#1228): papers that come on a schedule (pay stubs, utility bills, loan statements) are only as strong
// as their gaps. For each series already read it works out how often the papers come (from the shortest gap between
// them, or as the person sets it), lays the periods from the first paper to the last, and lists the periods with no
// paper. A paper that came a few days late still fills its period: for weekly and every-two-weeks papers each period
// takes the nearest paper within half a period, and for monthly ones a month with two papers lends one to an empty
// month next to it. The person can mark a period "not missing" (the job hadn't started, no bill that month).
// letterHtml drafts a plain letter asking for the missing ones; nothing is sent. Pure logic: shared with Node tests.
//   caseData.missingPapers = { cadence: { [seriesKey]: "weekly"|"biweekly"|"monthly"|"quarterly" }, notMissing: { [seriesKey]: [periodKey] } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MissingPapers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const str = v => (v == null ? "" : String(v)).trim();
  const arr = v => (Array.isArray(v) ? v : []);
  const DAY = 86400000;
  const iso = v => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : "");
  const t = d => Date.parse(`${d}T00:00:00Z`);
  const addDays = (d, n) => new Date(t(d) + n * DAY).toISOString().slice(0, 10);
  const month = d => d.slice(0, 7);
  const nextMonth = (m, n = 1) => { const [y, mo] = m.split("-").map(Number); const k = y * 12 + (mo - 1) + n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`; };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthName = m => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  const dayName = d => `${MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3)} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
  const keyOf = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

  const CADENCES = { weekly: { label: "Every week", days: 7 }, biweekly: { label: "Every two weeks", days: 14 }, monthly: { label: "Every month", months: 1 }, quarterly: { label: "Every three months", months: 3 } };

  /** How often papers come, from the shortest gap between two of them (a missing paper only makes gaps longer) */
  function cadence(dates) {
    const ds = [...new Set(arr(dates).map(iso).filter(Boolean))].sort();
    if (ds.length < 2) return "";
    let min = Infinity;
    for (let i = 1; i < ds.length; i++) min = Math.min(min, (t(ds[i]) - t(ds[i - 1])) / DAY);
    return min <= 10 ? "weekly" : min <= 20 ? "biweekly" : min <= 50 ? "monthly" : min <= 120 ? "quarterly" : "";
  }

  /**
   * The periods from the first paper to the last, each with its paper or none:
   * [{ key, label, from, to, papers: [paper], late }] (late: the paper filling it came from next to it)
   */
  function periods(papers, how) {
    const ps = arr(papers).filter(p => iso(p.date)).slice().sort((a, b) => iso(a.date).localeCompare(iso(b.date)));
    const c = CADENCES[how];
    if (!c || ps.length < 1) return [];
    const out = [];
    if (c.days) {
      const first = iso(ps[0].date), last = iso(ps[ps.length - 1].date), half = Math.floor(c.days / 2);
      const used = new Set();
      for (let d = first; d <= addDays(last, half); d = addDays(d, c.days)) {
        let best = -1, bestGap = Infinity;
        ps.forEach((p, i) => { const g = Math.abs(t(iso(p.date)) - t(d)) / DAY; if (!used.has(i) && g <= half && g < bestGap) { best = i; bestGap = g; } });
        if (best >= 0) used.add(best);
        out.push({ key: d, label: `Around ${dayName(d)}`, from: addDays(d, -half), to: addDays(d, c.days - half - 1), papers: best >= 0 ? [ps[best]] : [], late: best >= 0 && bestGap > 0 && bestGap > 2 });
      }
      return out;
    }
    const by = new Map();
    for (const p of ps) { const m = month(iso(p.date)); if (!by.has(m)) by.set(m, []); by.get(m).push(p); }
    const first = month(iso(ps[0].date)), last = month(iso(ps[ps.length - 1].date));
    for (let m = first; m <= last; m = nextMonth(m, c.months)) {
      const got = c.months === 1 ? (by.get(m) || []).slice() : [0, 1, 2].flatMap(k => by.get(nextMonth(m, k)) || []);
      out.push({ key: m, label: c.months === 1 ? monthName(m) : `${monthName(m)} to ${monthName(nextMonth(m, 2))}`, from: `${m}-01`, to: addDays(`${nextMonth(m, c.months)}-01`, -1), papers: got, late: false });
    }
    // A month with two papers lends one to an empty month next to it (a bill that came late or early)
    if (c.months === 1) out.forEach((p, i) => {
      if (p.papers.length) return;
      for (const j of [i + 1, i - 1]) {
        const n = out[j];
        if (n && n.papers.length > 1) { p.papers.push(j > i ? n.papers.shift() : n.papers.pop()); p.late = true; return; }
      }
    });
    return out;
  }

  const prefs = caseData => (caseData && caseData.missingPapers && typeof caseData.missingPapers === "object" ? caseData.missingPapers : {});

  /** The series SuperSuit has read: [{ key, kind, label, who, noun, papers: [{ date, cite, exhibitUid }] }] */
  function seriesOf(caseData) {
    const out = new Map();
    const put = (kind, name, noun, who, p) => {
      const key = `${kind}:${keyOf(name)}`;
      if (!out.has(key)) out.set(key, { key, kind, label: name, who, noun, papers: [] });
      if (iso(p.date)) out.get(key).papers.push(p);
    };
    const stubs = caseData && caseData.payStubs && Array.isArray(caseData.payStubs.stubs) ? caseData.payStubs.stubs : [];
    for (const s of stubs) put("paystub", `Pay stubs${str(s.employer) ? `: ${str(s.employer)}` : ""}`, "pay stubs", str(s.employer), { date: iso(s.payDate) || iso(s.periodEnd), cite: str(s.cite || s.exhibitId || ""), exhibitUid: s.exhibitUid || "" });
    for (const b of arr(caseData && caseData.utilityBills)) {
      const f = b.fields || {}, name = [str(f.provider), str(f.service)].filter(Boolean).join(", ");
      put("utility", `Bills${name ? `: ${name}` : ""}`, "bills", str(f.provider), { date: iso(f.statementDate) || iso(f.periodTo) || iso(f.dueDate), cite: str(b.cite), exhibitUid: b.exhibitUid || "" });
    }
    const loans = arr(caseData && caseData.loans);
    for (const s of arr(caseData && caseData.loanStatements)) {
      const f = s.fields || {}, loan = loans.find(l => l.id === s.loanId), lender = loan ? str(loan.lender) : "";
      put("loanstatement", `Loan statements${lender ? `: ${lender}` : s.loanId ? `: ${s.loanId}` : ""}`, "statements", lender, { date: iso(f.statementDate) || iso(f.dueDate), cite: str(s.cite), exhibitUid: s.exhibitUid || "" });
    }
    return [...out.values()];
  }

  /** Every series with its periods and gaps: [{ ...series, cadence, set (chosen by the person), periods, gaps }] */
  function all(caseData) {
    const p = prefs(caseData);
    return seriesOf(caseData).map(s => {
      const set = p.cadence && CADENCES[p.cadence[s.key]] ? p.cadence[s.key] : "";
      const how = set || cadence(s.papers.map(x => x.date));
      const notMissing = new Set(arr(p.notMissing && p.notMissing[s.key]));
      const ps = periods(s.papers, how).map(x => ({ ...x, notMissing: !x.papers.length && notMissing.has(x.key) }));
      return { ...s, cadence: how, set: !!set, periods: ps, gaps: ps.filter(x => !x.papers.length && !x.notMissing) };
    });
  }

  function setCadence(caseData, key, how) {
    if (how && !CADENCES[how]) return { error: `Unknown schedule ${how}.` };
    const p = caseData.missingPapers = prefs(caseData);
    p.cadence = p.cadence || {};
    if (how) p.cadence[key] = how; else delete p.cadence[key];
    return { ok: true };
  }
  /** Marks a period not missing (or missing again) */
  function setNotMissing(caseData, key, periodKey, on = true) {
    const p = caseData.missingPapers = prefs(caseData);
    p.notMissing = p.notMissing || {};
    const list = new Set(arr(p.notMissing[key]));
    if (on) list.add(periodKey); else list.delete(periodKey);
    p.notMissing[key] = [...list];
    return { ok: true };
  }

  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  /** A plain letter asking for copies of the missing periods: { title, html } or { error } */
  function letterHtml(series, { name = "", address = "", account = "", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const gaps = arr(series && series.gaps);
    if (!gaps.length) return { error: "Nothing is missing in this series." };
    const who = str(series.who) || "To whom it may concern";
    const what = series.noun || "papers";
    const html = `<p>${esc(dayName(today))}</p>
<p>${esc(who)}</p>
<p>Re: Copies of ${esc(what)}${account ? `, account ending ${esc(account)}` : ""}</p>
<p>${series.who ? `Dear ${esc(who)}:` : "Hello:"}</p>
<p>I am keeping a full set of my ${esc(what)} and I am missing copies for these periods:</p>
<ul>${gaps.map(g => `<li>${esc(g.label)}${CADENCES[series.cadence] && CADENCES[series.cadence].days ? ` (${esc(dayName(g.from))} to ${esc(dayName(g.to))})` : ""}</li>`).join("")}</ul>
<p>Please send me a copy of each${address ? ` at ${esc(address)}` : ""}, or let me know in writing if none was issued for a period. Thank you.</p>
<p>${name ? esc(name) : "[Your name]"}</p>`;
    return { title: `Request for missing ${what}${series.who ? `: ${series.who}` : ""}`, html };
  }

  return { CADENCES, cadence, periods, seriesOf, all, setCadence, setNotMissing, letterHtml, monthName };
});
