// Subpoena a person or records in another state (#760). In a state case, a subpoena only reaches people in that
// state: most states use the Uniform Interstate Depositions and Discovery Act (UIDDA, Georgia's is O.C.G.A.
// § 24-13-110 and following), where the clerk in the other person's county issues a local subpoena from yours; a state
// without it needs a commission or letters rogatory. In a federal case a subpoena can be served anywhere in the
// country, but the place to comply must be within 100 miles of where the person lives, works or regularly does
// business (Fed. R. Civ. P. 45(b)(2), 45(c)). Kept on the subpoena (Subpoenas) as:
//
//   subpoena.foreign = { state, county, uidda: "yes"|"no"|"", requestedOn, issuedOn, localCaseNo, place }
//
// Pure logic with no DOM code, shared by the browser (window.OutOfStateSubpoena) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OutOfStateSubpoena = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const sp = () => (isNode ? require("./subpoenas") : self.Subpoenas);
  const jur = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const states = () => (jur().ALL_STATES || []).filter(s => s.id !== "US");
  const nameOf = id => (states().find(s => s.id === id) || {}).name || id;

  /** The state in an address: "Atlanta, GA 30303", "Nashville, Tennessee 37201" → "GA", "TN" (or "") */
  function stateOf(address) {
    const a = str(address);
    if (!a) return "";
    const codes = new Set(states().map(s => s.id));
    const m = a.match(/\b([A-Z]{2})\.?\s*,?\s*\d{5}(?:-\d{4})?\b/) || a.match(/,\s*([A-Z]{2})\s*$/m);
    if (m && codes.has(m[1])) return m[1];
    const byName = [...states()].sort((x, y) => y.name.length - x.name.length).find(s => new RegExp(`\\b${s.name.replace(/ /g, "\\s+")}\\b`, "i").test(a));
    return byName ? byName.id : "";
  }

  const isFederal = caseData => str((caseData.caseInfo || {}).jurisdiction).toUpperCase() === "US";
  /** The case's own state: the jurisdiction, or for a federal case the state named in the court ("District of Georgia") */
  function caseState(caseData) {
    const info = caseData.caseInfo || {}, j = str(info.jurisdiction).toUpperCase();
    if (j && j !== "US" && states().some(s => s.id === j)) return j;
    return stateOf(`${str(info.court)} ${str(info.state)}`);
  }

  function foreign(s) {
    const f = s.foreign && typeof s.foreign === "object" ? s.foreign : {};
    s.foreign = f;
    return f;
  }

  function set(caseData, id, fields = {}) {
    const s = sp().find(caseData, id);
    if (!s) return { error: `No subpoena ${id}.` };
    const f = foreign(s);
    if ("state" in fields) { const v = str(fields.state).toUpperCase(); if (v && !states().some(x => x.id === v)) return { error: "Pick a state." }; f.state = v; }
    if ("uidda" in fields) f.uidda = ["yes", "no"].includes(fields.uidda) ? fields.uidda : "";
    for (const k of ["requestedOn", "issuedOn"]) if (k in fields) { const v = str(fields[k]); if (v && !isDate(v)) return { error: "Dates are YYYY-MM-DD." }; f[k] = v; }
    ["county", "localCaseNo", "place"].forEach(k => { if (k in fields) f[k] = str(fields[k]).slice(0, 200); });
    return { subpoena: s, foreign: f };
  }

  /** Where the person is and what that means: { recipientState, caseState, federal, outOfState, path, steps, warnings } */
  function review(caseData, id) {
    const s = sp().find(caseData, id);
    if (!s) return { error: `No subpoena ${id}.` };
    const f = foreign(s), federal = isFederal(caseData);
    const recipientState = f.state || stateOf(s.address), home = caseState(caseData);
    const outOfState = !!(recipientState && home && recipientState !== home);
    const warnings = [], steps = [];
    let path = "local";
    if (federal) {
      path = "federal";
      steps.push(
        { id: "issue", text: "The subpoena is issued from the court where your case is pending, even for a person in another state", done: !!s.issuedOn },
        { id: "place", text: `Set the place to comply within 100 miles of where ${s.recipient || "they"} live, work or regularly do business${s.kind === "documents" ? " (for documents, delivery by mail or email avoids travel)" : ""}`, done: !!str(f.place || s.place) },
        { id: "serve", text: "Serve it anywhere in the United States, with the witness fee and mileage if they must attend", done: !!s.serviceId });
      warnings.push("A motion to compel or to quash goes to the federal court for the district where compliance is required, which may not be your court (Fed. R. Civ. P. 45(d)(2)(B)(i), 45(f)).");
    } else if (outOfState) {
      path = f.uidda === "no" ? "commission" : "uidda";
      if (path === "uidda") steps.push(
        { id: "check", text: `Confirm ${nameOf(recipientState)} has adopted the Uniform Interstate Depositions and Discovery Act (search "${nameOf(recipientState)} UIDDA" or ask that clerk)`, done: f.uidda === "yes" },
        { id: "request", text: `Send your subpoena (the "foreign subpoena") to the clerk of court in ${f.county ? `${f.county} County, ` : "the county where the person is, "}${nameOf(recipientState)}, with any fee and a request to issue a local subpoena`, done: !!f.requestedOn },
        { id: "issued", text: "The clerk issues a subpoena under that state's rules with the same terms; note its local case number", done: !!f.issuedOn },
        { id: "serve", text: `Serve it under ${nameOf(recipientState)}'s rules (who can serve, fees and mileage, time to comply)`, done: !!s.serviceId });
      else steps.push(
        { id: "motion", text: `Ask your court for a commission or letters rogatory to take discovery in ${nameOf(recipientState)}`, done: !!f.requestedOn },
        { id: "local", text: `Then file it with a court in ${nameOf(recipientState)} under that state's procedure for out-of-state discovery`, done: !!f.issuedOn },
        { id: "serve", text: `Serve under ${nameOf(recipientState)}'s rules`, done: !!s.serviceId });
      warnings.push(`A ${nameOf(home)} subpoena served on a person in ${nameOf(recipientState)} usually can't be enforced there by itself.`);
      if (path === "uidda") warnings.push(`Under the UIDDA, you don't need to hire a lawyer in ${nameOf(recipientState)} to have the subpoena issued; any motion to enforce, quash or modify it goes to the court in ${nameOf(recipientState)} and follows its rules.`);
    }
    if (!recipientState) warnings.push("Add the recipient's address with the state (or pick the state) to check whether the subpoena crosses state lines.");
    warnings.push("This is information, not legal advice.");
    return { id: s.id, recipient: s.recipient, recipientState, caseState: home, federal, outOfState, path, steps, warnings, foreign: f };
  }

  /** Subpoenas whose recipient is in another state (state cases) — for the Subpoenas list badge and the agent */
  const crossing = caseData => isFederal(caseData) ? [] : sp().list(caseData).filter(s => !s.closed).map(s => review(caseData, s.id)).filter(r => r.outOfState);

  /** The cover letter to the clerk in the other state, asking for a local subpoena under its UIDDA */
  function clerkRequestHtml(caseData, id, { sender = "" } = {}) {
    const s = sp().find(caseData, id), r = review(caseData, id);
    if (!s || r.error) return "";
    const info = caseData.caseInfo || {}, f = r.foreign, there = nameOf(r.recipientState);
    return [
      `<p>Clerk of Court<br>${esc(f.county ? `${f.county} County` : "[County]")}, ${esc(there)}</p>`,
      `<p>Re: Request to issue a subpoena under the Uniform Interstate Depositions and Discovery Act<br>${esc(info.plaintiff || "[Plaintiff]")} v. ${esc(info.defendant || "[Defendant]")}, ${esc(info.court || "[Court]")}, ${esc(nameOf(r.caseState))}${info.caseNumber ? `, Case No. ${esc(info.caseNumber)}` : ""}</p>`,
      `<p>Dear Clerk:</p>`,
      `<p>Enclosed is a subpoena issued in the case above, pending in ${esc(nameOf(r.caseState))}, directed to ${esc(s.recipient)}${s.address ? `, ${esc(s.address).replace(/\n/g, ", ")}` : ""}. I ask that your office issue a subpoena under ${esc(there)}'s Uniform Interstate Depositions and Discovery Act incorporating its terms, so that it can be served in ${esc(there)}.</p>`,
      `<p>The subpoena asks for ${esc(sp().KINDS[s.kind].toLowerCase())}${s.items.length ? `: ${s.items.map(esc).join("; ")}` : ""}${s.dueOn ? `, by ${esc(s.dueOn)}` : ""}.</p>`,
      `<p>Enclosed are the foreign subpoena, a proposed ${esc(there)} subpoena with the same terms, and the filing fee, if any. The names, addresses and telephone numbers of all counsel of record and unrepresented parties are listed on the attached page, as the Act requires.</p>`,
      `<p>Please let me know if anything else is needed.</p>`,
      `<p>Sincerely,<br><br>${esc(sender || "____________________")}</p>`
    ].join("\n");
  }

  return { stateOf, caseState, isFederal, set, review, crossing, clerkRequestHtml };
});
