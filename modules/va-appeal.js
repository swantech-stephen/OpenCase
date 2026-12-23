// VA benefits decision review (#879). A veteran or survivor who got a VA decision denying or underrating a claim.
// Under the Appeals Modernization Act there are three review lanes (Supplemental Claim, Higher-Level Review, Board of
// Veterans' Appeals); filing within one year of the decision keeps the original effective date (the date back pay
// counts from). Keeps the decision, each issue and its evidence, the lane, works out the dates and drafts a
// statement in support of claim, a request for the claims file and a cover letter for new evidence. Kept as:
//
//   caseData.vaAppeal = { veteran, fileNumber, decisionOn, decisionBy: rating|hlr|supplemental|board, contested,
//     lane, filedOn, notes, issues: [{ id, issue, result: denied|low|granted, rating, wanted, evidence: [text] }] }
//
// Pure logic with no DOM code, shared by the browser (window.VaAppeal) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VaAppeal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd, 12)); if (x.getUTCDate() !== dd) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);
  const truthy = v => v === true || v === "true" || v === "on";

  const FROM = { rating: "A rating decision (the first decision on a claim)", supplemental: "A Supplemental Claim decision", hlr: "A Higher-Level Review decision", board: "A Board of Veterans' Appeals decision" };
  const RESULT = { denied: "Denied", low: "Rating too low", granted: "Granted (effective date or other issue)" };
  // The lanes. Short summaries: check va.gov/decision-reviews.
  const LANES = {
    supplemental: { label: "Supplemental Claim", form: "VA Form 20-0995", needs: "New and relevant evidence: something VA didn't have that tends to prove or disprove a point (a medical opinion, records, a statement).", when: "You have new evidence, or the law changed." },
    hlr: { label: "Higher-Level Review", form: "VA Form 20-0996", needs: "No new evidence. A more senior reviewer looks again at the same record for an error or a difference of opinion. You can ask for an informal conference to point out the error.", when: "VA made a mistake with the evidence it had." },
    "board-direct": { label: "Board appeal: Direct Review", form: "VA Form 10182", needs: "No new evidence and no hearing. A Veterans Law Judge reviews the record.", when: "You want a judge and the record is complete." },
    "board-evidence": { label: "Board appeal: Evidence Submission", form: "VA Form 10182", needs: "You can send new evidence within 90 days after filing. No hearing.", when: "You want a judge and have new evidence." },
    "board-hearing": { label: "Board appeal: Hearing", form: "VA Form 10182", needs: "A hearing with a Veterans Law Judge (virtual, video or in Washington), and you can send evidence at the hearing or within 90 days after. Usually the longest wait.", when: "Your own testimony matters (symptoms, events in service)." }
  };
  const EVIDENCE = ["Service treatment records", "Personnel records (DD-214, awards, assignments)", "VA medical records", "Private medical records", "Medical opinion (nexus letter) linking the condition to service", "Disability Benefits Questionnaire (DBQ) from a doctor", "Statements from people who know (buddy statements)", "My own statement"];
  const TEXT = ["veteran", "fileNumber", "notes"];
  const DATES = ["decisionOn", "filedOn"];

  function read(caseData) {
    const t = caseData && caseData.vaAppeal && typeof caseData.vaAppeal === "object" ? caseData.vaAppeal : {};
    const out = { decisionBy: FROM[t.decisionBy] ? t.decisionBy : "", lane: LANES[t.lane] ? t.lane : "", contested: t.contested === true,
      issues: (Array.isArray(t.issues) ? t.issues : []).filter(x => x && typeof x === "object" && str(x.issue)).map(x => ({
        id: str(x.id), issue: str(x.issue), result: RESULT[x.result] ? x.result : "denied", rating: str(x.rating), wanted: str(x.wanted),
        evidence: [...new Set((Array.isArray(x.evidence) ? x.evidence : []).map(str).filter(Boolean))] })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.vaAppeal = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("decisionBy" in f && str(f.decisionBy) && !FROM[f.decisionBy]) return { error: `decisionBy is one of: ${Object.keys(FROM).join(", ")}.` };
    if ("lane" in f && str(f.lane) && !LANES[f.lane]) return { error: `lane is one of: ${Object.keys(LANES).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("decisionBy" in f) t.decisionBy = str(f.decisionBy);
    if ("lane" in f) t.lane = str(f.lane);
    if ("contested" in f) t.contested = truthy(f.contested);
    save(caseData, t);
    return { record: t };
  }

  function addIssue(caseData, f = {}) {
    if (!str(f.issue)) return { error: "Name the issue (for example, tinnitus, PTSD rating, back condition)." };
    if (str(f.result) && !RESULT[f.result]) return { error: `result is one of: ${Object.keys(RESULT).join(", ")}.` };
    const t = read(caseData), x = { id: id(), issue: str(f.issue).slice(0, 300), result: RESULT[f.result] ? f.result : "denied", rating: str(f.rating).slice(0, 20), wanted: str(f.wanted).slice(0, 20), evidence: [] };
    t.issues.push(x);
    save(caseData, t);
    return { issue: x };
  }
  function updateIssue(caseData, iid, f = {}) {
    const t = read(caseData), x = t.issues.find(i => i.id === iid);
    if (!x) return { error: `No issue ${iid}.` };
    if ("result" in f && !RESULT[f.result]) return { error: `result is one of: ${Object.keys(RESULT).join(", ")}.` };
    ["issue", "result", "rating", "wanted"].forEach(k => { if (k in f) x[k] = str(f[k]); });
    if ("addEvidence" in f && str(f.addEvidence) && !x.evidence.includes(str(f.addEvidence))) x.evidence.push(str(f.addEvidence).slice(0, 300));
    if ("removeEvidence" in f) x.evidence = x.evidence.filter(e => e !== str(f.removeEvidence));
    save(caseData, t);
    return { issue: x };
  }
  function removeIssue(caseData, iid) {
    const t = read(caseData), n = t.issues.length;
    t.issues = t.issues.filter(x => x.id !== iid);
    if (t.issues.length === n) return { error: `No issue ${iid}.` };
    save(caseData, t);
    return { removed: iid };
  }

  /** Lanes open after this kind of decision (no HLR of an HLR, no Board appeal of a Board decision) */
  function lanesOpen(caseData) {
    const t = read(caseData);
    return Object.keys(LANES).filter(k => !(t.decisionBy === "hlr" && k === "hlr") && !(t.decisionBy === "board" && k.startsWith("board")));
  }

  function dates(caseData) {
    const t = read(caseData);
    if (!t.decisionOn) return { keepEffectiveBy: "", cavcBy: "" };
    return { keepEffectiveBy: t.contested ? addDays(t.decisionOn, 60) : addYears(t.decisionOn, 1), cavcBy: t.decisionBy === "board" ? addDays(t.decisionOn, 120) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [], open = lanesOpen(caseData);
    out.push("Accredited Veterans Service Organizations (VSOs, such as the DAV, VFW and American Legion), county veterans service officers and accredited agents help for free or for a limited fee. Information, not legal advice.");
    if (!t.decisionOn) out.push("Add the date on the decision letter. The time to ask for review counts from it.");
    if (d.keepEffectiveBy && !t.filedOn) {
      const left = daysBetween(today, d.keepEffectiveBy);
      out.push(left < 0 ? `The ${t.contested ? "60-day" : "one-year"} window to keep the effective date ended ${d.keepEffectiveBy}. You can still file a Supplemental Claim with new evidence, but back pay would usually start from the new filing date.`
        : `File a review by ${d.keepEffectiveBy} (${t.contested ? "60 days for a contested claim" : "one year from the decision"}) to keep the original effective date${left <= 30 ? `: ${left} day${left === 1 ? "" : "s"} left` : ""}.`);
    }
    if (d.cavcBy) out.push(d.cavcBy < today ? `The 120 days to appeal the Board decision to the Court of Appeals for Veterans Claims ended ${d.cavcBy}.` : `To appeal the Board decision to the Court of Appeals for Veterans Claims, file a Notice of Appeal with the Court by ${d.cavcBy} (120 days). Or file a Supplemental Claim with new evidence within a year.`);
    if (t.decisionBy === "hlr") out.push("A Higher-Level Review decision can't get another Higher-Level Review on the same issue. Use a Supplemental Claim or a Board appeal.");
    if (t.decisionBy === "board") out.push("After a Board decision, the choices are a Supplemental Claim or an appeal to the Court of Appeals for Veterans Claims.");
    if (t.lane && !open.includes(t.lane)) out.push(`${LANES[t.lane].label} isn't available after ${FROM[t.decisionBy].toLowerCase()}.`);
    if (t.lane === "supplemental" && t.issues.some(x => !x.evidence.length)) out.push("A Supplemental Claim needs new and relevant evidence for each issue. Add what you'll send for each.");
    if (t.lane === "hlr" && t.issues.some(x => x.evidence.length)) out.push("A Higher-Level Review looks only at the evidence VA already had; new evidence isn't considered. If you have new evidence, a Supplemental Claim or a Board evidence appeal fits better.");
    if (t.issues.some(x => x.result === "denied" && !x.evidence.some(e => /nexus|opinion/i.test(e)))) out.push("Many denials are for no link to service. A medical opinion that the condition is \"at least as likely as not\" caused or made worse by service often matters most.");
    out.push("Ask for your claims file (C-file) to see what VA had. You can choose a different lane for each issue.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const head = t => p(`<strong>Veteran:</strong> ${esc(t.veteran || "[name]")}. <strong>VA file number:</strong> ${esc(t.fileNumber || "[file number or last 4 of SSN]")}.`);
  const issueList = t => (t.issues.length ? `<ol style="margin: 0 0 12pt 1.5em;">${t.issues.map(x => `<li>${esc(x.issue)}: ${esc(RESULT[x.result])}${x.rating ? `, rated ${esc(x.rating)}` : ""}${x.wanted ? `; I ask for ${esc(x.wanted)}` : ""}.${x.evidence.length ? ` Evidence: ${x.evidence.map(esc).join("; ")}.` : ""}</li>`).join("")}</ol>` : p("[List each issue.]"));

  function statementHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p("<strong>Statement in support of claim</strong> (the text for VA Form 21-4138)") + head({ ...t, veteran: t.veteran || name }) +
      p(`About the decision dated ${t.decisionOn ? esc(longDate(t.decisionOn)) : "[date]"}${t.lane ? `, under review as a ${esc(LANES[t.lane].label)}` : ""}:`) + issueList(t) +
      p("[For each issue: what happened in service, when symptoms started, how the condition affects work and daily life now, and the treatment.]") +
      p("I certify that the statements above are true and correct to the best of my knowledge and belief.") +
      p(`${esc(t.veteran || name || "[Signature]")}<br>${esc(longDate(today))}`);
  }

  function cfileHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p("Department of Veterans Affairs<br>Claims Intake Center<br>[Address from va.gov]") +
      p("<strong>Re: Request for a copy of my claims file (Privacy Act and Freedom of Information Act)</strong>") + head({ ...t, veteran: t.veteran || name }) +
      p("Under the Privacy Act (5 U.S.C. § 552a) and the Freedom of Information Act (5 U.S.C. § 552), I ask for a complete copy of my VA claims file (C-file), including service treatment records, VA examination reports and medical opinions, and all evidence considered in my claims, in electronic form if possible.") +
      p(`[Some VA regional offices ask for VA Form 20-10206; you can send this request with it.] A copy of my ID is enclosed.`) +
      p("Sincerely,") + p(`${esc(t.veteran || name || "[Your name]")}<br>[Address, phone and email]`);
  }

  function coverHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), lane = LANES[t.lane];
    return p(esc(longDate(today))) + p(`Department of Veterans Affairs<br>${t.lane && t.lane.startsWith("board") ? "Board of Veterans' Appeals" : "Claims Intake Center"}<br>[Address]`) +
      p(`<strong>Re: ${lane ? `${esc(lane.label)} (${esc(lane.form)})` : "[Review lane and form]"}: new evidence</strong>`) + head({ ...t, veteran: t.veteran || name }) +
      p(`About the decision dated ${t.decisionOn ? esc(longDate(t.decisionOn)) : "[date]"}, I am sending the following evidence for each issue:`) + issueList(t) +
      p("Please consider this evidence and send me a decision on each issue.") +
      p("Sincerely,") + p(`${esc(t.veteran || name || "[Your name]")}<br>[Address, phone and email]`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "va-appeal", title, due, rule, steps: [], servedOn: t.decisionOn, method: "", count: 1, done: false }); };
    if (!t.filedOn) push("va-effective", "VA review: file to keep the effective date", d.keepEffectiveBy, t.contested ? "60 days from a contested-claim decision" : "One year from the decision (38 U.S.C. § 5110; 38 C.F.R. § 3.2500)");
    push("va-cavc", "Appeal a Board decision to the Court of Appeals for Veterans Claims", d.cavcBy, "120 days from the Board decision (38 U.S.C. § 7266)");
    return out;
  }

  return { FROM, RESULT, LANES, EVIDENCE, read, set, addIssue, updateIssue, removeIssue, lanesOpen, dates, warnings, statementHtml, cfileHtml, coverHtml, deadlineEntries };
});
