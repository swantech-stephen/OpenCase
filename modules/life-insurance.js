// Life insurance claim (#962). Claims are often delayed or denied for a misstatement on the application within the
// contestability period (often two years), a lapse for non-payment, an exclusion, or competing beneficiaries; an
// insurer facing a dispute may pay the money into court (interpleader). Coverage through work is usually governed by
// ERISA, which has its own appeal steps. This keeps the policy and the claim, each letter, the documents (exhibits),
// the appeal date, and drafts a request for the claim file and policy, an appeal, and an insurance department complaint.
//
//   caseData.lifeInsurance = { insurer, policyNo, insured, deathOn, issuedOn, faceAmount (cents), throughWork, state,
//     claimant, claimFiledOn, status, reason, decisionOn, appealBy, appealedOn, fileRequestedOn, paidOn,
//     paidAmount (cents), otherClaimants, docs: [uid], notes }
//
// Pure logic with no DOM code, shared by the browser (window.LifeInsurance) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LifeInsurance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const addYears = (d, n) => { const [y, m, day] = d.split("-"); return `${Number(y) + n}-${m}-${day}`; };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const CONTESTABLE_YEARS = 2;
  const ERISA_APPEAL_DAYS = 60;   // the minimum a work plan must allow to appeal a life insurance denial; use the letter's date if later
  const FOLLOW_UP_DAYS = 30;
  const STATUS = { pending: "Waiting on the insurer", paid: "Paid", denied: "Denied", delayed: "Delayed / more information asked", interpleader: "Paid into court (interpleader)" };
  const REASONS = {
    contestable: { label: "Misstatement on the application (contestability)", plain: "Within the contestable period (often 2 years from issue) the insurer may review the application and deny if it finds a material misstatement. Ask for the application and what exactly it says was wrong, and whether it mattered to the decision to insure." },
    lapse: { label: "Policy lapsed for non-payment", plain: "Policies usually have a grace period, and many states require a written lapse notice (and sometimes a notice to a named backup person) before a policy can lapse. Ask for the premium history and proof each notice was sent." },
    exclusion: { label: "An exclusion applies", plain: "Ask which exclusion, its exact words in the policy, and the facts the insurer relies on. Exclusions are read narrowly in many states." },
    beneficiary: { label: "Beneficiary dispute", plain: "When people claim the same money, the insurer may wait, or pay it into court and let a judge decide (interpleader). Gather the beneficiary designation and any change forms." },
    documents: { label: "Missing documents", plain: "Ask for a written list of exactly what is still needed, and send it in a way you can prove." },
    other: { label: "Other", plain: "" }
  };
  const DATES = ["deathOn", "issuedOn", "claimFiledOn", "decisionOn", "appealBy", "appealedOn", "fileRequestedOn", "paidOn"];
  const TEXT = ["insurer", "policyNo", "insured", "claimant", "otherClaimants", "notes"];

  function read(caseData) {
    const t = caseData && caseData.lifeInsurance && typeof caseData.lifeInsurance === "object" ? caseData.lifeInsurance : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), throughWork: !!t.throughWork, status: STATUS[t.status] ? t.status : "pending", reason: REASONS[t.reason] ? t.reason : "",
      faceAmount: stored(t.faceAmount), paidAmount: stored(t.paidAmount), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.lifeInsurance = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("status" in f && str(f.status) && !STATUS[f.status]) return { error: `status is one of ${Object.keys(STATUS).join(", ")}.` };
    if ("reason" in f && str(f.reason) && !REASONS[f.reason]) return { error: `reason is one of ${Object.keys(REASONS).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of [...TEXT, ...DATES, "status", "reason"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["faceAmount", "paidAmount"]) if (k in f) t[k] = dollars(f[k]);
    if ("throughWork" in f) t.throughWork = f.throughWork === true || f.throughWork === "true";
    if (t.status === "paid" && !t.paidOn && f.status === "paid") t.paidOn = todayIso();
    return { record: save(caseData, t) };
  }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }
  const TAG = "life-insurance";

  /** Whether death came within the contestable period, and the appeal date (the letter's, or 60 days for a work plan) */
  function analysis(caseData) {
    const t = read(caseData);
    const contestableUntil = t.issuedOn ? addYears(t.issuedOn, CONTESTABLE_YEARS) : "";
    const contestable = !!(contestableUntil && t.deathOn && t.deathOn < contestableUntil);
    const appealDue = t.appealBy || (t.status === "denied" && t.throughWork && t.decisionOn ? addDays(t.decisionOn, ERISA_APPEAL_DAYS) : "");
    const waiting = t.claimFiledOn && ["pending", "delayed"].includes(t.status) ? daysBetween(t.claimFiledOn, todayIso()) : 0;
    return { contestableUntil, contestable, appealDue, appealGuessed: !t.appealBy && !!appealDue, short: t.faceAmount && t.paidAmount && t.paidAmount < t.faceAmount ? t.faceAmount - t.paidAmount : 0, waiting };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (!t.insurer || !t.policyNo) out.push("Add the insurer and policy number. If you can't find the policy, the NAIC's free Life Insurance Policy Locator can search for one.");
    if (t.throughWork) out.push("Coverage through work is usually governed by ERISA: you must appeal to the plan first, and the appeal record is often all a court will look at later, so put every document in the appeal.");
    if (A.contestable) out.push(`Death came within ${CONTESTABLE_YEARS} years of the policy's issue date (${t.issuedOn}), so the insurer may review the application. That alone isn't a reason to deny.`);
    if (t.reason && REASONS[t.reason].plain) out.push(REASONS[t.reason].plain);
    if (t.claimFiledOn && ["pending", "delayed"].includes(t.status)) {
      const days = daysBetween(t.claimFiledOn, today);
      if (days >= FOLLOW_UP_DAYS) out.push(`The claim was filed ${days} days ago with no decision. Many states require payment within a set time after proof of death and interest if it's late; ask in writing for the status and what is still needed.`);
    }
    if (t.status === "denied" && A.appealDue && !t.appealedOn) out.push(today > A.appealDue ? `The appeal date ${A.appealDue} has passed; ask whether a late appeal is possible.` : `Appeal by ${A.appealDue}${A.appealGuessed ? " (60 days, the shortest a work plan may allow; use the date in the denial letter if it's later)" : ""}: ${daysBetween(today, A.appealDue)} days left.`);
    if (t.status === "denied" && !t.fileRequestedOn) out.push("Ask for the claim file, the application and the policy (or the plan documents, for coverage through work) before appealing.");
    if (t.otherClaimants || t.status === "interpleader") out.push("Someone else is claiming the money. If the insurer files an interpleader in court, you'll be served and must answer to protect your claim.");
    if (A.short) out.push(`Paid ${money(t.paidAmount)} of ${money(t.faceAmount)}: ask for a written explanation of the ${money(A.short)} difference (loans against the policy, premiums owed) and any interest.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const head = (t, today, re, to) => p(longDate(today)) + p(`To: ${to || esc(t.insurer) || "[insurance company], claims department"}`)
    + p(`Re: ${re}<br>Policy ${esc(t.policyNo) || "[number]"}, insured ${esc(t.insured) || "[name]"}${t.deathOn ? `, died ${longDate(t.deathOn)}` : ""}`);
  const sign = (t, name) => p(`${esc(name || t.claimant) || "[your name]"}, beneficiary<br>[address, phone, email]`);
  function fileRequestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Request for the claim file and policy")
      + p("Please send me, as the beneficiary and claimant:") + `<ul><li>The complete policy, including the application and every rider and amendment</li><li>The beneficiary designation and any change forms</li><li>The premium payment history and any lapse or grace period notices, with proof they were sent</li><li>The complete claim file, including notes and every document relied on</li>${t.throughWork ? "<li>The plan document and summary plan description (29 U.S.C. § 1024(b)(4)), and every document relevant to my claim (29 C.F.R. § 2560.503-1)</li>" : ""}</ul>`
      + p("Please also tell me in writing the status of the claim and anything still needed to decide it.") + sign(t, name);
  }
  function appealHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), R = REASONS[t.reason];
    const why = t.reason === "contestable" ? "The insurer has not shown a misstatement that was material to its decision to issue the policy."
      : t.reason === "lapse" ? "The policy did not lapse: the required grace period and written lapse notices were not given, or premiums were paid."
      : t.reason === "exclusion" ? "The exclusion does not apply to the facts of the death, read as written."
      : t.reason === "beneficiary" ? "I am the proper beneficiary under the designation in effect at the time of death."
      : t.reason === "documents" ? "Every document requested has been provided; copies are enclosed again."
      : "[Why the denial is wrong]";
    return head(t, today, `Appeal of the claim denial${t.decisionOn ? ` dated ${longDate(t.decisionOn)}` : ""}`)
      + p(`I appeal the denial of my claim${t.faceAmount ? ` for ${money(t.faceAmount)}` : ""}${R ? `, based on: ${esc(R.label.toLowerCase())}` : ""}. ${why}`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : p("Enclosed: [documents]"))
      + p(`Please reverse the denial and pay the benefit${t.throughWork ? ". Under ERISA, I ask for a full and fair review by someone not involved in the first decision" : ", with any interest owed under state law"}.`) + sign(t, name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return head(t, today, "Consumer complaint: life insurance claim", `${esc(t.state) || "[state]"} Department of Insurance, consumer services`)
      + p(`Company: ${esc(t.insurer) || "[insurer]"}. Claim filed ${t.claimFiledOn ? longDate(t.claimFiledOn) : "[date]"}. Status: ${esc(STATUS[t.status])}${t.reason ? ` (${esc(REASONS[t.reason].label)})` : ""}.${A.waiting ? ` Waiting ${A.waiting} days.` : ""}`)
      + p("I ask the department to review how this claim has been handled and whether the company has followed the state's prompt-payment and claim-handling rules.") + sign(t, name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (t.status === "denied" && A.appealDue && !t.appealedOn) out.push({ id: "lfi-appeal", type: "deadline", kind: "life-insurance", title: "Appeal the life insurance denial", due: A.appealDue, rule: t.appealBy ? "Date in the denial letter" : "60 days from the denial (shortest a work plan may allow)", steps: ["Ask for the claim file, then draft the appeal from Life insurance claim."], servedOn: t.decisionOn, method: "", count: 1, done: false });
    if (t.claimFiledOn && ["pending", "delayed"].includes(t.status)) out.push({ id: "lfi-follow", type: "deadline", kind: "life-insurance", title: "Ask about the life insurance claim", due: addDays(t.claimFiledOn, FOLLOW_UP_DAYS), rule: `${FOLLOW_UP_DAYS} days after filing`, steps: ["Ask in writing for the status and what is still needed."], servedOn: t.claimFiledOn, method: "", count: 1, done: false });
    return out;
  }

  return { STATUS, REASONS, TAG, CONTESTABLE_YEARS, read, set, attachDocs, analysis, warnings, fileRequestHtml, appealHtml, complaintHtml, deadlineEntries, money };
});
