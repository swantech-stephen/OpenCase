// Name change petition (#815): the person, current and new name, the state's steps to check (publication, waiting
// period, fingerprints, notice to the other parent for a child), dates computed from the filing, and the agencies to
// update after the order. Use the court's own forms where it has them. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NameChange = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATES = {
    GA: { name: "Georgia", law: "O.C.G.A. § 19-12-1", court: "superior court of the county where you live", publishWeeks: 4, publishWithinDays: 7, hearingAfterDays: 30, fingerprints: false, note: "Publish the notice in the county's legal newspaper within 7 days of filing, once a week for 4 weeks; the court may hear it 30 days after filing." },
    FL: { name: "Florida", law: "Fla. Stat. § 68.07", court: "circuit court of the county where you live", publishWeeks: 0, publishWithinDays: null, hearingAfterDays: null, fingerprints: true, note: "Adults must be fingerprinted for a background check; there is usually no newspaper notice." },
    CA: { name: "California", law: "Cal. Code Civ. Proc. §§ 1275–1279.6", court: "superior court of the county where you live", publishWeeks: 4, publishWithinDays: null, hearingAfterDays: 42, fingerprints: false, note: "The court sets a hearing 6 to 12 weeks out and the order to show cause is published once a week for 4 weeks; publication isn't required for a change to match gender identity." },
    TX: { name: "Texas", law: "Tex. Fam. Code ch. 45", court: "district or county court of the county where you live", publishWeeks: 0, publishWithinDays: null, hearingAfterDays: null, fingerprints: true, note: "Adults file a fingerprint card with the petition, with some exceptions." },
    NC: { name: "North Carolina", law: "N.C. Gen. Stat. ch. 101", court: "clerk of superior court of the county where you live", publishWeeks: 0, publishWithinDays: null, hearingAfterDays: 10, fingerprints: false, note: "Notice is posted at the courthouse for 10 days before filing; adults give proof of good character and a criminal record check." },
    US: { name: "Another state", law: "the state's name change law", court: "the court that handles name changes where you live", publishWeeks: 0, publishWithinDays: null, hearingAfterDays: null, fingerprints: false, note: "Look up the court's name change forms and steps." }
  };
  const AGENCIES = ["Social Security", "Driver's license or ID", "Passport", "Banks and credit cards", "Employer and payroll", "Voter registration", "Insurance", "Utilities and phone", "School or college records", "Professional licenses"];

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const arr = v => (Array.isArray(v) ? v : []);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);

  const TEXT = ["county", "currentName", "newName", "reason", "otherParent", "newspaper", "address"];
  const DATES = ["filedOn", "publishStartOn", "hearingOn", "orderOn"];
  function read(caseData) {
    const t = caseData && caseData.nameChange && typeof caseData.nameChange === "object" ? caseData.nameChange : {};
    const out = { state: STATES[t.state] ? t.state : "", person: t.person === "child" ? "child" : "adult", otherParentConsents: !!t.otherParentConsents, agencies: arr(t.agencies) };
    TEXT.concat(DATES).forEach(k => { out[k] = t[k] || ""; });
    return out;
  }
  function store(caseData) {
    if (!caseData.nameChange || typeof caseData.nameChange !== "object") caseData.nameChange = {};
    return caseData.nameChange;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    if (fields.state && !STATES[fields.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (fields.person && !["adult", "child"].includes(fields.person)) return { error: "Person is adult or child." };
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    TEXT.concat(DATES, ["state", "person"]).forEach(k => { if (fields[k] !== undefined) t[k] = str(fields[k]); });
    if (fields.otherParentConsents !== undefined) t.otherParentConsents = !(fields.otherParentConsents === false || fields.otherParentConsents === "false");
    if (fields.orderOn && !arr(t.agencies).length) seedAgencies(caseData);
    return { change: read(caseData) };
  }
  function seedAgencies(caseData) {
    const t = store(caseData); t.agencies = arr(t.agencies);
    const have = new Set(t.agencies.map(a => a.name));
    AGENCIES.filter(n => !have.has(n)).forEach(name => t.agencies.push({ id: nextId(t.agencies, "G"), name, doneOn: "" }));
    return read(caseData).agencies;
  }
  function addAgency(caseData, name) {
    if (!str(name)) return { error: "Which agency or company?" };
    const t = store(caseData); t.agencies = arr(t.agencies);
    const a = { id: nextId(t.agencies, "G"), name: str(name), doneOn: "" };
    t.agencies.push(a);
    return { agency: a };
  }
  function setAgency(caseData, id, doneOn) {
    const a = arr(store(caseData).agencies).find(x => x.id === id);
    if (!a) return { error: `No agency ${id}.` };
    if (doneOn && !isDate(doneOn)) return { error: "The date should be YYYY-MM-DD." };
    a.doneOn = str(doneOn);
    return { agency: a };
  }
  function removeAgency(caseData, id) {
    const t = store(caseData), before = arr(t.agencies).length;
    t.agencies = arr(t.agencies).filter(x => x.id !== id);
    return t.agencies.length !== before;
  }

  /** Dates from the filing: publish by, publication ends, earliest hearing */
  function timeline(caseData) {
    const t = read(caseData), s = STATES[t.state];
    if (!s || !t.filedOn) return { publishBy: "", publishEnds: "", hearingFrom: "" };
    const publishBy = s.publishWeeks && s.publishWithinDays != null ? addDays(t.filedOn, s.publishWithinDays) : "";
    const start = t.publishStartOn || publishBy;
    const publishEnds = s.publishWeeks && start ? addDays(start, (s.publishWeeks - 1) * 7) : "";
    const hearingFrom = s.hearingAfterDays != null ? addDays(t.filedOn, s.hearingAfterDays) : "";
    return { publishBy, publishEnds, hearingFrom };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], tl = timeline(caseData), out = [];
    if (!t.state) out.push("Pick the state; each has its own steps.");
    if (!t.currentName || !t.newName) out.push("Enter the current and the new name exactly as they should appear on the order.");
    if (t.person === "child") {
      if (!t.otherParent) out.push("For a child, name both parents; the other parent usually must consent or be given notice.");
      else if (!t.otherParentConsents) out.push(`${t.otherParent} hasn't consented; they usually must be served and can object at a hearing.`);
    }
    if (s && s.fingerprints && t.person === "adult") out.push("Fingerprints for a background check are usually required with the petition.");
    if (s && s.publishWeeks && t.filedOn && !t.publishStartOn) out.push(tl.publishBy && tl.publishBy < today ? `Publication should have started by ${tl.publishBy}; call the newspaper and the clerk.` : `Arrange publication${tl.publishBy ? ` by ${tl.publishBy}` : ""}: ${s.publishWeeks} weeks in the legal newspaper. Get the publisher's affidavit for the court.`);
    if (t.hearingOn && tl.hearingFrom && t.hearingOn < tl.hearingFrom) out.push(`The hearing ${t.hearingOn} is earlier than ${tl.hearingFrom}; check the waiting period with the clerk.`);
    if (t.orderOn) {
      const left = t.agencies.filter(a => !a.doneOn);
      if (left.length) out.push(`Still to update: ${left.map(a => a.name).join(", ")}. Order several certified copies; Social Security first, then the driver's license.`);
    }
    if (s) out.push(`To check: ${s.law}. File in the ${s.court}. ${s.note}`);
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const cur = t => esc(t.currentName || "[current name]"), nu = t => esc(t.newName || "[new name]");

  function petitionOutlineHtml(caseData) {
    const t = read(caseData), s = STATES[t.state] || STATES.US;
    return `<h2>Outline: petition to change name</h2>
<p><em>Use the court's own form if it has one. This outline lists what such a petition usually covers.</em></p>
<p>In the ${esc(s.court.replace(/ of the county where you live$/, ""))}${t.county ? ` of ${esc(t.county)} County` : ""}, ${esc(s.name === "Another state" ? "[State]" : s.name)}</p>
<p><strong>In re the name change of ${cur(t)}</strong></p>
<ol>
<li><strong>Petitioner:</strong> ${t.person === "child" ? `[parent's name], parent of the minor child ${cur(t)}` : cur(t)}${t.address ? `, residing at ${esc(t.address)}` : ""}${t.county ? `, ${esc(t.county)} County` : ""}.</li>
<li><strong>Name requested:</strong> ${nu(t)}.</li>
<li><strong>Reason:</strong> ${esc(t.reason || "[the reason, such as marriage, divorce, family name, or personal preference]")}.</li>
<li><strong>Not for a bad purpose:</strong> the change is not sought to avoid debts, hide a criminal record, or defraud anyone.</li>
${t.person === "child" ? `<li><strong>Other parent:</strong> ${esc(t.otherParent || "[name]")}${t.otherParentConsents ? " consents; written consent attached." : " has been or will be served with notice."} The change is in the child's best interest because [reasons].</li>` : ""}
${s.fingerprints ? "<li><strong>Background check:</strong> fingerprints submitted as required.</li>" : ""}
${s.publishWeeks ? `<li><strong>Notice:</strong> published once a week for ${s.publishWeeks} weeks${t.newspaper ? ` in ${esc(t.newspaper)}` : ""}; the publisher's affidavit will be filed.</li>` : ""}
<li><strong>Request:</strong> an order changing the name from ${cur(t)} to ${nu(t)}.</li>
</ol>
<p><em>${esc(s.law)}. Information, not legal advice.</em></p>`;
  }

  function publicationNoticeHtml(caseData) {
    const t = read(caseData), s = STATES[t.state] || STATES.US;
    return `<p style="text-align:center"><strong>NOTICE OF PETITION TO CHANGE NAME</strong></p>
<p>Notice is given that ${t.person === "child" ? `a petition was filed on behalf of the minor child ${cur(t)}` : `${cur(t)} filed a petition`}${t.filedOn ? ` on ${esc(fmt(t.filedOn))}` : ""} in the ${esc(s.court.replace(/ of the county where you live$/, ""))}${t.county ? ` of ${esc(t.county)} County` : ""} asking to change the name to ${nu(t)}. Any interested person may file an objection with the court${t.hearingOn ? ` before the hearing on ${esc(fmt(t.hearingOn))}` : " within the time the law allows"}.</p>
<p>${cur(t)}, Petitioner</p>`;
  }

  function agencyLetterHtml(caseData, id, { today = todayIso() } = {}) {
    const t = read(caseData), a = t.agencies.find(x => x.id === id);
    return `<p>${esc(fmt(today))}</p><p>${esc(a ? a.name : "[Agency or company]")}<br>[Address]</p>
<p><strong>Re: Change of name on my records</strong></p>
<p>My name was changed from ${cur(t)} to ${nu(t)} by court order${t.orderOn ? ` dated ${esc(fmt(t.orderOn))}` : ""}. A certified copy of the order is enclosed. Please update my name on all records and accounts and send confirmation. [Account or reference number.]</p>
<p>Sincerely,<br><br>${nu(t)}</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), tl = timeline(caseData), out = [];
    if (tl.publishBy && !t.publishStartOn && tl.publishBy >= today) out.push({ id: "name-publish", type: "filing", kind: "name-change", title: "Start publishing the name change notice", due: tl.publishBy, rule: `${STATES[t.state].law}: within ${STATES[t.state].publishWithinDays} days of filing`, steps: ["Send the notice to the county's legal newspaper and ask for the publisher's affidavit."], servedOn: t.filedOn, method: "", count: 1, done: false });
    if (t.hearingOn && t.hearingOn >= today) out.push({ id: "name-hearing", type: "watch", kind: "name-change", title: "Name change hearing", due: t.hearingOn, rule: "Hearing date from the court", steps: ["Bring ID, the publisher's affidavit and any consent."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { STATES, AGENCIES, read, set, seedAgencies, addAgency, setAgency, removeAgency, timeline, warnings, petitionOutlineHtml, publicationNoticeHtml, agencyLetterHtml, deadlineEntries };
});
