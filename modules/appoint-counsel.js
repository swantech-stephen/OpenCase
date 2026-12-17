// Ask the court to appoint a lawyer (#710). In most civil cases there is no right to a lawyer, but a court can ask a
// volunteer to take the case (28 U.S.C. § 1915(e)(1) for someone allowed to proceed without paying fees; many courts
// run pro bono panels). Records what makes the case hard to handle alone and the efforts to find a lawyer, checks
// what courts usually weigh, and drafts the motion and a list of places to try first. Pure logic shared with the
// tests; the window is open-appoint-counsel.js.
//   caseData.counselRequest = { reasons: [key], details, contacts: [{ who, kind, on, answer }], filedOn, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AppointCounsel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /** What makes the case hard to handle alone, in the words of the factors courts usually weigh. */
  const REASONS = {
    complex: "The legal issues are complex",
    facts: "The facts need investigation I can't do (discovery, subpoenas, records)",
    experts: "The case needs expert testimony",
    credibility: "The case turns on conflicting testimony and cross-examination",
    incarcerated: "I am incarcerated or confined",
    disability: "A disability or health condition limits what I can do",
    language: "English is not my first language or reading is hard for me",
    education: "I have little education or legal experience",
    access: "I have little access to a law library, computer or the internet"
  };
  /** The same reasons, as sentences for the motion ("{p}" is the party). */
  const MOTION = {
    complex: "The legal issues in this case are complex.",
    facts: "The facts require investigation, including discovery, subpoenas and records, that {p} cannot carry out alone.",
    experts: "The case will likely require expert testimony.",
    credibility: "The case turns on conflicting testimony that will require skilled cross-examination.",
    incarcerated: "{p} is incarcerated or confined, which limits {p}'s ability to investigate and gather evidence.",
    disability: "{p} has a disability or health condition that limits {p}'s ability to litigate.",
    language: "{p} has limited English or reading ability.",
    education: "{p} has limited education and no legal training.",
    access: "{p} has limited access to a law library, a computer and the internet."
  };
  const KINDS = { legalAid: "Legal aid office", referral: "Lawyer referral service", lawyer: "Private lawyer", clinic: "Law school clinic", nonprofit: "Advocacy group", other: "Other" };
  const ANSWERS = { "": "No answer yet", declined: "Declined", noResponse: "Never answered", conflict: "Conflict of interest", cost: "Too expensive / contingency refused", ineligible: "Not eligible", other: "Other" };
  const OUTCOMES = { "": "Not decided yet", granted: "Granted", denied: "Denied", deniedWithout: "Denied without prejudice" };

  /** Places to try before asking the court. Names only: check the current contact details yourself. */
  const PLACES = {
    US: ["The court's pro se help desk or clinic, and whether it runs a pro bono panel", "Your local legal aid office (lawhelp.org lists them by state)", "Your state or local bar's lawyer referral service",
      "A law school clinic near the court", "Advocacy groups for your kind of claim (civil rights, disability, employment, housing, prisoners' rights)"],
    GA: ["Georgia Legal Services Program (outside metro Atlanta)", "Atlanta Legal Aid Society (metro Atlanta)", "The State Bar of Georgia's pro bono resources and local bar lawyer referral services",
      "Law school clinics (Emory, Georgia State, UGA, Mercer)", "GeorgiaLegalAid.org for help by topic and county"]
  };

  /** Read-only: never adds caseData.counselRequest just by looking. */
  function state(caseData) {
    const v = caseData && caseData.counselRequest && typeof caseData.counselRequest === "object" ? caseData.counselRequest : {};
    return { reasons: (Array.isArray(v.reasons) ? v.reasons : []).filter(r => REASONS[r]), details: str(v.details),
      contacts: (Array.isArray(v.contacts) ? v.contacts : []).filter(c => c && str(c.who)).map(c => ({ who: str(c.who), kind: KINDS[c.kind] ? c.kind : "other", on: iso(c.on), answer: ANSWERS[c.answer] != null ? c.answer || "" : "" })),
      filedOn: iso(v.filedOn), outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : "" };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (Array.isArray(f.reasons)) v.reasons = [...new Set(f.reasons.filter(r => REASONS[r]))];
    if ("details" in f) v.details = str(f.details).slice(0, 4000);
    if ("filedOn" in f) v.filedOn = iso(f.filedOn);
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    caseData.counselRequest = v;
    return v;
  }
  function toggleReason(caseData, key, on) {
    const v = state(caseData), has = v.reasons.includes(key);
    if (!REASONS[key]) return v;
    return set(caseData, { reasons: on === false || (on == null && has) ? v.reasons.filter(r => r !== key) : [...v.reasons, key] });
  }
  function addContact(caseData, c = {}) {
    if (!str(c.who)) return { error: "Name who you contacted." };
    const v = set(caseData, {});
    const item = { who: str(c.who).slice(0, 200), kind: KINDS[c.kind] ? c.kind : "other", on: iso(c.on), answer: ANSWERS[c.answer] != null ? c.answer || "" : "" };
    v.contacts.push(item);
    return { item };
  }
  function updateContact(caseData, i, f = {}) {
    const v = set(caseData, {}), c = v.contacts[Number(i)];
    if (!c) return v;
    if ("answer" in f && ANSWERS[f.answer] != null) c.answer = f.answer;
    if ("on" in f) c.on = iso(f.on);
    return v;
  }
  function removeContact(caseData, i) { const v = set(caseData, {}); v.contacts.splice(Number(i), 1); return v; }

  const feeWaived = caseData => { const o = caseData && caseData.feeWaiver && caseData.feeWaiver.outcome; return o === "granted" || o === "partial"; };

  function warnings(caseData, { law: l = "US" } = {}) {
    const v = state(caseData), out = [], ga = str(l).toUpperCase() === "GA";
    const tried = v.contacts.filter(c => c.answer && c.answer !== "");
    if (tried.length < 3) out.push(`Courts usually want to see real efforts to find a lawyer first. List at least three you contacted (you have ${tried.length} with an answer), with dates.`);
    if (!v.reasons.length) out.push("Pick what makes the case hard to handle alone. Courts weigh how complex the case is against your ability to present it.");
    if (!str(v.details)) out.push("Explain in your own words, with specifics: what you have tried to do, and what you couldn't (for example, records you couldn't get).");
    if (!ga && !feeWaived(caseData)) out.push("In federal court, 28 U.S.C. § 1915(e)(1) applies to people allowed to proceed without paying fees. If you haven't, apply for a fee waiver first (Case → Fee waiver).");
    if (ga) out.push("Georgia has no general statute for appointing a lawyer in a civil case; ask the clerk whether the court has a pro bono program, and contact the places below.");
    out.push("The court can only ask a lawyer to volunteer; it can't force one to take the case, and many requests are denied early in a case. If denied, you can ask again later if things change, for example once discovery or trial approaches.");
    if (v.outcome === "deniedWithout") out.push("Denied without prejudice means you can ask again later, especially if the case gets past motions to dismiss or heads to trial.");
    out.push("This is information, not legal advice.");
    return out;
  }

  function motionHtml(caseData, { law: l = "US", party = "Plaintiff" } = {}) {
    const v = state(caseData), ga = str(l).toUpperCase() === "GA", p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const out = [p(`${esc(party)}, proceeding without a lawyer, asks the Court to request that a lawyer represent ${esc(party)} in this case${ga ? "" : " under 28 U.S.C. § 1915(e)(1)"}${feeWaived(caseData) && !ga ? `, and states that ${esc(party)} has been allowed to proceed without prepaying fees` : ""}.`)];
    out.push(p(`1. <strong>Efforts to find a lawyer.</strong> ${v.contacts.length ? `${esc(party)} contacted the following before filing this motion:` : `[List each lawyer or program contacted, the date, and the answer.]`}`));
    if (v.contacts.length) out.push(`<ol style="margin: 0 0 0 0.75in;">${v.contacts.map(c => `<li>${esc(c.who)} (${esc(KINDS[c.kind].toLowerCase())})${c.on ? `, ${esc(c.on)}` : ""}: ${esc(c.answer ? ANSWERS[c.answer].toLowerCase() : "no answer yet")}.</li>`).join("")}</ol>`);
    out.push(p(`2. <strong>Why this case is hard to handle alone.</strong> ${v.reasons.length ? v.reasons.map(r => MOTION[r].split("{p}").join(esc(party))).join(" ") : "[What makes the case complex and what limits your ability to present it.]"}`));
    if (str(v.details)) out.push(p(esc(v.details)));
    out.push(p(`3. <strong>The claims have merit.</strong> [Briefly, why the claims are not frivolous, with cites to the complaint and any record.]`));
    out.push(p(`For these reasons, ${esc(party)} asks the Court to request a volunteer lawyer to represent ${esc(party)}, or, if the Court declines now, to deny the request without prejudice to renewing it later in the case.`));
    return out.join("");
  }

  function places(law) { return PLACES[str(law).toUpperCase() === "GA" ? "GA" : "US"].slice(); }

  return { REASONS, MOTION, KINDS, ANSWERS, OUTCOMES, PLACES, state, set, toggleReason, addContact, updateContact, removeContact, warnings, motionHtml, places };
});
