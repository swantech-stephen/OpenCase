// Writs of mandamus and prohibition (#696): when a court won't rule, a clerk or official won't do a required act, or a
// court acts without power, and there's no appeal to fix it. Records what's wrong and the dates, warns when an appeal
// or a simple request for a ruling is the better route, explains the elements and where to file, and drafts the
// request for a ruling and the petition with its required parts (28 U.S.C. §§ 1361, 1651; Fed. R. App. P. 21;
// O.C.G.A. §§ 9-6-20, 9-6-40). Pure logic shared with the tests; the window is open-writ-petition.js.
//   caseData.writ = { kind, target, problem, what, pendingSince, requestedOn, appeal, orderOn, filedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WritPetition = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  const longDate = d => (iso(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

  const PROBLEMS = {
    noRuling: "The judge hasn't ruled on my motion",
    clerk: "The clerk won't file or docket something",
    official: "A public official won't do a required act",
    noPower: "The court is acting without the power to (prohibition)"
  };
  const APPEAL = { no: "No, there's no appeal from this now", yes: "Yes, I can appeal it", unsure: "I'm not sure" };

  /** Read-only: never adds caseData.writ just by looking. */
  function state(caseData) {
    const v = caseData && caseData.writ && typeof caseData.writ === "object" ? caseData.writ : {};
    return { problem: PROBLEMS[v.problem] ? v.problem : "noRuling", appeal: APPEAL[v.appeal] ? v.appeal : "unsure", what: str(v.what),
      pendingSince: iso(v.pendingSince), requestedOn: iso(v.requestedOn), orderOn: iso(v.orderOn), filedOn: iso(v.filedOn) };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (PROBLEMS[f.problem]) v.problem = f.problem;
    if (APPEAL[f.appeal]) v.appeal = f.appeal;
    if ("what" in f) v.what = str(f.what).slice(0, 2000);
    for (const k of ["pendingSince", "requestedOn", "orderOn", "filedOn"]) if (k in f) v[k] = iso(f[k]);
    caseData.writ = v;
    return v;
  }
  const kind = v => (v.problem === "noPower" ? "prohibition" : "mandamus");

  /** Where it's filed and the rule, by court system and problem. */
  function forum(caseData, { law: l = "US" } = {}) {
    const v = state(caseData), ga = str(l).toUpperCase() === "GA";
    if (ga) return kind(v) === "prohibition"
      ? { court: "the superior court (or, against a superior court, the appellate court)", rule: "O.C.G.A. § 9-6-40" }
      : { court: "the superior court", rule: "O.C.G.A. § 9-6-20" };
    if (v.problem === "official") return { court: "the federal district court, against a federal officer or agency", rule: "28 U.S.C. § 1361" };
    return { court: "the court of appeals, naming the district judge as respondent", rule: "28 U.S.C. § 1651 and Fed. R. App. P. 21" };
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const v = state(caseData), f = forum(caseData, { law: l }), out = [], ga = str(l).toUpperCase() === "GA";
    if (!v.what) out.push(v.problem === "noRuling" ? "Name the motion that's waiting and when you filed it." : "Say exactly what act you asked for, and when and how it was refused.");
    if (v.appeal === "yes") out.push("If you can appeal, the appeal is the route. A writ isn't a substitute for an appeal, and courts deny petitions that try to use it that way.");
    if (v.appeal === "unsure") out.push("Find out whether the order can be appealed now or after final judgment; if it can, a writ will likely be denied.");
    if (v.problem === "noRuling") {
      const waited = v.pendingSince ? daysBetween(v.pendingSince, today) : 0;
      if (v.pendingSince) out.push(`Your motion has been waiting ${waited} days.`);
      if (!v.requestedOn) out.push("Before any writ, file a short, polite request for a ruling (a notice that the motion is fully briefed and ready). It often works, and courts expect it before mandamus.");
      if (!ga && waited > 182) out.push("Federal district courts report motions pending more than six months in a public list (28 U.S.C. § 476); mention it gently in your request.");
      if (waited && waited < 90 && !v.requestedOn) out.push("A few months is common for a ruling. Mandamus for delay is granted only when the delay is extreme and harmful.");
    }
    if (v.problem === "noPower") out.push("Prohibition stops a court acting beyond its power (no jurisdiction). It doesn't fix a ruling you think is wrong; that goes on appeal.");
    if (v.problem === "clerk" || v.problem === "official") out.push("Put your demand in writing first, keep a copy, and get the refusal in writing if you can. The petition must show you asked and were refused.");
    out.push(`To get the writ you must show a clear legal right to the act, a clear duty to do it that leaves no choice (not a judgment call), and no other adequate remedy. Writs are rarely granted.`);
    out.push(`File in ${f.court} (${f.rule}).${!ga && f.rule.includes("21") ? " Serve the petition on the judge and every party; attach the order or the docket showing the delay." : ""}`);
    out.push("Check your court's rules. This is information, not legal advice.");
    return out;
  }

  const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  function requestHtml(caseData, { party = "Plaintiff" } = {}) {
    const v = state(caseData);
    return [p(`${esc(party)} respectfully notifies the Court that ${esc(v.what || "[the motion]")}${v.pendingSince ? `, filed ${longDate(v.pendingSince)},` : ""} is fully briefed and ready for decision.`),
      p(`${esc(party)} understands the demands on the Court's docket and asks only that the Court rule on the motion when it is able, or set it for a hearing if that would help. A ruling will allow the case to move forward.`)].join("");
  }
  function petitionHtml(caseData, { law: l = "US", party = "Petitioner" } = {}) {
    const v = state(caseData), f = forum(caseData, { law: l }), k = kind(v), h = t => `<p style="margin: 12px 0 0;"><strong>${t}</strong></p>`;
    const relief = k === "prohibition" ? "a writ of prohibition directing the respondent court to refrain from proceeding beyond its jurisdiction" :
      v.problem === "noRuling" ? "a writ of mandamus directing the respondent judge to rule on the pending motion" :
      "a writ of mandamus directing the respondent to perform the act required by law";
    return [
      p(`${esc(party)} petitions under ${esc(f.rule)} for ${relief}.`),
      h("RELIEF SOUGHT"), p(`${esc(party)} asks the Court to issue ${relief}${v.what ? `: ${esc(v.what)}` : "."}`),
      h("ISSUE PRESENTED"), p(k === "prohibition" ? "Whether the respondent court lacks jurisdiction to proceed as it is proceeding." : "Whether the respondent has a clear duty to act, which it has failed to perform, and whether the petitioner has a clear right to that act with no other adequate remedy."),
      h("FACTS"), p(`${v.pendingSince ? `On ${longDate(v.pendingSince)}, ${esc(party)} ${v.problem === "noRuling" ? "filed the motion" : "made the request"} described above. ` : ""}${v.requestedOn ? `On ${longDate(v.requestedOn)}, ${esc(party)} asked for a ruling or for the act to be done. ` : ""}${v.problem === "noRuling" ? "No ruling has issued." : "The act has not been performed."} [Add the facts, with record citations.]`),
      h("REASONS THE WRIT SHOULD ISSUE"),
      p("1. Clear right. [Why the law entitles you to the act or ruling.]"),
      p(`2. Clear duty. ${k === "prohibition" ? "[Why the court has no power to act.]" : "[Why the duty is required, not a matter of discretion.]"}`),
      p(`3. No other adequate remedy. ${v.appeal === "no" ? "No appeal lies from this failure to act, and no other remedy will provide relief." : "[Why an appeal or other remedy is not adequate.]"}`),
      h("ATTACHMENTS"), p("Copies of the order or the docket showing the delay, the motion, and any request for a ruling.")
    ].join("");
  }

  return { PROBLEMS, APPEAL, state, set, kind, forum, warnings, requestHtml, petitionHtml };
});
