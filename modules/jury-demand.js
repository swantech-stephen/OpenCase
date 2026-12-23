// Jury demand (issue #660): in federal court a jury is waived unless demanded within 14 days after the last
// pleading on the issue is served (Fed. R. Civ. P. 38(b), (d)); a late demand needs the court's leave (Rule 39(b)).
// Shows whether a demand is on record (in the complaint, the answer or a separate paper), the deadline, which
// counts seek money (usually tried to a jury) and which seek equitable relief (usually decided by the judge), and
// drafts the demand or the motion. Pure logic shared by the browser and the tests.
//
//   caseData.juryDemand = { filedOn, lastPleadingOn, lastPleading, byMail }
//   JuryDemand.state / set / onRecord / dueOn / countTrial / missing / demandHtml / motionHtml / deadlineEntries
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JuryDemand = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const pageText = p => str(p && (p.rawText || p.textExtract || p.extractedText));
  const docText = d => (d && Array.isArray(d.pages) ? d.pages.map(pageText).join("\n") : "");

  const RULES = {
    US: { demand: "Fed. R. Civ. P. 38(b)", waiver: "Fed. R. Civ. P. 38(d)", late: "Fed. R. Civ. P. 39(b)", days: 14, needsDemand: true },
    GA: { demand: "O.C.G.A. § 9-11-38", waiver: "", late: "", days: 0, needsDemand: false },
    // Other states have their own rule and time limit (Florida, for example, 10 days): the user enters the days
    STATE: { demand: "your state's rule on jury demands", waiver: "your state's rule", late: "your state's rule", days: 0, needsDemand: true, ask: true }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.STATE;

  function state(caseData) {
    if (!caseData.juryDemand || typeof caseData.juryDemand !== "object") caseData.juryDemand = {};
    return caseData.juryDemand;
  }
  function set(caseData, fields = {}) {
    const s = state(caseData);
    for (const k of ["filedOn", "lastPleadingOn"]) if (k in fields) s[k] = iso(fields[k]);
    if ("lastPleading" in fields) s.lastPleading = str(fields.lastPleading).trim().slice(0, 200);
    if ("byMail" in fields) s.byMail = !!fields.byMail;
    if ("days" in fields) s.days = Number(fields.days) > 0 ? Math.round(Number(fields.days)) : 0;
    return s;
  }

  const DEMAND = /\b(demand(s|ed)?\s+(for\s+)?(a\s+)?(trial\s+by\s+jury|jury\s+trial)|jury\s+(trial\s+)?demand(ed)?)\b/i;

  /** Where a demand is on record: the complaint, the answer, a separate paper (entered or drafted) */
  function onRecord(caseData) {
    const s = state(caseData);
    const out = [];
    const c = docs().complaint(caseData), a = docs().answer(caseData);
    if (c && DEMAND.test(docText(c))) out.push({ where: "complaint", label: "In the complaint" });
    if (a && DEMAND.test(docText(a))) out.push({ where: "answer", label: "In the answer" });
    if (s.filedOn) out.push({ where: "separate", label: `Separate demand filed ${s.filedOn}`, on: s.filedOn });
    return out;
  }

  /** 14 days after the last pleading on the issue is served, 3 more if it was mailed (Rule 6(d)) */
  function dueOn(caseData, l = "US") {
    const r = law(l), s = state(caseData);
    const days = s.days || r.days;
    if (!r.needsDemand || !s.lastPleadingOn || !days) return "";
    return addDays(s.lastPleadingOn, days + (s.byMail ? 3 : 0));
  }

  const MONEY = /\b(damages?|loss(es)?|compensat\w*|\$\s?\d|money|monetary|lost (wages|profits)|breach of contract|negligen\w*|fraud|conversion|trespass|defamation|battery|assault|wages|reimburse\w*|debt)\b/i;
  const EQUITY = /\b(injunct\w*|restrain\w*|specific performance|rescission|rescind|reformation|accounting|declaratory|declare|quiet title|constructive trust|equitable|partition|custody|divorce|eviction|possession)\b/i;

  /**
   * Whether each count is usually tried to a jury: claims for money damages are; claims only for an injunction,
   * specific performance, rescission or other equitable relief usually go to the judge. Both: the jury decides
   * the shared facts first.
   */
  function countTrial(caseData) {
    return (Array.isArray(caseData.counts) ? caseData.counts : []).filter(c => c && typeof c === "object").map((c, i) => {
      const t = `${str(c.title)} ${str(c.description)} ${str(c.relief)}`;
      const money = MONEY.test(t), equity = EQUITY.test(t);
      const trial = money && equity ? "both" : money ? "jury" : equity ? "judge" : "unclear";
      const why = { jury: "Seeks money damages, usually tried to a jury.", judge: "Seeks equitable relief, usually decided by the judge.",
        both: "Seeks money and equitable relief: the jury usually decides the facts the claims share, then the judge decides the equitable part.",
        unclear: "The count doesn't say what relief it seeks; check whether it asks for money." }[trial];
      return { index: i, title: str(c.title) || `Count ${i + 1}`, trial, why };
    });
  }

  function missing(caseData, { law: l = "US", allowsJury = true, today = todayIso() } = {}) {
    const r = law(l);
    if (!allowsJury) return ["This court doesn't hold jury trials."];
    const out = [];
    if (onRecord(caseData).length) return out;
    if (!r.needsDemand) { out.push("Georgia preserves the right to a jury without a written demand in most courts; check your court's rules."); return out; }
    if (r.ask && !state(caseData).days) out.push("Enter the number of days your state's rule gives to demand a jury after the last pleading.");
    if (!state(caseData).lastPleadingOn) out.push("Enter the day the last pleading (usually the answer, or a reply to a counterclaim) was served; the 14 days run from it.");
    const due = dueOn(caseData, l);
    if (due && due < today) out.push(`The deadline passed on ${due}. Without a timely demand the right is waived; ask the court for a jury under ${r.late}.`);
    return out;
  }

  /** The demand: a short paper with the counts it covers */
  function demandHtml(caseData, { law: l = "US", role = "Plaintiff", counts = null } = {}) {
    const r = law(l);
    const triable = countTrial(caseData).filter(c => c.trial !== "judge");
    const which = counts || triable.map(c => c.title);
    return `<p>${esc(role)} demands a trial by jury under ${esc(r.demand)} on all issues so triable${which.length ? `, including those raised in ${which.map(esc).join("; ")}` : ""}.</p>`;
  }

  /** A motion asking the court to order a jury trial though the demand is late (Rule 39(b)) */
  function motionHtml(caseData, { law: l = "US", role = "Plaintiff", other = "Defendant", reason = "" } = {}) {
    const r = law(l), s = state(caseData);
    const due = dueOn(caseData, l);
    return `<p>${esc(role)} moves under ${esc(r.late || r.demand)} for an order that the issues so triable be tried to a jury.</p>
      <p>${s.lastPleadingOn ? `The last pleading${s.lastPleading ? `, ${esc(s.lastPleading)},` : ""} was served on ${esc(s.lastPleadingOn)}${due ? `, so a demand was due by ${esc(due)}` : ""}. ` : ""}${esc(role)} did not file a demand in that time.</p>
      <p>${reason ? esc(reason) : `[Explain why the demand was late, for example that ${esc(role)} is representing themself and was not aware of the requirement.]`}</p>
      <p>A court may order a jury trial on any issue for which a jury might have been demanded. Courts weigh whether the issues are ones juries usually decide, whether a jury trial would disrupt the schedule or prejudice ${esc(other)}, how long the delay was and the reason for it. The case is at an early stage, the claims seek money damages, which juries routinely decide, and ${esc(other)} will not be prejudiced.</p>
      <p>${esc(role)} asks the Court to order a jury trial on all issues so triable.</p>`;
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso(), allowsJury = true } = {}) {
    if (!allowsJury || onRecord(caseData).length) return [];
    const due = dueOn(caseData, l);
    if (!due || due < today) return [];
    return [{ id: "jury-demand", type: "pleading", kind: "jury-demand", title: "Demand a jury trial", due,
      rule: `${state(caseData).days || law(l).days} days after the last pleading is served (${law(l).demand}); without a timely demand the right may be waived`,
      steps: ["Decide whether you want a jury.", "File and serve the demand."], servedOn: state(caseData).lastPleadingOn, method: state(caseData).byMail ? "mail" : "", count: 1, done: false }];
  }

  return { RULES, state, set, onRecord, dueOn, countTrial, missing, demandHtml, motionHtml, deadlineEntries };
});
