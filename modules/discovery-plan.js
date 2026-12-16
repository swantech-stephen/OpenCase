// Discovery plan and Rule 26(f) report (issue #482): the parties confer, then file a plan for discovery. Drafted
// from the case: the claims, the discovery still needed (proof-chart elements with no support or in dispute),
// proposed dates counted from the conference, electronically stored information and privilege handling. The
// conference is logged in correspondence; once the court enters its order the dates go on the calendar.
// General information about what the rule asks for, never advice. Pure logic shared by the browser and the tests;
// the screen is open-discovery-plan.js.
//
//   caseData.discoveryPlan = { conference, with, method, months, dates: { [id]: "YYYY-MM-DD" }, esi, privilege, limits, notes, logged }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DiscoveryPlan = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const TODO = t => `[To complete: ${t}]`;

  // The dates a plan proposes, counted from the conference (or the close of discovery). `rule` is the federal rule
  // the count comes from, where there is one; the rest are common proposals the parties may change.
  const DATES = [
    { id: "disclosures", label: "Initial disclosures exchanged", from: "conference", days: 14, rule: "Fed. R. Civ. P. 26(a)(1)(C)" },
    { id: "amend", label: "Last day to amend pleadings or add parties", from: "conference", days: 60 },
    { id: "experts", label: "Expert disclosures (party with the burden of proof)", from: "close", days: -60, rule: "Fed. R. Civ. P. 26(a)(2)(D)" },
    { id: "rebuttal", label: "Rebuttal expert disclosures", from: "close", days: -30, rule: "Fed. R. Civ. P. 26(a)(2)(D)(ii)" },
    { id: "close", label: "All discovery completed", from: "conference", months: true },
    { id: "dispositive", label: "Dispositive motions filed", from: "close", days: 30 }
  ];
  const DEFAULT_MONTHS = 6;
  const ESI = "The parties will produce electronically stored information in reasonably usable form: documents as searchable PDF with their metadata kept where it matters (email date, sender and recipients), and text messages, audio and video in their native format with a hash of each file. Each party will keep the relevant electronically stored information it has.";
  const PRIVILEGE = "A party that withholds a document as privileged will list it on a privilege log (date, author, recipients, general subject and the privilege claimed). If privileged material is produced by mistake, the receiving party will return or destroy it on request, and the parties ask the Court to enter an order under Fed. R. Evid. 502(d) that such a production is not a waiver.";

  const plan = caseData => {
    if (!caseData.discoveryPlan || typeof caseData.discoveryPlan !== "object") caseData.discoveryPlan = {};
    const p = caseData.discoveryPlan;
    if (!p.dates || typeof p.dates !== "object") p.dates = {};
    return p;
  };

  /** Updates the plan's fields (conference, with, method, months, esi, privilege, limits, notes, dates) */
  function set(caseData, fields = {}) {
    const p = plan(caseData);
    for (const k of ["with", "method", "esi", "privilege", "limits", "notes"]) if (fields[k] != null) p[k] = str(fields[k]).trim();
    if (fields.conference != null) p.conference = ISO.test(str(fields.conference)) ? str(fields.conference) : "";
    if (fields.months != null) { const m = Math.round(Number(fields.months)); p.months = m >= 1 && m <= 36 ? m : DEFAULT_MONTHS; }
    if (fields.dates && typeof fields.dates === "object") {
      for (const [id, v] of Object.entries(fields.dates)) {
        if (!DATES.some(d => d.id === id)) continue;
        if (ISO.test(str(v))) p.dates[id] = str(v); else delete p.dates[id];
      }
    }
    return p;
  }

  /** True when the court is federal (Rule 26(f) applies); false for a state court or none picked */
  function federal(caseData) {
    try { const J = need("Jurisdictions", "./jurisdictions"); return J.isSet(caseData) && J.forCase(caseData).kind === "federal"; } catch (_) { return false; }
  }

  /**
   * The proposed dates: [{ id, label, date, counted, rule, changed }] counted from the conference date (rolled to
   * the next court day), with any date the person typed in place of the count. Empty dates without a conference.
   */
  function dates(caseData) {
    const p = plan(caseData);
    const C = need("ClerkDates", "./clerk-dates");
    const roll = iso => (iso ? C.rollToCourtDay(iso).date : "");
    const counted = {};
    const conf = ISO.test(str(p.conference)) ? p.conference : "";
    const close = conf ? roll(C.addMonths(conf, p.months || DEFAULT_MONTHS)) : "";
    counted.close = close;
    const base = { conference: conf, close: p.dates.close || close };
    for (const d of DATES) {
      if (d.id === "close") continue;
      counted[d.id] = base[d.from] ? roll(C.addDays(base[d.from], d.days)) : "";
    }
    return DATES.map(d => ({ id: d.id, label: d.label, rule: d.rule || "", counted: counted[d.id], date: p.dates[d.id] || counted[d.id], changed: !!p.dates[d.id] }))
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  }

  /** The subjects of discovery: [{ count, element, status }] for proof-chart elements with no support or in dispute */
  function needs(caseData) {
    let chart = [];
    try { chart = need("CaseBoard", "./case-board").proofChart(caseData); } catch (_) { chart = []; }
    return chart.flatMap(c => c.elements.filter(e => e.status === "none" || e.status === "disputed")
      .map(e => ({ count: `${c.label}${c.title ? `: ${c.title}` : ""}`, element: str(e.text), status: e.status })));
  }

  const claims = caseData => (Array.isArray(caseData.counts) ? caseData.counts : []).map((c, i) => `Count ${i + 1}: ${str(c.title || c.description).trim() || "(untitled)"}`);

  /** What's still missing before the report can be filed: [text] */
  function missing(caseData) {
    const p = plan(caseData);
    return [
      !p.conference && "the date the parties conferred",
      !str(p.with).trim() && "who you conferred with",
      !claims(caseData).length && "the claims (add the counts)"
    ].filter(Boolean);
  }

  /** The body of the report as HTML (caption, signature and certificate are added by the screen) */
  function bodyHtml(caseData, { we = "Plaintiff", they = "Defendant", fmt = s => s } = {}) {
    const p = plan(caseData);
    const para = t => `<p style="text-indent:0.5in">${t}</p>`;
    const h = t => `<h3>${esc(t)}</h3>`;
    const list = items => `<ol>${items.map(i => `<li>${i}</li>`).join("")}</ol>`;
    const ds = dates(caseData);
    const subj = needs(caseData);
    const cl = claims(caseData);
    return [
      para(`Under Federal Rule of Civil Procedure 26(f), the parties conferred on ${p.conference ? esc(fmt(p.conference)) : TODO("the date")}${p.method ? ` by ${esc(p.method.toLowerCase())}` : ""}. ${esc(we)} conferred with ${p.with ? esc(p.with) : TODO(`who attended for ${they}`)}. Where the parties disagree, each party's position is stated. ${TODO(`${they}'s positions, where they differ`)}`),
      h("1. Nature of the case and the claims"),
      cl.length ? list(cl.map(esc)) : para(TODO("the claims")),
      h("2. Initial disclosures (Rule 26(f)(3)(A))"),
      para(`The parties will exchange the disclosures required by Rule 26(a)(1) by ${esc(fmt(ds.find(d => d.id === "disclosures").date)) || TODO("the date")}, with no changes to their form or requirement.`),
      h("3. Subjects on which discovery may be needed and its timing (Rule 26(f)(3)(B))"),
      para(`${esc(we)} expects to need discovery on the following, among other matters relevant to the claims and defenses:`),
      subj.length ? list(subj.map(s => `${esc(s.element)} (${esc(s.count)}${s.status === "disputed" ? "; disputed" : ""})`)) : para(TODO("the subjects of discovery (the proof chart's elements still to be proved)")),
      para(`Discovery need not be conducted in phases or limited to particular issues. All discovery will be completed by ${esc(fmt(ds.find(d => d.id === "close").date)) || TODO("the date")}.`),
      h("4. Electronically stored information (Rule 26(f)(3)(C))"),
      para(esc(p.esi || ESI)),
      h("5. Privilege and protection of trial-preparation materials (Rule 26(f)(3)(D))"),
      para(esc(p.privilege || PRIVILEGE)),
      h("6. Changes to the limits on discovery (Rule 26(f)(3)(E))"),
      para(esc(p.limits || "None proposed: the limits of the Federal Rules of Civil Procedure and the Local Rules apply.")),
      h("7. Proposed schedule"),
      `<table class="dp-dates"><tbody>${ds.map(d => `<tr><td>${esc(d.label)}${d.rule ? ` (${esc(d.rule)})` : ""}</td><td>${d.date ? esc(fmt(d.date)) : TODO("date")}</td></tr>`).join("")}</tbody></table>`,
      h("8. Other orders (Rule 26(f)(3)(F))"),
      para(esc(p.notes || "The parties ask the Court to enter the Rule 502(d) order described above. No other orders are requested at this time."))
    ].join("\n");
  }

  /** Logs the conference in correspondence (once; updates the logged entry after that) and returns it */
  function logConference(caseData) {
    const p = plan(caseData);
    if (!p.conference) return null;
    const C = need("Correspondence", "./correspondence");
    const entry = { date: p.conference, type: "conference", method: p.method || "Phone call", with: p.with || "", topic: "Rule 26(f) discovery conference",
      summary: `Conferred on the discovery plan: disclosures, subjects and timing of discovery, electronically stored information, privilege, and the proposed schedule.` };
    const had = p.logged && C.list(caseData).find(e => e.id === p.logged);
    const saved = had ? C.update(caseData, p.logged, entry) : C.add(caseData, entry);
    if (saved && saved.id) p.logged = saved.id;
    return saved;
  }

  /** Puts the plan's dates on the calendar as deadlines (once the court enters its order): the number added */
  function toCalendar(caseData, { source = "Scheduling order" } = {}) {
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    let added = 0;
    for (const d of dates(caseData)) {
      if (!d.date) continue;
      if (caseData.clerkCalendarEvents.some(e => e && e.date === d.date && e.title === d.label)) continue;
      caseData.clerkCalendarEvents.push({ title: d.label, date: d.date, type: "Deadline", sourceDocName: source });
      added++;
    }
    return added;
  }

  return { DATES, DEFAULT_MONTHS, ESI, PRIVILEGE, plan, set, federal, dates, needs, claims, missing, bodyHtml, logConference, toCalendar };
});
