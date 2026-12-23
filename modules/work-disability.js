// Disability benefits through work (#1000): long-term or short-term disability insurance from an employer is usually an
// ERISA plan. A denial must be appealed to the plan first (at least 180 days for disability claims), the plan then has
// 45 days to decide (one 45-day extension), and if the case goes to court a judge usually looks only at the record from
// that appeal, so everything has to go in before the appeal closes. Keeps the plan and claim, the denial and its reason,
// the claim file request, evidence E1.. (what, from whom, sent or not), the appeal and decision dates, Social Security
// disability status, the plan's deadline to sue, documents (exhibits), and drafts a request for the claim file and plan
// documents, the appeal letter listing the evidence, and a request for more time to appeal.
//
//   caseData.workDisability = { plan, administrator, employer, claimNo, kind, disabledOn, lastWorked, monthly, reason,
//     denialOn, appealBy, fileAskedOn, fileReceivedOn, appealedOn, extended, decisionOn, result, ssdi, suitBy,
//     evidence: [{ id: E1, what, source, dated, sentOn }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.WorkDisability) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WorkDisability = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = { ltd: "Long-term disability", std: "Short-term disability", both: "Short-term, then long-term" };
  const REASONS = { proof: "Not enough medical proof", own: "Can do your own job", any: "Can do some other job (\"any occupation\")", preexisting: "Pre-existing condition", mental: "Mental health or self-reported limit", surveillance: "Surveillance or social media", review: "Paper review by the plan's doctor", ended: "Benefits stopped after being paid", other: "Other" };
  const RESULTS = { "": "Waiting", approved: "Approved", denied: "Denied again" };
  const SSDI = { none: "Haven't applied", applied: "Applied, waiting", approved: "Approved", denied: "Denied" };
  const APPEAL_DAYS = 180;   // 29 C.F.R. § 2560.503-1(h)(3)(i), (h)(4): at least 180 days to appeal a disability denial
  const DECIDE_DAYS = 45;    // § 2560.503-1(i)(3)(i): 45 days to decide a disability appeal, plus one 45-day extension
  const DATES = ["disabledOn", "lastWorked", "denialOn", "appealBy", "fileAskedOn", "fileReceivedOn", "appealedOn", "decisionOn", "suitBy"];
  const TEXT = ["plan", "administrator", "employer", "claimNo"];
  const TAG = "work-disability";

  function read(caseData) {
    const t = caseData && caseData.workDisability && typeof caseData.workDisability === "object" ? caseData.workDisability : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "ltd", reason: REASONS[t.reason] ? t.reason : "", result: RESULTS[t.result] !== undefined && t.result ? t.result : "",
      ssdi: SSDI[t.ssdi] ? t.ssdi : "none", monthly: stored(t.monthly), extended: t.extended === true,
      evidence: (Array.isArray(t.evidence) ? t.evidence : []).filter(x => x && x.id).map(x => ({ id: str(x.id), what: str(x.what), source: str(x.source), dated: date(x.dated), sentOn: date(x.sentOn) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.workDisability = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["kind", KINDS], ["reason", REASONS], ["ssdi", SSDI]]) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("result" in f && !(str(f.result) in RESULTS)) return { error: "result is approved or denied (or empty while waiting)." };
    for (const k of [...TEXT, ...DATES, "kind", "reason", "ssdi", "result"]) if (k in f) t[k] = str(f[k]);
    if ("monthly" in f) t.monthly = dollars(f.monthly);
    if ("extended" in f) t.extended = f.extended === true || f.extended === "true" || f.extended === "on";
    return { record: save(caseData, t) };
  }
  function addEvidence(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the record or statement is." };
    for (const k of ["dated", "sentOn"]) if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = read(caseData), x = { id: `E${t.evidence.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, what: str(f.what), source: str(f.source), dated: str(f.dated), sentOn: str(f.sentOn) };
    t.evidence.push(x); save(caseData, t); return { item: x };
  }
  function markSent(caseData, id, on) {
    if (!ISO.test(str(on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = t.evidence.find(y => y.id === id); if (!x) return { error: `No evidence ${id}.` };
    x.sentOn = str(on); save(caseData, t); return { item: x };
  }
  function removeEvidence(caseData, id) { const t = read(caseData), n = t.evidence.length; t.evidence = t.evidence.filter(x => x.id !== id); if (n === t.evidence.length) return { error: `No evidence ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const appealDue = t.appealBy || (t.denialOn ? addDays(t.denialOn, APPEAL_DAYS) : "");
    const decisionDue = t.appealedOn ? addDays(t.appealedOn, DECIDE_DAYS * (t.extended ? 2 : 1)) : "";
    const unsent = t.evidence.filter(x => !x.sentOn).map(x => x.id);
    const stage = t.result ? (t.result === "approved" ? "approved" : "final") : t.appealedOn ? "appealed" : t.denialOn ? "denied" : "claim";
    return { appealDue, decisionDue, unsent, stage, appealLate: stage === "denied" && !!appealDue && today > appealDue, decisionLate: stage === "appealed" && !!decisionDue && today > decisionDue };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    out.push("Disability coverage through a private employer is usually governed by ERISA (government and church plans usually aren't). You must appeal to the plan before going to court, and a court usually looks only at what is in the plan's file, so the appeal is where the case is won or lost.");
    if (A.stage === "denied") {
      out.push(`Appeal by ${A.appealDue}${t.appealBy ? " (the date in the denial letter)" : " (180 days after the denial; use the letter's date if it differs)"}. Missing it can end the claim.`);
      if (!t.fileAskedOn) out.push("Ask for the claim file and the plan documents now; the plan must provide them free (29 C.F.R. § 2560.503-1(h)(2)(iii)). You need the doctors' reviews and the policy wording to answer the denial.");
      else if (!t.fileReceivedOn) out.push("Waiting on the claim file. The plan administrator can be penalized for not sending plan documents within 30 days of a written request (29 U.S.C. § 1132(c)).");
      out.push("Don't rush the appeal: use the time to get detailed letters from treating doctors that answer the specific reason for denial, function or capacity tests, and statements from people who see your limits. Ask for an extension in writing if you need one.");
      if (A.appealLate) out.push(`The appeal date (${A.appealDue}) has passed. Ask the plan in writing whether it will accept a late appeal, and why it was late.`);
    }
    if (A.unsent.length && A.stage !== "approved" && A.stage !== "final") out.push(`Evidence not yet sent to the plan: ${A.unsent.join(", ")}. Anything not sent before the appeal decision usually can't be added later.`);
    if (t.reason === "review") out.push("If the plan relied on a doctor who never examined you, ask for that doctor's name and report, and have your doctor respond point by point.");
    if (t.reason === "any") out.push("Many plans change the test after 24 months from \"own occupation\" to \"any occupation\"; check the definition of disability in the policy and answer it with vocational evidence.");
    if (t.reason === "mental") out.push("Many policies limit mental health conditions to 24 months but not physical ones; if you have both, make sure the physical conditions are documented on their own.");
    if (A.stage === "appealed") {
      out.push(`The plan should decide by about ${A.decisionDue}${t.extended ? " (with its 45-day extension)" : " (45 days; it may take one 45-day extension with written notice)"}. If it relies on new evidence or a new reason, it must give it to you and let you respond first.`);
      if (A.decisionLate) out.push("The decision is late. If a plan doesn't follow the claim rules, the appeal may be treated as finished so you can go to court; ask a lawyer.");
    }
    if (t.ssdi === "approved") out.push("Social Security found you disabled. The plan must explain why it disagrees; point to the SSA decision. Most plans subtract SSDI from their payment, and may ask to be repaid for overlap.");
    if (t.ssdi === "none") out.push("Many plans require you to apply for Social Security disability. See Social Security disability appeal.");
    if (A.stage === "final") out.push(`The plan denied the appeal. The next step is usually a lawsuit in federal court${t.suitBy ? `, which the plan says must be filed by ${t.suitBy}` : "; check the policy for a deadline to sue, often 1 to 3 years"}. Many disability lawyers take these cases on contingency.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const head = t => p(`To: ${esc(t.administrator || t.plan) || "[plan administrator or insurer]"}`) + p(`Re: ${esc(t.plan) || "[plan name]"}${t.employer ? ` (${esc(t.employer)})` : ""}${t.claimNo ? `, claim ${esc(t.claimNo)}` : ""}`);
  function fileHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + head(t)
      + p(`Under 29 C.F.R. § 2560.503-1(h)(2)(iii) and 29 U.S.C. § 1024(b)(4), please send me, free of charge:`)
      + `<ol><li>My complete claim file, including every medical record, note, internal memo, vendor report, surveillance and phone log.</li><li>Every report or opinion from a doctor, nurse, vocational expert or other reviewer, with their names and qualifications.</li><li>The policy, the summary plan description and the plan document in effect when I became disabled${t.disabledOn ? ` (${longDate(t.disabledOn)})` : ""}.</li><li>Any internal guidelines, rules or protocols relied on in deciding my claim.</li></ol>`
      + p("Please send them within 30 days. This request does not start or stop any appeal period.") + sign(name);
  }
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + head(t)
      + p(`I appeal the ${t.denialOn ? `${longDate(t.denialOn)} ` : ""}decision ${t.reason === "ended" ? "ending" : "denying"} my ${esc(KINDS[t.kind].toLowerCase())} benefits${t.reason ? `, which was based on: ${esc(REASONS[t.reason].toLowerCase())}` : ""}.`)
      + p(`I have been unable to work${t.lastWorked ? ` since ${longDate(t.lastWorked)}` : ""} because of my condition. The enclosed evidence shows that I meet the policy's definition of disability.`)
      + p("Enclosed:") + `<ol>${(t.evidence.length ? t.evidence : [{ what: "[records and statements]" }]).map(x => `<li>${esc(x.what)}${x.source ? `, from ${esc(x.source)}` : ""}${x.dated ? `, dated ${esc(longDate(x.dated))}` : ""}</li>`).join("")}</ol>`
      + (t.ssdi === "approved" ? p("The Social Security Administration has found me disabled. Please explain any disagreement with that finding.") : "")
      + p("I ask for a full and fair review by someone who did not take part in the first decision, with a doctor of the right specialty. If you rely on any new evidence or reason, please send it to me and give me time to respond before you decide. Please put this letter and everything enclosed in the claim file.")
      + sign(name);
  }
  function extensionHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + head(t)
      + p(`My appeal of the ${t.denialOn ? `${longDate(t.denialOn)} ` : ""}denial is due ${A.appealDue ? longDate(A.appealDue) : "[date]"}. I ${t.fileReceivedOn ? "received" : "requested"} the claim file${t.fileAskedOn && !t.fileReceivedOn ? ` on ${longDate(t.fileAskedOn)} and have not received it` : ""}, and I am waiting for records and letters from my doctors.`)
      + p("Please confirm in writing that I may submit my appeal and evidence by [new date]. If you will not agree, please tell me promptly so I can file on time.")
      + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.stage === "denied" && A.appealDue) out.push({ id: "wdc-appeal", type: "deadline", kind: "work-disability", title: "Disability plan appeal due", due: A.appealDue, rule: t.appealBy ? "Date in the denial letter" : "180 days after the denial (29 C.F.R. § 2560.503-1(h)(4))", steps: ["Get the claim file, doctors' letters and all evidence in before this date."], servedOn: t.denialOn, method: "", count: 1, done: false });
    if (A.stage === "appealed" && A.decisionDue) out.push({ id: "wdc-decision", type: "deadline", kind: "work-disability", title: "Plan's appeal decision due", due: A.decisionDue, rule: t.extended ? "90 days (with one extension)" : "45 days after the appeal", steps: [], servedOn: t.appealedOn, method: "", count: 1, done: false });
    if (t.suitBy) out.push({ id: "wdc-suit", type: "deadline", kind: "work-disability", title: "Plan's deadline to sue", due: t.suitBy, rule: "Limitation in the policy", steps: ["Talk to a lawyer well before this date."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, REASONS, RESULTS, SSDI, APPEAL_DAYS, DECIDE_DAYS, TAG, read, set, addEvidence, markSent, removeEvidence, attachDocs, analysis, warnings, fileHtml, appealHtml, extensionHtml, deadlineEntries, money };
});
