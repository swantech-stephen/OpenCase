// Notice of a constitutional challenge (#699): a party who argues that a statute is unconstitutional must file a notice
// and serve the attorney general so the government can defend it (Fed. R. Civ. P. 5.1; 28 U.S.C. § 2403). Finds drafts
// that attack a statute, records the statute and the challenge, warns when notice is missing, drafts the notice with
// its certificate of service, and puts the 60-day window for the attorney general to intervene on Deadlines.
// Georgia: O.C.G.A. § 9-4-7(c) requires serving the Attorney General in a declaratory action, and the question must be
// raised and ruled on below to be preserved for appeal. Pure logic shared with the tests; the window is
// open-constitutional-notice.js.
//   caseData.constitutionalNotice = { statute, level, challenge, paper, govParty, filedOn, servedOn, certifiedOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConstitutionalNotice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const LEVELS = { federal: "A federal statute", state: "A state statute", local: "A city or county ordinance" };
  const CHALLENGES = { facial: "On its face (in every case)", applied: "As applied to me" };
  const GOV = { none: "No", yes: "Yes, the government (or its agency or officer, in an official capacity) is a party" };
  const AG = { federal: "the Attorney General of the United States", state: "the state attorney general", local: "the state attorney general and the city or county attorney" };

  /** Read-only: never adds caseData.constitutionalNotice just by looking. */
  function state(caseData) {
    const v = caseData && caseData.constitutionalNotice && typeof caseData.constitutionalNotice === "object" ? caseData.constitutionalNotice : {};
    return { statute: str(v.statute), level: LEVELS[v.level] ? v.level : "state", challenge: CHALLENGES[v.challenge] ? v.challenge : "facial",
      paper: str(v.paper), govParty: GOV[v.govParty] ? v.govParty : "none", filedOn: iso(v.filedOn), servedOn: iso(v.servedOn), certifiedOn: iso(v.certifiedOn) };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (LEVELS[f.level]) v.level = f.level;
    if (CHALLENGES[f.challenge]) v.challenge = f.challenge;
    if (GOV[f.govParty]) v.govParty = f.govParty;
    for (const k of ["statute", "paper"]) if (k in f) v[k] = str(f[k]).slice(0, 400);
    for (const k of ["filedOn", "servedOn", "certifiedOn"]) if (k in f) v[k] = iso(f[k]);
    caseData.constitutionalNotice = v;
    return v;
  }

  const STATUTE = /(\d+\s+U\.?\s?S\.?\s?C\.?\s*(?:A\.?\s*)?§+\s*[\w.\-()]+|O\.?\s?C\.?\s?G\.?\s?A\.?\s*§+\s*[\w.\-()]+|[A-Z][\w.]*(?:\s[A-Z][\w.]*)*\s(?:Code|Stat\.?|Ann\.?)\s*§+\s*[\w.\-()]+|§+\s*\d[\w.\-()]*)/;
  const ATTACK = /\bunconstitutional\b|\bviolat\w*\s+(?:the\s+)?(?:\w+\s+){0,3}(?:Amendment|Constitution|Due Process|Equal Protection)/i;
  const plain = html => str(html).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&sect;/g, "§").replace(/\s+/g, " ");

  /** Drafts with a sentence that attacks a statute: [{ title, statute, sentence }] (first hit per draft). */
  function detect(caseData) {
    const out = [];
    for (const d of (caseData && Array.isArray(caseData.drafts) ? caseData.drafts : [])) {
      const sentences = plain(d && d.html).split(/(?<=[a-z0-9)\]]{2}[.;])\s+/); // not after "O.C.G.A." or "U.S.C."
      for (const s of sentences) {
        if (!ATTACK.test(s)) continue;
        const m = STATUTE.exec(s);
        if (!m) continue;
        out.push({ title: str(d.title) || "Untitled draft", statute: m[1].trim(), sentence: s.trim().slice(0, 300) });
        break;
      }
    }
    return out;
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const v = state(caseData), out = [], ga = str(l).toUpperCase() === "GA";
    if (!v.statute) out.push("Name the statute or ordinance you say is unconstitutional, with its section number.");
    if (v.govParty === "yes" && v.level !== "local") out.push("When the government that made the law is already a party, Rule 5.1 notice isn't required, but serving the attorney general anyway costs little.");
    else if (!v.filedOn) out.push(ga ? `File a notice of the constitutional question and serve it on ${AG[v.level]} when you file the paper that raises it.`
      : `File a notice of constitutional question and serve it on ${AG[v.level]} promptly when you file the paper that raises it (Fed. R. Civ. P. 5.1(a)).`);
    if (v.filedOn && !v.servedOn) out.push(`Serve the notice and the paper on ${AG[v.level]}${ga ? "" : " by certified or registered mail or by email to an address the office designates (Fed. R. Civ. P. 5.1(a)(2))"}.`);
    if (v.filedOn && !v.certifiedOn && !ga) out.push("The court must also certify the challenge to the attorney general (28 U.S.C. § 2403); remind the clerk if it hasn't.");
    const until = v.filedOn ? addDays([v.filedOn, v.certifiedOn].filter(Boolean).sort().pop(), 60) : "";
    if (until && until >= today && !ga) out.push(`The attorney general may intervene until ${until}. The court can't rule the law unconstitutional before then (Fed. R. Civ. P. 5.1(c)).`);
    if (ga) out.push("In a Georgia declaratory action, serve the Attorney General (O.C.G.A. § 9-4-7(c)). Raise the challenge clearly and get a ruling on it, or it may be lost on appeal.");
    out.push("Courts avoid constitutional questions when a case can be decided another way; lead with your other arguments. This is information, not legal advice.");
    return out;
  }

  function noticeHtml(caseData, { party = "Plaintiff", law: l = "US" } = {}) {
    const v = state(caseData), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`, ga = str(l).toUpperCase() === "GA";
    return [
      p(`${ga ? "" : "Under Fed. R. Civ. P. 5.1, "}${esc(party)} gives notice that ${esc(v.paper || "a paper filed in this case")} questions the constitutionality of ${esc(v.statute || "[statute]")}.`),
      p(`${esc(party)} contends that the ${v.level === "local" ? "ordinance" : "statute"} is unconstitutional ${v.challenge === "applied" ? `as applied to ${esc(party)}` : "on its face"}. The grounds are stated in the paper identified above, which is served with this notice.`),
      p(`This notice and the paper are being served on ${AG[v.level]} as stated in the certificate of service below, so that the government may ${ga ? "be heard" : "intervene under 28 U.S.C. § 2403 and Fed. R. Civ. P. 5.1(c)"}.`)
    ].join("");
  }
  function agServiceHtml(caseData, { date = todayIso() } = {}) {
    const v = state(caseData);
    return `<p style="margin: 0;">I certify that on ${esc(date)} I served this notice and the paper it identifies on ${AG[v.level]} by certified mail, return receipt requested${v.level === "federal" ? ", addressed to the Attorney General of the United States, U.S. Department of Justice, 950 Pennsylvania Avenue NW, Washington, DC 20530" : ", at the address published by that office"}.</p>`;
  }

  /** The window for the attorney general to intervene, for Deadlines (deadline-rules.js). */
  function deadlineEntries(caseData, { law: l = "US" } = {}) {
    const raw = caseData && caseData.constitutionalNotice;
    if (!raw || typeof raw !== "object" || str(l).toUpperCase() === "GA") return [];
    const v = state(caseData);
    if (!v.filedOn) return [];
    const from = [v.filedOn, v.certifiedOn].filter(Boolean).sort().pop();
    return [{ id: "constitutional-intervene", type: "event", kind: "constitutional-notice", title: "Attorney general's time to intervene ends", due: addDays(from, 60), rule: "Fed. R. Civ. P. 5.1(c)",
      steps: ["Until then the court may not enter a final judgment holding the law unconstitutional.", "Check whether the attorney general has appeared."], servedOn: from, method: "", count: 1, done: false }];
  }

  return { LEVELS, CHALLENGES, GOV, state, set, detect, warnings, noticeHtml, agServiceHtml, deadlineEntries };
});
