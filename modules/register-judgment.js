// Register a judgment from another court (#727). A money judgment has to be registered where the debtor's property is
// before it can be collected there: a federal judgment in another federal district (28 U.S.C. § 1963, once it's final
// by appeal or the appeal time has run, or the court orders it), or a judgment from another state under that state's
// Uniform Enforcement of Foreign Judgments Act (Georgia: O.C.G.A. § 9-12-130 et seq.: file an authenticated copy with
// an affidavit giving the debtor's and creditor's names and last known addresses; the clerk mails notice; no execution
// until 30 days after filing). Tracks the checklist and dates, warns when it's early or something is missing, and
// drafts the affidavit, the notice of filing or the federal request. Hands off to Judgment collection once registered.
// Pure logic shared with the tests; the window is open-register-judgment.js.
//   caseData.registerJudgment = { route: "federal"|"state", into, intoLaw, fromCourt, fromCase, enteredOn, amount,
//     appealPending, orderedOn, debtorName, debtorAddress, creditorName, creditorAddress, filedOn, noticeOn,
//     waitDays, checks: { [id]: true }, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RegisterJudgment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Dates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const roll = d => { const D = Dates(); return d && D && D.rollToCourtDay ? D.rollToCourtDay(d).date : d; };
  const isGA = law => str(law).toUpperCase() === "GA";

  const ROUTES = { federal: "A federal judgment, into another federal district", state: "A judgment from another state, into a court in this state" };
  const OUTCOMES = { "": "Not filed yet", filed: "Filed, waiting", registered: "Registered: can collect", stayed: "Stayed (appeal or motion pending)", challenged: "Debtor challenged it" };
  // Each check: { id, title, text, routes }.
  const CHECKS = [
    { id: "copy", title: "Certified copy of the judgment", routes: ["federal", "state"],
      text: { federal: "A certified copy from the court that entered it (the clerk's certification of a judgment to be registered in another district, form AO 451).", state: "An authenticated (exemplified) copy from the court that entered it: the clerk's attestation, the judge's certificate and the clerk's seal (28 U.S.C. § 1738)." } },
    { id: "final", title: "It's final", routes: ["federal", "state"],
      text: { federal: "The appeal was decided or the time to appeal ran out, or the court that entered it ordered registration for good cause.", state: "No appeal or motion pending that stops it; if one is, the court here can stay enforcement." } },
    { id: "affidavit", title: "Affidavit with names and addresses", routes: ["state"], text: { state: "The judgment creditor's affidavit with the debtor's and creditor's names and last known mailing addresses." } },
    { id: "fee", title: "Filing fee paid (or fee waiver)", routes: ["federal", "state"], text: { federal: "The registering court's fee for a judgment from another district.", state: "The clerk's fee for filing a foreign judgment, or a fee waiver if you qualify." } },
    { id: "notice", title: "Notice to the debtor", routes: ["state"], text: { state: "The clerk mails notice of the filing to the debtor's last known address; you may also mail it and file proof." } },
    { id: "wait", title: "Waiting period passed", routes: ["state"], text: { state: "No execution or garnishment until the waiting period after filing ends." } },
    { id: "lien", title: "Recorded where property is", routes: ["federal", "state"], text: { federal: "Record it where the debtor's real estate is to make a lien there.", state: "Record it where the debtor's real estate is to make a lien there." } }
  ];

  /** Read-only: never adds caseData.registerJudgment just by looking. Fills blanks from the case's own judgment. */
  function state(caseData) {
    const v = caseData && caseData.registerJudgment && typeof caseData.registerJudgment === "object" ? caseData.registerJudgment : {};
    const j = (caseData && caseData.judgment) || {}, info = (caseData && caseData.caseInfo) || {};
    const money = c => (c ? (Math.round(Number(c)) / 100).toFixed(2) : "");
    const checks = {};
    for (const c of CHECKS) if (v.checks && v.checks[c.id]) checks[c.id] = true;
    return {
      route: ROUTES[v.route] ? v.route : "state", into: str(v.into).slice(0, 300), intoLaw: str(v.intoLaw).toUpperCase().slice(0, 4),
      fromCourt: str(v.fromCourt || info.court).slice(0, 300), fromCase: str(v.fromCase || info.caseNumber).slice(0, 100),
      enteredOn: iso(v.enteredOn) || iso(j.enteredOn), amount: str(v.amount || money(j.amount)).slice(0, 30),
      appealPending: !!v.appealPending, orderedOn: iso(v.orderedOn),
      debtorName: str(v.debtorName || j.against).slice(0, 200), debtorAddress: str(v.debtorAddress).slice(0, 400),
      creditorName: str(v.creditorName).slice(0, 200), creditorAddress: str(v.creditorAddress).slice(0, 400),
      filedOn: iso(v.filedOn), noticeOn: iso(v.noticeOn),
      waitDays: v.waitDays === "" || v.waitDays == null || !Number.isFinite(Number(v.waitDays)) ? "" : Math.max(0, Math.min(365, Math.round(Number(v.waitDays)))),
      checks, outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : ""
    };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if ("route" in f && ROUTES[f.route]) v.route = f.route;
    for (const k of ["into", "fromCourt", "fromCase", "amount", "debtorName", "debtorAddress", "creditorName", "creditorAddress"]) if (k in f) v[k] = str(f[k]);
    if ("intoLaw" in f) v.intoLaw = str(f.intoLaw).toUpperCase().slice(0, 4);
    for (const k of ["enteredOn", "orderedOn", "filedOn", "noticeOn"]) if (k in f) v[k] = iso(f[k]);
    if ("appealPending" in f) v.appealPending = !!f.appealPending && f.appealPending !== "false";
    if ("waitDays" in f) v.waitDays = f.waitDays;
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    if (f.checks && typeof f.checks === "object") for (const [k, on] of Object.entries(f.checks)) { if (on) v.checks[k] = true; else delete v.checks[k]; }
    caseData.registerJudgment = v;
    return state(caseData);
  }
  function toggle(caseData, id, on) {
    if (!CHECKS.some(c => c.id === id)) return { error: `No checklist item ${id}.` };
    return set(caseData, { checks: { [id]: on } });
  }

  /** The checklist for the route, each with its text and whether it's done. */
  function checklist(caseData) {
    const v = state(caseData);
    return CHECKS.filter(c => c.routes.includes(v.route)).map(c => ({ id: c.id, title: c.title, text: c.text[v.route], done: !!v.checks[c.id] }));
  }

  function rule(v) {
    if (v.route === "federal") return "28 U.S.C. § 1963";
    return isGA(v.intoLaw) ? "O.C.G.A. § 9-12-130 et seq. (Uniform Enforcement of Foreign Judgments Law)" : "the state's Uniform Enforcement of Foreign Judgments Act";
  }
  /** Days to wait after filing before enforcing: entered, else Georgia's 30, else unknown (states differ, often 20 or 30). */
  function waitDays(v) {
    if (v.route === "federal") return 0;
    if (v.waitDays !== "") return v.waitDays;
    return isGA(v.intoLaw) ? 30 : null;
  }
  function dates(caseData) {
    const v = state(caseData), out = {};
    if (v.route === "federal" && v.enteredOn) out.appealEnds = roll(addDays(v.enteredOn, 30));
    if (v.route === "federal") out.canRegisterOn = v.orderedOn || out.appealEnds || "";
    const w = waitDays(v);
    if (v.filedOn && w != null) out.enforceFrom = w ? roll(addDays(v.filedOn, w)) : v.filedOn;
    return out;
  }

  function warnings(caseData, { today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const v = state(caseData), d = dates(caseData), out = [];
    if (!v.enteredOn) out.push("Add the date the judgment was entered.");
    if (!v.amount) out.push("Add the amount of the judgment.");
    if (v.route === "federal" && !v.orderedOn && d.appealEnds && today < d.appealEnds && !v.filedOn)
      out.push(`Too early for most cases: a federal judgment can be registered in another district once the appeal time ends (about ${d.appealEnds}; 60 days if the United States is a party), unless the court that entered it orders registration for good cause.`);
    if (v.appealPending) out.push(v.route === "federal" ? "An appeal is pending: registration usually waits for the appeal unless the court orders it." : "An appeal or motion is pending: the debtor can ask the court here to stay enforcement until it's decided, often with a bond.");
    if (v.route === "state") {
      if (!v.debtorName || !v.debtorAddress) out.push("The affidavit needs the debtor's name and last known mailing address.");
      if (!v.creditorName || !v.creditorAddress) out.push("The affidavit needs your name and mailing address as the judgment creditor.");
      if (waitDays(v) == null) out.push("Enter the waiting period after filing for this state (often 20 or 30 days); check its foreign judgments law.");
      if (d.enforceFrom && today < d.enforceFrom) out.push(`Don't start garnishment or execution before ${d.enforceFrom}.`);
      if (v.filedOn && !v.noticeOn) out.push("Note when notice of the filing was mailed to the debtor, and keep proof.");
    }
    if (!v.into) out.push("Name the court where the debtor's property is.");
    out.push("This is information, not legal advice. Check the receiving court's rules and fees.");
    return out;
  }

  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;
  const sig = o => `<p>${esc(o.name || "[Name]")}<br>${esc(o.party || "")}</p>`;
  function affidavitHtml(caseData, o = {}) {
    const v = state(caseData);
    return [
      para(`Personally appeared before the undersigned officer, ${esc(v.creditorName || o.name || "[Judgment creditor]")}, who, being sworn, states:`),
      para(`1. I am the judgment creditor in ${esc(v.fromCase ? `Case No. ${v.fromCase}` : "[case number]")} in ${esc(v.fromCourt || "[court that entered the judgment]")}, where a judgment was entered on ${esc(v.enteredOn || "[date]")} against ${esc(v.debtorName || "[debtor]")} for $${esc(v.amount || "[amount]")}.`),
      para("2. An authenticated copy of the judgment is filed with this affidavit."),
      para(`3. The name and last known mailing address of the judgment debtor: ${esc(v.debtorName || "[debtor]")}, ${esc(v.debtorAddress || "[address]")}.`),
      para(`4. The name and last known mailing address of the judgment creditor: ${esc(v.creditorName || "[creditor]")}, ${esc(v.creditorAddress || "[address]")}.`),
      para(`5. To my knowledge the judgment ${v.appealPending ? "is the subject of a pending appeal or motion, described here: [describe]" : "has not been satisfied, vacated or stayed, and no appeal is pending"}.`),
      para(`This affidavit is filed under ${esc(rule(v))}.`),
      sig(o), `<p>Sworn to and subscribed before me on ______________.<br><br>______________________<br>Notary Public</p>`
    ].join("");
  }
  function noticeHtml(caseData, o = {}) {
    const v = state(caseData), w = waitDays(v);
    return [
      `<p>To: ${esc(v.debtorName || "[debtor]")}, ${esc(v.debtorAddress || "[address]")}</p>`,
      para(`Please take notice that on ${esc(v.filedOn || "[date filed]")} a judgment entered against you on ${esc(v.enteredOn || "[date]")} in ${esc(v.fromCourt || "[court]")}${v.fromCase ? `, Case No. ${esc(v.fromCase)}` : ""}, for $${esc(v.amount || "[amount]")}, was filed in ${esc(v.into || "[this court]")} under ${esc(rule(v))}.`),
      para(`${w ? `No execution or other process to enforce it will issue until ${w} days after the filing date. ` : ""}The judgment creditor is ${esc(v.creditorName || "[creditor]")}, ${esc(v.creditorAddress || "[address]")}.`),
      sig(o)
    ].join("");
  }
  function federalRequestHtml(caseData, o = {}) {
    const v = state(caseData), d = dates(caseData);
    return [
      para(`${esc(o.party || "The judgment creditor")} asks the Clerk to register the judgment entered on ${esc(v.enteredOn || "[date]")} in ${esc(v.fromCourt || "[district court]")}${v.fromCase ? `, Case No. ${esc(v.fromCase)}` : ""}, against ${esc(v.debtorName || "[debtor]")} for $${esc(v.amount || "[amount]")}, under 28 U.S.C. § 1963.`),
      para(v.orderedOn ? `On ${esc(v.orderedOn)} the court that entered the judgment ordered that it may be registered in another district for good cause.`
        : `The judgment is final: ${v.appealPending ? "[state how the appeal was decided]" : `no appeal was taken and the time to appeal ended${d.appealEnds ? ` on or about ${esc(d.appealEnds)}` : ""}`}.`),
      para("A certified copy of the judgment (the clerk's certification on form AO 451) is attached. Once registered, the judgment has the same effect as a judgment of this court and may be enforced in the same way."),
      sig(o)
    ].join("");
  }

  function deadlineEntries(caseData) {
    const raw = caseData && caseData.registerJudgment;
    if (!raw || typeof raw !== "object") return [];
    const v = state(caseData), d = dates(caseData), out = [];
    if (d.enforceFrom && v.route === "state") out.push({ id: "rj-enforce", type: "court", kind: "other", title: "Registered judgment: enforcement can start", due: d.enforceFrom, rule: isGA(v.intoLaw) && v.waitDays === "" ? "O.C.G.A. § 9-12-130 et seq." : "",
      steps: ["Check no stay was filed.", "Then garnishment or execution (Judgment collection)."], servedOn: v.filedOn, method: "", count: 1, done: v.outcome === "registered" || !!v.checks.wait });
    if (v.route === "federal" && d.canRegisterOn && !v.filedOn) out.push({ id: "rj-register", type: "court", kind: "other", title: "Judgment can be registered in another district", due: d.canRegisterOn, rule: "28 U.S.C. § 1963",
      steps: ["Get the certified copy (AO 451) from the clerk.", "File it in the district where the property is."], servedOn: v.enteredOn, method: "", count: 1, done: false });
    return out;
  }

  return { ROUTES, OUTCOMES, CHECKS, state, set, toggle, checklist, rule, waitDays, dates, warnings, affidavitHtml, noticeHtml, federalRequestHtml, deadlineEntries };
});
