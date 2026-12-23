// More definite statement (#691): when a complaint or counterclaim is too vague to answer, a party can ask the court
// to make the other side clarify it before answering (Fed. R. Civ. P. 12(e); O.C.G.A. § 9-11-12(e)). Records the
// unclear paragraphs and what's missing, warns about timing and how courts view the motion, drafts it, and puts the
// answer deadline that follows the ruling on Deadlines. Pure logic shared with the tests.
//   caseData.moreDefinite = { pleading, paragraphs: [{ para, problem, detail }], filedOn, ruling, ruledOn, statementServedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MoreDefinite = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const RULES = {
    US: { rule: "Fed. R. Civ. P. 12(e)", pause: "Fed. R. Civ. P. 12(a)(4)", days: 14 },
    GA: { rule: "O.C.G.A. § 9-11-12(e)", pause: "O.C.G.A. § 9-11-12(a)", days: 0 }
  };
  const law = l => RULES[str(l).toUpperCase()] || { rule: "your court's rule on a more definite statement", pause: "your court's rule", days: 0 };
  const PLEADINGS = { complaint: "The complaint", counterclaim: "A counterclaim", crossclaim: "A cross-claim", other: "Another pleading" };
  const PROBLEMS = {
    who: "It doesn't say which defendant did it",
    what: "It doesn't say what was done",
    when: "It gives no time or place",
    count: "It doesn't say which claim is against which party",
    lumped: "Each count adopts every paragraph before it",
    other: "Other"
  };
  const PROBLEM_TEXT = {
    who: "does not identify which defendant is alleged to have engaged in the conduct described",
    what: "does not state what act or omission is alleged",
    when: "states no time or place for the events alleged",
    count: "does not identify which claim is asserted against which party",
    lumped: "incorporates every preceding paragraph, so each count combines unrelated allegations and claims",
    other: ""
  };

  function state(caseData) {
    const v = caseData.moreDefinite && typeof caseData.moreDefinite === "object" ? caseData.moreDefinite : (caseData.moreDefinite = {});
    if (!PLEADINGS[v.pleading]) v.pleading = "complaint";
    if (!Array.isArray(v.paragraphs)) v.paragraphs = [];
    if (!["", "granted", "denied"].includes(v.ruling || "")) v.ruling = "";
    return v;
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (PLEADINGS[f.pleading]) v.pleading = f.pleading;
    if ("ruling" in f) v.ruling = ["granted", "denied"].includes(f.ruling) ? f.ruling : "";
    for (const k of ["filedOn", "ruledOn", "statementServedOn"]) if (k in f) v[k] = iso(f[k]);
    return v;
  }
  function addParagraph(caseData, { para, problem, detail } = {}) {
    const v = state(caseData), p = str(para).replace(/^¶\s*/, "");
    if (!p) return { error: "Give the paragraph number." };
    if (!PROBLEMS[problem]) return { error: "Pick what's unclear." };
    if (problem === "other" && !str(detail)) return { error: "Say what's unclear." };
    const item = { para: p.slice(0, 40), problem, detail: str(detail).slice(0, 1000) };
    v.paragraphs.push(item);
    return { item };
  }

  function warnings(caseData, { law: l = "US", answerDue = "", today = todayIso() } = {}) {
    const v = state(caseData), r = law(l), out = [];
    if (!v.paragraphs.length) out.push("List the paragraphs you can't answer and what's missing from each. The motion must point out the defects and the details wanted.");
    if (answerDue && !v.filedOn && answerDue < today) out.push("Your answer deadline has passed. This motion must be filed before the answer is due; ask for more time or answer now.");
    else if (answerDue && !v.filedOn) out.push(`File before your answer is due (${answerDue}). Filing it pauses that deadline (${r.pause}).`);
    out.push("Courts grant this only when a pleading is too vague to answer at all, not when details can come out in discovery. You can deny what you can't tell is true and say you lack knowledge.");
    if (v.paragraphs.some(p => p.problem === "lumped")) out.push("Counts that adopt every paragraph before them are a recognized defect (a \"shotgun pleading\"), and some courts order a repleading on that ground alone.");
    if (v.ruling === "granted" && !v.statementServedOn) out.push("The motion was granted. Enter the date the clearer pleading was served; your answer is due from then.");
    if (v.ruling && !r.days) out.push(`Check ${r.pause} for when your answer is due after the ruling.`);
    return out;
  }

  function motionHtml(caseData, { law: l = "US", movant = "Defendant", opposing = "Plaintiff" } = {}) {
    const v = state(caseData), r = law(l), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const name = { complaint: "Complaint", counterclaim: "Counterclaim", crossclaim: "Cross-Claim", other: "pleading" }[v.pleading];
    const out = [p(`${esc(movant)} moves under ${esc(r.rule)} for an order requiring ${esc(opposing)} to serve a more definite statement of the ${name}, which is so vague or ambiguous that ${esc(movant)} cannot reasonably prepare a response.`)];
    out.push(p("The defects, and the details needed, are these:"));
    v.paragraphs.forEach((x, i) => out.push(p(`${i + 1}. Paragraph ${esc(x.para)} ${esc(PROBLEM_TEXT[x.problem] || "")}${x.problem !== "other" && x.detail ? `; ${esc(x.detail)}` : esc(x.detail)}.`)));
    if (!v.paragraphs.length) out.push(p("1. [Paragraph and what is missing]"));
    out.push(p(`${esc(movant)} cannot admit or deny these allegations without knowing who is alleged to have done what, and when. ${esc(movant)} asks the Court to order ${esc(opposing)} to serve a more definite statement within 14 days, and, if it does not, to strike the ${name} or the deficient allegations.`));
    return out.join("");
  }

  /** The answer deadline after the ruling, for Deadlines (deadline-rules.js). */
  function deadlineEntries(caseData, { law: l = "US" } = {}) {
    const v = caseData.moreDefinite;
    if (!v || typeof v !== "object" || !v.filedOn) return [];
    const r = law(l);
    if (!r.days) return [];
    const from = v.ruling === "denied" ? iso(v.ruledOn) : v.ruling === "granted" ? iso(v.statementServedOn) : "";
    if (!from) return [];
    return [{ id: "more-definite-answer", type: "answer", kind: "answer", title: v.ruling === "denied" ? "Our answer (after the more definite statement was denied)" : "Our answer to the more definite statement",
      due: addDays(from, r.days), rule: r.pause, steps: ["File and serve the answer."], servedOn: from, method: "", count: 1,
      done: !!(caseData.caseInfo && caseData.caseInfo.answerFiled) }];
  }

  return { RULES, PLEADINGS, PROBLEMS, state, set, addParagraph, warnings, motionHtml, deadlineEntries };
});
