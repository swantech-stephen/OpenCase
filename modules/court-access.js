// Court access requests (issue #492): asking the court ahead of time for a spoken-language interpreter, a sign-language
// interpreter or a disability accommodation, for the person or for someone they will call. Kept in
// caseData.accessRequests; each names who needs it, what kind, the hearing it is for and where it stands. The request
// to the court's ADA or interpreter coordinator is drafted from the case. Plain information about asking; whether a
// court grants a request is the court's decision. Pure logic shared by the browser and the tests.
//
//   CourtAccess.KINDS                               ->  [{ id, label, detailLabel, explain }]
//   CourtAccess.list(caseData)                      ->  the requests
//   CourtAccess.add(caseData, { who, personId, kind, detail, hearingKey, date, notes })  ->  { request } or { error }
//   CourtAccess.update(caseData, id, patch) / remove(caseData, id)
//   CourtAccess.due(caseData, { today, within })    ->  unsent requests whose date is within `within` days (default 21)
//   CourtAccess.letterHtml(caseData, request, { fmt, we })  ->  the request's body, for a draft
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CourtAccess = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clip = (v, n) => str(v).replace(/\s+/g, " ").trim().slice(0, n);

  const KINDS = [
    { id: "interpreter", label: "Spoken-language interpreter", detailLabel: "Language and dialect", explain: "Many courts provide an interpreter for parties and witnesses who don't speak English well, often at no cost. Ask as early as you can and name the language and any dialect." },
    { id: "sign", label: "Sign-language interpreter", detailLabel: "Sign language (e.g. ASL)", explain: "For a person who is deaf or hard of hearing. Courts arrange qualified sign-language interpreters when asked ahead of time." },
    { id: "hearing", label: "Hearing assistance", detailLabel: "What helps (assistive listening device, captioning)", explain: "Assistive listening devices or real-time captioning, for a person who is hard of hearing." },
    { id: "mobility", label: "Mobility or seating", detailLabel: "What is needed (wheelchair access, a seat, breaks)", explain: "Accessible entrances and seating, permission to sit or stand, or breaks for a disability." },
    { id: "remote", label: "Remote appearance", detailLabel: "Why appearing in person is hard", explain: "Some courts allow appearing by video or phone when travel or health makes being there difficult. The court decides; ask in writing." },
    { id: "other", label: "Other accommodation", detailLabel: "What is needed", explain: "Anything else a disability makes necessary to take part, such as documents in large print or extra time." }
  ];
  const STATUSES = ["To send", "Sent", "Confirmed", "Denied"];

  const kindOf = id => KINDS.find(k => k.id === id) || null;
  const list = caseData => (Array.isArray(caseData && caseData.accessRequests) ? caseData.accessRequests : []);
  let seq = 0;
  const newId = () => `ar${Date.now().toString(36)}${(seq++).toString(36)}`;

  function add(caseData, { who = "", personId = "", kind = "", detail = "", hearingKey = "", date = "", notes = "" } = {}) {
    const k = kindOf(kind);
    if (!k) return { error: `Pick what is needed: ${KINDS.map(x => x.label.toLowerCase()).join(", ")}.` };
    const name = clip(who, 120);
    if (!name) return { error: "Say who needs it." };
    if (k.id === "interpreter" && !clip(detail, 120)) return { error: "Name the language (and dialect, if it matters)." };
    if (!Array.isArray(caseData.accessRequests)) caseData.accessRequests = [];
    const request = {
      id: newId(), who: name, personId: str(personId), kind: k.id, detail: clip(detail, 300),
      hearingKey: str(hearingKey), date: /^\d{4}-\d{2}-\d{2}/.test(str(date)) ? str(date).slice(0, 10) : "",
      notes: clip(notes, 500), status: "To send", sentOn: ""
    };
    caseData.accessRequests.push(request);
    return { request };
  }

  function update(caseData, id, patch = {}) {
    const r = list(caseData).find(x => x.id === id);
    if (!r) return null;
    if (patch.status && STATUSES.includes(patch.status)) {
      r.status = patch.status;
      if (patch.status === "Sent" && !r.sentOn) r.sentOn = str(patch.sentOn || patch.today || "").slice(0, 10);
    }
    if ("detail" in patch) r.detail = clip(patch.detail, 300);
    if ("notes" in patch) r.notes = clip(patch.notes, 500);
    if ("date" in patch && (patch.date === "" || /^\d{4}-\d{2}-\d{2}/.test(str(patch.date)))) r.date = str(patch.date).slice(0, 10);
    return r;
  }

  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(x => x.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  const dayNum = d => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400000);

  /** Requests still to send whose hearing is within `within` days (or has no date), soonest first */
  function due(caseData, { today, within = 21 } = {}) {
    return list(caseData)
      .filter(r => r.status === "To send")
      .filter(r => !r.date || (dayNum(r.date) >= dayNum(today) && dayNum(r.date) - dayNum(today) <= within))
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  }

  function letterHtml(caseData, r, { fmt = d => d, we = "" } = {}) {
    const k = kindOf(r.kind) || KINDS[KINDS.length - 1];
    const info = (caseData && caseData.caseInfo) || {};
    const p = t => `<p>${t}</p>`;
    const forWhom = we && r.who === we ? "me" : `${esc(r.who)}, who will take part in this case`;
    return [
      p(`To the Court's ADA / Interpreter Coordinator:`),
      p(`I am ${esc(we || "a party")} in ${esc(info.plaintiff || "Plaintiff")} v. ${esc(info.defendant || "Defendant")}${info.caseNumber ? `, Case No. ${esc(info.caseNumber)}` : ""}. I am writing to request ${k.id === "interpreter" ? `a ${esc(r.detail)} interpreter` : k.id === "sign" ? `a sign-language interpreter${r.detail ? ` (${esc(r.detail)})` : ""}` : `the following accommodation: ${esc(k.label.toLowerCase())}${r.detail ? `, ${esc(r.detail)}` : ""}`} for ${forWhom}.`),
      p(r.date ? `This is for the proceeding on ${esc(fmt(r.date))}${r.hearingKey && r.hearingKey.includes("|") ? ` (${esc(r.hearingKey.split("|").slice(1).join("|"))})` : ""}, and for any later hearings or trial in this case.` : `This is for the hearings and trial in this case.`),
      r.notes ? p(esc(r.notes)) : "",
      p(`Please let me know if you need anything more from me, or whether a form should be filed. I can be reached at the contact information below.`),
      p(`Thank you.`)
    ].join("");
  }

  return { KINDS, STATUSES, kindOf, list, add, update, remove, due, letterHtml };
});
