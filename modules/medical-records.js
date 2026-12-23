// Medical and other protected health records (#646). A subpoena to a health provider usually comes back refused
// unless it comes with one of the HIPAA routes: a HIPAA authorization signed by the patient (45 C.F.R. § 164.508),
// satisfactory assurance that the patient was given notice and a chance to object (§ 164.512(e)(1)(ii)(A), (iii)), or
// a qualified protective order (§ 164.512(e)(1)(ii)(B), (v)). This drafts each paper, tracks the notice period and the
// provider's response, and drafts the records custodian's certification. Pure logic, shared with the tests.
//
//   subpoena.medical = { route: "authorization" | "notice" | "qpo", patient, dob, from, to, purpose, expires,
//                        noticeSentOn, objectDays, objection, qpoEnteredOn, sentOn }
//
//   MedicalRecords.isHealthProvider(name) -> true for a hospital, clinic, doctor, pharmacy, therapist…
//   MedicalRecords.ROUTES / set(subpoena, fields) / status(subpoena, today)
//   MedicalRecords.authorizationHtml(subpoena, opts) / ELEMENTS / missingElements(html)
//   MedicalRecords.noticeHtml / assuranceHtml / qpoHtml / certificationHtml(subpoena, opts)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MedicalRecords = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const fmt = d => { if (!iso(d)) return ""; const [y, m, day] = d.split("-").map(Number); return `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${day}, ${y}`; };
  const blank = (v, w = "________________") => (str(v).trim() ? esc(str(v).trim()) : w);

  const PROVIDER = /\b(?:hospital|clinic|medical|health\s*(?:care|system|center)?|healthcare|physicians?|doctors?|pharmacy|cvs|walgreens|urgent\s*care|emergency|therap(?:y|ist)|counsel(?:ing|or)|psychiatr\w*|psycholog\w*|mental\s*health|dental|dentist|chiropract\w*|orthop(?:a)?edic\w*|radiology|imaging|laborator(?:y|ies)|labcorp|quest\s*diagnostics|rehab\w*|nursing|hospice|ambulance|ems|pediatric\w*|obstetric\w*|cardiology|oncology|neurology|surg\w*|optometr\w*|physical\s*therapy)\b|\bdr\.\s|\bm\.d\.(?:\s|$)/i;
  const isHealthProvider = name => PROVIDER.test(str(name));

  const ROUTES = {
    authorization: { label: "The patient signs a HIPAA authorization", cite: "45 C.F.R. § 164.508", when: "Best when the records are yours, or the patient will sign." },
    notice: { label: "Give the patient notice and a chance to object", cite: "45 C.F.R. § 164.512(e)(1)(ii)(A), (iii)", when: "For the other side's records when they won't sign: send them written notice, wait out the objection period, then give the provider a written statement that you did." },
    qpo: { label: "Get a qualified protective order", cite: "45 C.F.R. § 164.512(e)(1)(ii)(B), (v)", when: "An order (often agreed) limiting use of the records to this case and requiring their return or destruction at the end. Send it with the subpoena." }
  };

  function set(sp, fields = {}) {
    const m = sp.medical && typeof sp.medical === "object" ? sp.medical : {};
    if ("route" in fields) m.route = ROUTES[fields.route] ? fields.route : "";
    ["patient", "purpose", "expires", "objection"].forEach(k => { if (k in fields) m[k] = str(fields[k]).trim().slice(0, 1000); });
    ["dob", "from", "to", "noticeSentOn", "qpoEnteredOn", "sentOn", "receivedOn"].forEach(k => { if (k in fields) m[k] = iso(fields[k]); });
    if ("objectDays" in fields) m.objectDays = Math.max(1, Math.min(60, Number(fields.objectDays) || 14));
    if (!m.objectDays) m.objectDays = 14;
    sp.medical = m;
    return m;
  }

  /** Where the paperwork stands: { state, text, ready } (ready = the provider can be sent the subpoena now) */
  function status(sp, today = todayIso()) {
    const m = sp.medical || {};
    if (!m.route) return { state: "choose", ready: false, text: "Choose how to get past HIPAA: an authorization, notice to the patient, or a qualified protective order." };
    if (m.receivedOn) return { state: "received", ready: true, text: `Records received ${fmt(m.receivedOn)}. Get the custodian's certification so they can be used as evidence.` };
    if (m.route === "authorization") return m.sentOn ? { state: "sent", ready: true, text: `Sent with the signed authorization on ${fmt(m.sentOn)}.` } : { state: "draft", ready: true, text: "Have the patient sign the authorization, then send it with the subpoena." };
    if (m.route === "qpo") {
      if (!m.qpoEnteredOn) return { state: "waiting", ready: false, text: "File the proposed qualified protective order (agreed, if the other side will sign). Send the subpoena once it's entered." };
      return m.sentOn ? { state: "sent", ready: true, text: `Sent with the protective order on ${fmt(m.sentOn)}.` } : { state: "ready", ready: true, text: `The order was entered ${fmt(m.qpoEnteredOn)}. Send it with the subpoena.` };
    }
    if (!m.noticeSentOn) return { state: "draft", ready: false, text: "Send the patient the notice first. The objection period runs from then." };
    if (m.objection) return { state: "objected", ready: false, text: "The patient objected. The court has to resolve the objection before the provider can release the records." };
    const ends = addDays(m.noticeSentOn, m.objectDays || 14);
    const left = daysBetween(today, ends);
    if (left > 0) return { state: "waiting", ready: false, ends, text: `The patient can object until ${fmt(ends)} (${left} day${left === 1 ? "" : "s"}). Then send the subpoena with the written assurance.` };
    return m.sentOn ? { state: "sent", ready: true, ends, text: `Sent with the written assurance on ${fmt(m.sentOn)}.` } : { state: "ready", ready: true, ends, text: `The objection period ended ${fmt(ends)} with no objection recorded. Send the subpoena with the written assurance.` };
  }

  /** The elements 45 C.F.R. § 164.508(c) requires, each with the words the draft uses to meet it */
  const ELEMENTS = [
    { id: "description", label: "A specific description of the information", test: /information to be disclosed/i },
    { id: "who-discloses", label: "Who may disclose it", test: /authorize[^.]*to disclose/i },
    { id: "recipient", label: "Who may receive it", test: /disclose (?:it )?to/i },
    { id: "purpose", label: "The purpose", test: /purpose of (?:the )?disclosure/i },
    { id: "expiration", label: "An expiration date or event", test: /expires/i },
    { id: "signature", label: "The patient's signature and date", test: /signature of (?:the )?patient/i },
    { id: "revoke", label: "The right to revoke in writing, and how", test: /right to revoke/i },
    { id: "conditioning", label: "That treatment can't be conditioned on signing", test: /condition(?:ed)? (?:treatment|my treatment)|will not condition/i },
    { id: "redisclosure", label: "That disclosed information may be redisclosed and lose protection", test: /redisclos/i },
    { id: "copy", label: "That the patient gets a copy", test: /copy of this authorization/i }
  ];
  const missingElements = html => ELEMENTS.filter(e => !e.test.test(str(html))).map(e => e.label);

  function authorizationHtml(sp, { requester = "", requesterAddress = "", caseName = "" } = {}) {
    const m = sp.medical || {};
    const range = m.from || m.to ? ` for treatment dates ${m.from ? fmt(m.from) : "the beginning of care"} through ${m.to ? fmt(m.to) : "the present"}` : "";
    const row = (label, value) => `<tr><td style="padding: 4pt 8pt; border: 1px solid #000; width: 34%; vertical-align: top;"><strong>${label}</strong></td><td style="padding: 4pt 8pt; border: 1px solid #000;">${value}</td></tr>`;
    return `<div data-template="hipaa-authorization" style="font-family: Arial, Helvetica, sans-serif; font-size: 11pt; color: #000; line-height: 1.45; padding: 20px;">
      <p style="text-align: center; font-weight: bold; font-size: 13pt;">AUTHORIZATION FOR RELEASE OF PROTECTED HEALTH INFORMATION<br><span style="font-weight: normal; font-size: 10pt;">(45 C.F.R. § 164.508)</span></p>
      <table style="width: 100%; border-collapse: collapse; margin: 8pt 0;">
        ${row("Patient name", blank(m.patient))}
        ${row("Date of birth", m.dob ? esc(fmt(m.dob)) : "________________")}
        ${row("I authorize this provider to disclose", `${blank(sp.recipient)}${sp.address ? `<br>${esc(sp.address)}` : ""}`)}
        ${row("To disclose it to", `${blank(requester)}${requesterAddress ? `<br>${esc(requesterAddress)}` : ""}`)}
        ${row("Information to be disclosed", `${(sp.items || []).length ? (sp.items || []).map(esc).join("; ") : "Complete medical records, including office notes, test results, imaging reports and billing records"}${esc(range)}. <em>Initial here if this includes mental health, substance use treatment (42 C.F.R. Part 2), HIV/AIDS or genetic testing information: ______</em>`)}
        ${row("Purpose of disclosure", blank(m.purpose || (caseName ? `Litigation: ${caseName}` : "Litigation")))}
        ${row("This authorization expires", blank(m.expires || "one year from the date signed, or at the end of the litigation, whichever is first"))}
      </table>
      <p><strong>Right to revoke.</strong> I understand that I have the right to revoke this authorization at any time by sending a written revocation to the provider named above. A revocation does not affect anything the provider already did in reliance on this authorization.</p>
      <p><strong>Treatment not conditioned.</strong> I understand that the provider will not condition my treatment, payment, enrollment or eligibility for benefits on whether I sign this authorization.</p>
      <p><strong>Redisclosure.</strong> I understand that information disclosed under this authorization may be redisclosed by the recipient and may no longer be protected by federal privacy rules.</p>
      <p>I am entitled to a copy of this authorization.</p>
      <p style="margin-top: 24pt;">______________________________________ &nbsp;&nbsp; Date: ______________<br>Signature of patient (or personal representative)</p>
      <p>If signed by a personal representative, name and authority to act for the patient: ______________________________________</p>
    </div>`;
  }

  /** Written notice to the patient (§ 164.512(e)(1)(iii)(A)-(B)) */
  function noticeHtml(sp, { patientAddress = "", sender = "", caseName = "", court = "" } = {}) {
    const m = sp.medical || {};
    const ends = m.noticeSentOn ? addDays(m.noticeSentOn, m.objectDays || 14) : "";
    return `<p>${esc(fmt(m.noticeSentOn) || "[Date]")}</p>
      <p>${blank(m.patient, "[Patient]")}${patientAddress ? `<br>${esc(patientAddress)}` : ""}</p>
      <p><strong>Re: Notice of subpoena for your health records${caseName ? `, ${esc(caseName)}` : ""}${court ? `, ${esc(court)}` : ""}</strong></p>
      <p>This is written notice that I intend to serve a subpoena on ${blank(sp.recipient)} for the following records about you: ${(sp.items || []).length ? (sp.items || []).map(esc).join("; ") : "your medical and billing records"}${m.from || m.to ? `, for ${m.from ? esc(fmt(m.from)) : "the beginning of care"} through ${m.to ? esc(fmt(m.to)) : "the present"}` : ""}. A copy of the subpoena is enclosed.</p>
      <p>The records are sought for use in the lawsuit named above. If you object to the release of these records, you may raise your objection with the court${ends ? ` by ${esc(fmt(ends))}` : ` within ${m.objectDays || 14} days of this notice`}, and you should also tell me. If no objection is made by then, I will ask the provider to produce the records.</p>
      <p>Sincerely,</p><p>${blank(sender, "[Your name]")}</p>`;
  }

  /** The written statement to the provider that notice was given and the time to object passed (§ 164.512(e)(1)(iii)) */
  function assuranceHtml(sp, { sender = "" } = {}) {
    const m = sp.medical || {};
    const ends = m.noticeSentOn ? addDays(m.noticeSentOn, m.objectDays || 14) : "";
    return `<p>To: ${blank(sp.recipient)}, Custodian of Records</p>
      <p><strong>Re: Satisfactory assurance under 45 C.F.R. § 164.512(e)(1)(ii)(A) and (iii)</strong></p>
      <p>I certify that:</p>
      <ol>
        <li>On ${esc(fmt(m.noticeSentOn) || "[date]")}, I made a good-faith attempt to give ${blank(m.patient, "the patient")} written notice of this subpoena. A copy of the notice is attached.</li>
        <li>The notice included enough information about the lawsuit for the patient to raise an objection with the court.</li>
        <li>The time for the patient to raise objections${ends ? ` ended on ${esc(fmt(ends))}` : " has passed"}, and ${m.objection ? "[describe how any objection was resolved by the court]" : "no objection was filed"}.</li>
      </ol>
      <p>______________________________ &nbsp; Date: __________<br>${blank(sender, "[Your name]")}</p>`;
  }

  /** A proposed qualified protective order (§ 164.512(e)(1)(v)) */
  function qpoHtml(sp, { parties = "the parties" } = {}) {
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    return [
      p(`This Court finds good cause to enter this Qualified Protective Order under 45 C.F.R. § 164.512(e)(1)(v). It is ORDERED:`),
      p(`1. ${esc(parties)} and their counsel may obtain protected health information about ${blank((sp.medical || {}).patient, "the patient")} from ${blank(sp.recipient)} and any other covered entity, by subpoena or other lawful process in this action.`),
      p("2. Protected health information obtained under this Order may be used or disclosed only for the purposes of this litigation, including any appeal, and for no other purpose."),
      p("3. At the end of this litigation, including any appeal, every party and person who received protected health information under this Order shall return it to the covered entity or destroy it, including all copies."),
      p("4. Filing protected health information with the Court shall follow the Court's rules for sealed or confidential filings."),
      p("SO ORDERED this ____ day of ____________, 20__.")
    ].join("");
  }

  /** The custodian's certification that makes the records usable as business records without a witness */
  function certificationHtml(sp, { law = "US" } = {}) {
    const ga = str(law).toUpperCase() === "GA";
    const rule = ga ? "O.C.G.A. §§ 24-8-803(6) and 24-9-902(11)" : "Federal Rules of Evidence 803(6) and 902(11)";
    return `<p style="text-align: center; font-weight: bold;">CERTIFICATION OF RECORDS CUSTODIAN</p>
      <p>I, ______________________, am the custodian of records, or another qualified person, for ${blank(sp.recipient)}. I certify under ${esc(rule)} that the attached ______ pages of records about ${blank((sp.medical || {}).patient, "the patient")}:</p>
      <ol>
        <li>were made at or near the time of the matters they set out, by, or from information transmitted by, someone with knowledge of those matters;</li>
        <li>were kept in the course of the regularly conducted activity of ${blank(sp.recipient)}; and</li>
        <li>were made as a regular practice of that activity.</li>
      </ol>
      <p>${ga ? "Sworn to and subscribed before me this ____ day of ____________, 20__.<br><br>______________________________<br>Notary Public" : "I declare under penalty of perjury that the foregoing is true and correct (28 U.S.C. § 1746). Executed on ____________."}</p>
      <p>______________________________<br>Signature, name and title</p>`;
  }

  return { ROUTES, ELEMENTS, isHealthProvider, set, status, authorizationHtml, missingElements, noticeHtml, assuranceHtml, qpoHtml, certificationHtml };
});
