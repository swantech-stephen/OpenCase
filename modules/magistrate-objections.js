// Objections to a magistrate judge's report and recommendation (#709). In federal court a magistrate judge often
// decides or recommends on motions; a party has 14 days after being served with the recommendation to file specific
// written objections, or loses de novo review by the district judge and often the right to appeal those issues
// (28 U.S.C. § 636(b)(1); Fed. R. Civ. P. 72(b)). Records the recommendation and each finding, puts the objection and
// response deadlines on Deadlines, warns about general objections, drafts the objections, and explains consent to a
// magistrate judge (§ 636(c)). Pure logic shared with the tests; the window is open-magistrate-objections.js.
//   caseData.magistrateRR = { title, servedOn, method, recommends, findings: [{ text, object, why, cites }],
//                             objectionsFiledOn, theirObjectionsServedOn, responseFiledOn, consent }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MagistrateObjections = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const clerk = () => (typeof module === "object" && module.exports ? require("./clerk-dates") : self.ClerkDates);
  const roll = d => { const c = clerk(); return c && c.rollToCourtDay ? c.rollToCourtDay(d).date : d; };
  const longDate = d => (iso(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

  const METHODS = { electronic: "Electronically (CM/ECF or email)", mail: "By mail", hand: "In person" };
  const RECOMMENDS = { grant: "Grant the motion", deny: "Deny the motion", partial: "Grant in part and deny in part", dismiss: "Dismiss the case or a claim", other: "Something else" };
  const CONSENT = { "": "Not decided", consent: "Consent to the magistrate judge for all purposes", decline: "Decline (keep the district judge)" };
  const DAYS = 14, MAIL = 3;

  /** Read-only: never adds caseData.magistrateRR just by looking. */
  function state(caseData) {
    const v = caseData && caseData.magistrateRR && typeof caseData.magistrateRR === "object" ? caseData.magistrateRR : {};
    return { title: str(v.title), servedOn: iso(v.servedOn), method: METHODS[v.method] ? v.method : "electronic", recommends: RECOMMENDS[v.recommends] ? v.recommends : "deny",
      findings: (Array.isArray(v.findings) ? v.findings : []).filter(f => f && str(f.text)).map(f => ({ text: str(f.text), object: f.object !== false, why: str(f.why), cites: str(f.cites) })),
      objectionsFiledOn: iso(v.objectionsFiledOn), theirObjectionsServedOn: iso(v.theirObjectionsServedOn), responseFiledOn: iso(v.responseFiledOn),
      consent: Object.prototype.hasOwnProperty.call(CONSENT, v.consent || "") ? v.consent || "" : "" };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (METHODS[f.method]) v.method = f.method;
    if (RECOMMENDS[f.recommends]) v.recommends = f.recommends;
    if ("consent" in f && Object.prototype.hasOwnProperty.call(CONSENT, f.consent || "")) v.consent = f.consent || "";
    if ("title" in f) v.title = str(f.title).slice(0, 300);
    for (const k of ["servedOn", "objectionsFiledOn", "theirObjectionsServedOn", "responseFiledOn"]) if (k in f) v[k] = iso(f[k]);
    caseData.magistrateRR = v;
    return v;
  }
  function addFinding(caseData, f = {}) {
    if (!str(f.text)) return { error: "Describe the finding or conclusion." };
    const v = set(caseData, {});
    const item = { text: str(f.text).slice(0, 2000), object: f.object !== false, why: str(f.why).slice(0, 4000), cites: str(f.cites).slice(0, 1000) };
    v.findings.push(item);
    return { item };
  }
  function updateFinding(caseData, i, f = {}) {
    const v = set(caseData, {}), x = v.findings[Number(i)];
    if (!x) return { error: "No such finding." };
    if ("object" in f) x.object = f.object === true || f.object === "true" || f.object === "on";
    for (const k of ["why", "cites", "text"]) if (k in f) x[k] = str(f[k]).slice(0, 4000);
    return { item: x };
  }

  const extra = method => (method === "mail" ? MAIL : 0);
  function objectionsDue(caseData) { const v = state(caseData); return v.servedOn ? roll(addDays(v.servedOn, DAYS + extra(v.method))) : ""; }
  function responseDue(caseData) { const v = state(caseData); return v.theirObjectionsServedOn ? roll(addDays(v.theirObjectionsServedOn, DAYS + extra(v.method))) : ""; }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const v = state(caseData), out = [], due = objectionsDue(caseData);
    if (str(l).toUpperCase() === "GA") out.push("Reports and recommendations are a federal court procedure. In Georgia state court, check the order for how to ask the judge to review it.");
    if (!v.servedOn) out.push("Enter the date you were served with the report and recommendation. The 14 days run from then.");
    if (due && !v.objectionsFiledOn) out.push(due < today ? `The objection deadline (${due}) has passed. Ask the district judge right away for leave to file late, with the reason; without objections, review is only for clear error and appeal rights may be lost.`
      : `File objections by ${due} (28 U.S.C. § 636(b)(1); Fed. R. Civ. P. 72(b)(2)${v.method === "mail" ? "; plus 3 days because it was mailed, Rule 6(d)" : ""}). If you need more time, ask before the deadline.`);
    if (!v.findings.length) out.push("List each finding or conclusion in the report you disagree with. Objections must point to the specific part and say why; a general objection to the whole report counts as no objection.");
    const bare = v.findings.filter(f => f.object && !f.why);
    if (bare.length) out.push(`${bare.length} objection${bare.length === 1 ? " has" : "s have"} no reason yet. Say what the magistrate judge got wrong and why, with record or case citations.`);
    if (v.findings.some(f => f.object && f.why && !f.cites)) out.push("Cite the record (exhibit, page, docket number) or the law for each objection.");
    out.push("New arguments or evidence not given to the magistrate judge may be refused. Build objections on what was argued below.");
    if (v.theirObjectionsServedOn && !v.responseFiledOn) out.push(`Your response to their objections is due ${responseDue(caseData)} (Fed. R. Civ. P. 72(b)(2)).`);
    if (!v.consent) out.push("You can also consent to having the magistrate judge handle the whole case, including trial (28 U.S.C. § 636(c)). It's voluntary; declining has no penalty.");
    out.push("Check your court's local rules. This is information, not legal advice.");
    return out;
  }

  function objectionsHtml(caseData, { party = "Plaintiff" } = {}) {
    const v = state(caseData), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const list = v.findings.filter(f => f.object);
    const out = [p(`${esc(party)} objects under 28 U.S.C. § 636(b)(1) and Fed. R. Civ. P. 72(b)(2) to the Report and Recommendation${v.title ? ` on ${esc(v.title)}` : ""}${v.servedOn ? `, served ${longDate(v.servedOn)}` : ""}, and asks the Court to review de novo the parts identified below.`)];
    list.forEach((f, i) => out.push(`<p style="margin: 12px 0 0;"><strong>Objection ${i + 1}</strong></p>`, p(`The Report finds that ${esc(f.text.replace(/[.\s]+$/, ""))}. ${esc(f.why || "[Why this is wrong.]")}${f.cites ? ` See ${esc(f.cites.replace(/[.\s]+$/, ""))}.` : ""}`)));
    if (!list.length) out.push(p("Objection 1. [The specific finding, why it is wrong, and the record citation.]"));
    out.push(p(`For these reasons, ${esc(party)} asks the Court to decline to adopt the Report${list.length && list.length < v.findings.length ? " to the extent stated" : ""} and to ${v.recommends === "grant" || v.recommends === "dismiss" ? "deny the motion" : "grant the relief requested"}.`));
    return out.join("");
  }

  /** The objection and response deadlines for Deadlines (deadline-rules.js); federal only. */
  function deadlineEntries(caseData, { law: l = "US" } = {}) {
    const raw = caseData && caseData.magistrateRR;
    if (!raw || typeof raw !== "object" || str(l).toUpperCase() === "GA") return [];
    const v = state(caseData), out = [];
    if (v.servedOn) out.push({ id: "rr-objections", type: "motion", kind: "objections", title: "Objections to the report and recommendation", due: objectionsDue(caseData), rule: "28 U.S.C. § 636(b)(1); Fed. R. Civ. P. 72(b)(2)",
      steps: ["Object to each finding specifically, with record citations.", "Serve the objections on every party."], servedOn: v.servedOn, method: v.method === "mail" ? "mail" : "", count: 1, done: !!v.objectionsFiledOn });
    if (v.theirObjectionsServedOn) out.push({ id: "rr-response", type: "motion", kind: "objections", title: "Response to their objections", due: responseDue(caseData), rule: "Fed. R. Civ. P. 72(b)(2)",
      steps: ["Answer each objection; point the judge to the report's reasoning and the record."], servedOn: v.theirObjectionsServedOn, method: "", count: 1, done: !!v.responseFiledOn });
    return out;
  }

  return { METHODS, RECOMMENDS, CONSENT, state, set, addFinding, updateFinding, objectionsDue, responseDue, warnings, objectionsHtml, deadlineEntries };
});
