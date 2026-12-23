// Ask the judge to step aside (issue #669): a motion to recuse or disqualify the judge, with the supporting affidavit.
// Federal: 28 U.S.C. § 455 (impartiality might reasonably be questioned, and listed grounds) and § 144 (an affidavit of
// personal bias, timely filed). Georgia: Uniform Superior Court Rule 25: a motion with an affidavit stating the facts,
// filed within 5 days of learning the grounds and at least 10 days before the hearing or trial, with a certificate
// that it is made in good faith. Rulings against a party, alone, are almost never grounds (Liteky v. United States,
// 510 U.S. 540 (1994)). Pure logic shared with the tests.
//
//   caseData.recusal = { judge, grounds: [], facts: [{ text, source }], learnedOn, hearingOn, filedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Recusal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

  const RULES = {
    US: { motion: "28 U.S.C. § 455", affidavit: "28 U.S.C. § 144", timing: "", learnDays: 0, beforeDays: 0 },
    GA: { motion: "Uniform Superior Court Rule 25", affidavit: "Uniform Superior Court Rule 25.2", timing: "Uniform Superior Court Rule 25.1", learnDays: 5, beforeDays: 10 }
  };
  const law = l => RULES[str(l).toUpperCase()] || { ...RULES.US, motion: "your state's rule on disqualifying a judge", affidavit: "an affidavit stating the facts" };
  const GROUNDS = {
    financial: { label: "The judge (or family) has a financial interest in the case or a party", cite: "§ 455(b)(4)" },
    relationship: { label: "The judge is related to a party, a lawyer or a witness", cite: "§ 455(b)(5)" },
    prior: { label: "The judge worked on this matter before (as a lawyer, or with a lawyer in it)", cite: "§ 455(b)(2), (3)" },
    knowledge: { label: "The judge has personal knowledge of disputed facts", cite: "§ 455(b)(1)" },
    bias: { label: "Statements or conduct showing personal bias for or against a party", cite: "§ 455(b)(1); § 144" },
    appearance: { label: "Other facts that would make a reasonable person question the judge's impartiality", cite: "§ 455(a)" }
  };
  const RULINGS_ONLY = /\b(ruled|denied|granted|sustained|overruled|ruling|order(ed)?)\b/i;

  function state(caseData) {
    const r = caseData.recusal && typeof caseData.recusal === "object" ? caseData.recusal : (caseData.recusal = {});
    if (!Array.isArray(r.grounds)) r.grounds = [];
    if (!Array.isArray(r.facts)) r.facts = [];
    return r;
  }
  function set(caseData, f = {}) {
    const r = state(caseData);
    if ("judge" in f) r.judge = str(f.judge).trim().slice(0, 200);
    for (const k of ["learnedOn", "hearingOn", "filedOn"]) if (k in f) r[k] = iso(f[k]);
    if ("grounds" in f) r.grounds = (Array.isArray(f.grounds) ? f.grounds : str(f.grounds).split(/[,\s]+/)).filter(g => GROUNDS[g]);
    if ("facts" in f) r.facts = (Array.isArray(f.facts) ? f.facts : []).map(x => (typeof x === "string" ? { text: x, source: "" } : x))
      .map(x => ({ text: str(x && x.text).trim().slice(0, 2000), source: str(x && x.source).trim().slice(0, 300) })).filter(x => x.text).slice(0, 40);
    return r;
  }
  function addFact(caseData, text, source = "") {
    const r = state(caseData);
    const t = str(text).trim();
    if (!t) return { error: "Write the fact." };
    r.facts.push({ text: t.slice(0, 2000), source: str(source).trim().slice(0, 300) });
    return { fact: r.facts[r.facts.length - 1] };
  }

  /** The last day to file, from when the grounds were learned and the next hearing (Georgia) */
  function dueOn(caseData, { law: l = "US" } = {}) {
    const r = state(caseData), rule = law(l);
    const dates = [];
    if (rule.learnDays && r.learnedOn) dates.push(addDays(r.learnedOn, rule.learnDays));
    if (rule.beforeDays && r.hearingOn) dates.push(addDays(r.hearingOn, -rule.beforeDays));
    return dates.sort()[0] || "";
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const r = state(caseData), rule = law(l), out = [];
    if (!r.grounds.length) out.push("Pick at least one ground.");
    if (!r.facts.length) out.push("List the specific facts, each with where it comes from (a transcript page, an order, a public record). Opinions and conclusions aren't enough.");
    if (r.facts.some(f => !f.source)) out.push("Give a source for every fact.");
    if (r.facts.length && r.facts.every(f => RULINGS_ONLY.test(f.text)) && !r.grounds.some(g => g !== "bias" && g !== "appearance"))
      out.push("Every fact listed is about the judge's rulings. Rulings against a party, alone, almost never show bias (Liteky v. United States, 510 U.S. 540 (1994)); an appeal or a motion for reconsideration is the usual path.");
    if (!r.learnedOn) out.push("Enter the date you first learned the facts; the motion must be filed promptly after that.");
    const due = dueOn(caseData, { law: l });
    if (due && !r.filedOn && today > due) out.push(`The time to file under ${rule.timing} passed on ${long(due)}. Explain any good cause for the delay.`);
    if (!rule.learnDays && r.learnedOn && !r.filedOn && daysBetween(r.learnedOn, today) > 30) out.push(`It has been ${daysBetween(r.learnedOn, today)} days since you learned the facts. A motion must be filed promptly; delay can waive it.`);
    return out;
  }

  function motionHtml(caseData, { law: l = "US", role = "Plaintiff" } = {}) {
    const r = state(caseData), rule = law(l);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const judge = esc(r.judge) || "the presiding judge";
    return [
      p(`${esc(role)} moves for the recusal of ${judge} from this case under ${esc(rule.motion)}, and in support shows the following.`),
      p(`The grounds are: ${r.grounds.map(g => `${esc(GROUNDS[g].label.toLowerCase())}${str(l).toUpperCase() === "US" ? ` (${esc(GROUNDS[g].cite)})` : ""}`).join("; ") || "[state the grounds]"}.`),
      p(`The facts supporting this motion are stated in the affidavit filed with it. ${esc(role)} first learned of them on ${esc(long(r.learnedOn)) || "[date]"}, and this motion is filed promptly after that.`),
      p(`${esc(role)} does not seek recusal because of the Court's rulings, and brings this motion in good faith and not for delay.`),
      p(`${esc(role)} asks that ${judge} step aside, and that ${str(l).toUpperCase() === "GA" ? "the motion be assigned to another judge for decision as Rule 25.3 provides" : "the case be reassigned"}.`)
    ].join("");
  }

  function affidavitHtml(caseData, { law: l = "US", affiant = "" } = {}) {
    const r = state(caseData), rule = law(l);
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    return [
      p(`${esc(affiant) || "[Affiant]"}, being first duly sworn, states as follows${rule.affidavit ? ` (${esc(rule.affidavit)})` : ""}:`),
      p("1. I am over eighteen and competent to testify. I state these facts from personal knowledge, except where a source is given."),
      ...r.facts.map((f, i) => p(`${i + 2}. ${esc(f.text)}${f.source ? ` (Source: ${esc(f.source)}.)` : ""}`)),
      p(`${r.facts.length + 2}. I first learned these facts on ${esc(long(r.learnedOn)) || "[date]"}.`),
      `<p style="margin: 36px 0 0;">______________________________<br>${esc(affiant) || "[Affiant]"}</p>`,
      `<p style="margin: 24px 0 0;">Sworn to and subscribed before me this ____ day of ______________, 20___.<br><br>______________________________<br>Notary Public</p>`,
      `<p style="text-align: center; font-weight: bold; margin: 24px 0 0;">CERTIFICATE OF GOOD FAITH</p>`,
      p("I certify that this motion and affidavit are made in good faith and not for delay, and that the facts stated are true to the best of my knowledge."),
      `<p style="margin: 36px 0 0;">______________________________<br>${esc(affiant) || "[Affiant]"}</p>`
    ].join("");
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso() } = {}) {
    const r = caseData.recusal;
    if (!r || typeof r !== "object" || r.filedOn) return [];
    const due = dueOn(caseData, { law: l });
    if (!due || due < today) return [];
    return [{ id: "recusal-motion", type: "motion", kind: "recusal", title: "Motion to recuse the judge due", due, rule: `${law(l).timing}: 5 days after learning the grounds, 10 days before the hearing`,
      steps: ["File the motion with the affidavit and the certificate of good faith."], servedOn: r.learnedOn || "", method: "", count: 1, done: false }];
  }

  return { RULES, GROUNDS, state, set, addFact, dueOn, warnings, motionHtml, affidavitHtml, deadlineEntries };
});
