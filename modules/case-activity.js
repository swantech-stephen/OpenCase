// Keep the case alive (issue #672): cases can be dismissed when nothing happens. In Georgia a case with no written
// order for five years is automatically dismissed (O.C.G.A. § 9-2-60(b)); courts everywhere can dismiss for want of
// prosecution (Fed. R. Civ. P. 41(b), local rules). After a dismissal without prejudice, Georgia's renewal statute
// allows refiling within the limitations period or six months after the dismissal, whichever is later (§ 9-2-61(a)).
// Reads the case's own record (procedural history, rulings) for the last order and the last activity, warns, suggests
// the next step, and tracks the renewal window. Pure logic shared with the tests.
//
//   caseData.caseActivity = { dismissedOn, withPrejudice, limitationsEnd, quietDays }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseActivity = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const history = () => (isNode ? require("./procedural-history") : self.ProceduralHistory);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  /** Adds months, keeping the day or using the month's last day (Aug 31 + 6 months = Feb 28) */
  function addMonths(d, n) {
    const [y, m, day] = d.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(day, last));
    return t.toISOString().slice(0, 10);
  }
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const RULES = {
    GA: { dormantYears: 5, dormant: "O.C.G.A. § 9-2-60(b)", renewalMonths: 6, renewal: "O.C.G.A. § 9-2-61(a)", prosecution: "O.C.G.A. § 9-11-41(b)" },
    US: { dormantYears: 0, dormant: "", renewalMonths: 0, renewal: "", prosecution: "Fed. R. Civ. P. 41(b)" }
  };
  const law = l => RULES[str(l).toUpperCase()] || { ...RULES.US, prosecution: "your court's rule on dismissal for want of prosecution" };
  const QUIET_DAYS = 120;
  const ORDER = /\b(order|judgment|ruling|decree)\b/i;

  // Reading never adds caseActivity to the case (rendering must leave it exactly as it was); only set() creates it.
  function state(caseData) {
    return caseData.caseActivity && typeof caseData.caseActivity === "object" ? caseData.caseActivity : {};
  }
  function set(caseData, fields = {}) {
    if (!caseData.caseActivity || typeof caseData.caseActivity !== "object") caseData.caseActivity = {};
    const s = caseData.caseActivity;
    for (const k of ["dismissedOn", "limitationsEnd"]) if (k in fields) s[k] = iso(fields[k]);
    if ("withPrejudice" in fields) s.withPrejudice = fields.withPrejudice === true || fields.withPrejudice === "true" || fields.withPrejudice === "on";
    if ("quietDays" in fields) { const n = Math.round(Number(fields.quietDays)); s.quietDays = n >= 30 && n <= 1000 ? n : 0; }
    return s;
  }

  /** The record's dated steps, from the procedural history and the rulings */
  function record(caseData, today = todayIso()) {
    const ph = history();
    const steps = ph ? ph.steps(caseData, { today }).map(s => ({ date: s.date, text: s.text, order: ORDER.test(s.text) })) : [];
    const rulings = (Array.isArray(caseData.rulings) ? caseData.rulings : []).filter(r => r && iso(r.enteredOn) && r.enteredOn <= today)
      .map(r => ({ date: r.enteredOn, text: str(r.title) || "Order", order: true }));
    return [...steps, ...rulings].sort((a, b) => a.date.localeCompare(b.date));
  }
  const last = (items, pick = () => true) => items.filter(pick).reduce((m, s) => (s.date > m.date ? s : m), { date: "", text: "" });

  /** { filedOn, lastOrder, lastActivity, quietFor, dormantOn, renewalBy, warnings } */
  function status(caseData, { law: l = "US", today = todayIso() } = {}) {
    const r = law(l), s = state(caseData), rec = record(caseData, today);
    const filedOn = rec.length ? rec[0].date : "";
    const lastOrder = last(rec, x => x.order), lastActivity = last(rec);
    const quietFor = lastActivity.date ? daysBetween(lastActivity.date, today) : 0;
    const from = lastOrder.date || filedOn;
    const dormantOn = r.dormantYears && from && !s.dismissedOn ? addMonths(from, 12 * r.dormantYears) : "";
    let renewalBy = "";
    if (s.dismissedOn && !s.withPrejudice && r.renewalMonths) {
      renewalBy = addMonths(s.dismissedOn, r.renewalMonths);
      if (s.limitationsEnd && s.limitationsEnd > renewalBy) renewalBy = s.limitationsEnd;
    }
    const warnings = [];
    if (s.dismissedOn) {
      if (s.withPrejudice) warnings.push("The case was dismissed with prejudice; it can't be refiled. Ask about an appeal or a motion to set aside the dismissal.");
      else if (renewalBy) warnings.push(today <= renewalBy ? `Dismissed ${long(s.dismissedOn)} without prejudice: a renewed case can be filed through ${long(renewalBy)} (${r.renewal}).` : `The renewal window ended ${long(renewalBy)} (${r.renewal}).`);
      else warnings.push(`Dismissed ${long(s.dismissedOn)} without prejudice. Check whether the limitations period still allows refiling.`);
    } else {
      if (dormantOn) {
        const left = daysBetween(today, dormantOn);
        if (left <= 365) warnings.push(`${left < 0 ? "Past" : `${left} days to`} ${long(dormantOn)}: five years with no written order since ${long(from)} means automatic dismissal (${r.dormant}). Get a written order entered before then.`);
      }
      const quiet = s.quietDays || QUIET_DAYS;
      if (lastActivity.date && quietFor >= quiet) warnings.push(`Nothing on the record for ${quietFor} days (since ${long(lastActivity.date)}). Courts can dismiss an inactive case for want of prosecution (${r.prosecution}).`);
      if (!rec.length) warnings.push("The case's record is empty: add the filings and orders (docket, e-filings, rulings) so the dates can be checked.");
    }
    return { rules: r, filedOn, lastOrder, lastActivity, quietFor, dormantOn, renewalBy, warnings };
  }

  /** Suggested next steps to move the case, from what the case holds */
  function nextSteps(caseData) {
    const out = [];
    const rulings = Array.isArray(caseData.rulings) ? caseData.rulings : [];
    const service = Array.isArray(caseData.service) ? caseData.service : [];
    if (!service.some(x => x && x.direction !== "on-us")) out.push({ id: "serve", text: "Make sure every defendant was served, and file proof of service." });
    out.push({ id: "conference", text: "Ask the court for a scheduling or status conference (a request in writing creates a record of activity)." });
    out.push({ id: "status", text: "File a status report saying where the case stands and what you plan to do next." });
    const pending = (Array.isArray(caseData.drafts) ? caseData.drafts : []).filter(d => d && /motion/i.test(str(d.type) + str(d.title)) && !d.filedOn).slice(0, 3);
    pending.forEach(d => out.push({ id: `motion-${str(d.id || d.title)}`, text: `A drafted motion isn't filed yet: ${str(d.title)}. File it and ask for a hearing, or a ruling on the papers.` }));
    if (!rulings.some(r => r && r.kind === "order")) out.push({ id: "order", text: "Ask for a written order on something pending (a scheduling order counts); in Georgia it restarts the five years." });
    return out;
  }

  /** A status report with a request for a conference */
  function statusReportHtml(caseData, { law: l = "US", role = "Plaintiff", today = todayIso(), plans = "" } = {}) {
    const st = status(caseData, { law: l, today });
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const rec = record(caseData, today).slice(-6);
    return [
      p(`${esc(role)} files this status report to inform the Court of the status of this case and to ask that it be set for a status or scheduling conference.`),
      p(`${st.filedOn ? `This action was filed on ${esc(long(st.filedOn))}. ` : ""}${st.lastOrder.date ? `The most recent order was entered on ${esc(long(st.lastOrder.date))}. ` : ""}${esc(role)} intends to prosecute this action to its conclusion.`),
      ...(rec.length ? [p("Recent activity:"), ...rec.map(s => `<p style="margin: 0 0 0 1in;">${esc(long(s.date))}: ${esc(s.text)}</p>`)] : []),
      p(esc(plans) || "[Say what you plan to do next and when: discovery, motions, mediation, trial.]"),
      p(`${esc(role)} respectfully asks the Court to set a status or scheduling conference and enter a scheduling order.`)
    ].join("");
  }

  /** The renewal paragraph to open a renewed complaint (Georgia § 9-2-61) */
  function renewalHtml(caseData, { originalCase = "", court = "" } = {}) {
    const s = state(caseData);
    return `<p style="text-indent: 0.5in; margin: 0;">This is a renewal action under O.C.G.A. § 9-2-61. The original action${originalCase ? `, ${esc(originalCase)},` : ""} was filed in ${esc(court) || "[the court]"} and was dismissed without prejudice on ${esc(long(s.dismissedOn) || "[date]")}. The original action was a valid action, not void, and this renewed action is filed within the time allowed by § 9-2-61(a). The costs of the original action have been paid.</p>`;
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso() } = {}) {
    const st = status(caseData, { law: l, today }), out = [];
    if (st.dormantOn && st.dormantOn >= today && daysBetween(today, st.dormantOn) <= 365) out.push({ id: "dormant-case", type: "event", kind: "dormant", title: "Five years with no written order: automatic dismissal", due: st.dormantOn,
      rule: st.rules.dormant, steps: ["Get a written order entered before this date (a scheduling order counts)."], servedOn: st.lastOrder.date || st.filedOn, method: "", count: 1, done: false });
    if (st.renewalBy && st.renewalBy >= today) out.push({ id: "renewal-window", type: "event", kind: "renewal", title: "Last day to file a renewed case", due: st.renewalBy,
      rule: st.rules.renewal, steps: ["Pay the costs of the dismissed case.", "File the renewed complaint with the renewal paragraph."], servedOn: state(caseData).dismissedOn, method: "", count: 1, done: false });
    return out;
  }

  return { RULES, QUIET_DAYS, addMonths, state, set, record, status, nextSteps, statusReportHtml, renewalHtml, deadlineEntries };
});
