// Housing voucher or public housing termination hearing (#1038): a housing authority ends a Section 8 voucher or a
// public housing tenancy for a missed recertification, unreported income or household member, or a lease violation,
// and the family has a short window from the notice (often 10 to 14 days) to ask for an informal hearing. Keeps the
// authority, program, the notice (date, reasons, rule cited), the days to ask for a hearing, when the hearing was
// asked for and set, when the file was reviewed, VAWA and disability facts, the outcome, points P1.. (mitigation,
// their evidence, our evidence) and documents (exhibits). Flags the hearing-request deadline, a notice without
// reasons or a rule, a hearing set before the file was reviewed, VAWA protections and an accommodation not yet asked.
// Drafts a hearing request, a request to review and copy the file and a written statement for the hearing.
//
//   caseData.housingHearing = { authority, program, noticeOn, reasons, ruleCited, requestDays, requestedOn, hearingOn,
//     fileReviewedOn, vawa, disability, accommodationAsked, outcome, points: [{ id, kind, note }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.HousingHearing) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HousingHearing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };

  const PROGRAMS = { voucher: "Housing Choice Voucher (Section 8)", public: "Public housing", project: "Project-based Section 8" };
  const OUTCOMES = { pending: "Pending", upheld: "Termination upheld", reversed: "Termination reversed", settled: "Settled or repayment agreement" };
  const KINDS = { mitigation: "Mitigating circumstance", theirs: "Their evidence", ours: "Our evidence" };
  const TAG = "housing-hearing";
  const REQUEST_DAYS = 10;
  const NEAR = 5;
  const DATES = ["noticeOn", "requestedOn", "hearingOn", "fileReviewedOn"];

  function read(caseData) {
    const h = caseData && caseData.housingHearing && typeof caseData.housingHearing === "object" ? caseData.housingHearing : {};
    return { authority: str(h.authority), program: PROGRAMS[h.program] ? h.program : "voucher", noticeOn: date(h.noticeOn), reasons: str(h.reasons), ruleCited: str(h.ruleCited),
      requestDays: whole(h.requestDays), requestedOn: date(h.requestedOn), hearingOn: date(h.hearingOn), fileReviewedOn: date(h.fileReviewedOn),
      vawa: h.vawa === true, disability: h.disability === true, accommodationAsked: h.accommodationAsked === true, outcome: OUTCOMES[h.outcome] ? h.outcome : "pending",
      points: (Array.isArray(h.points) ? h.points : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "mitigation", note: str(x.note) })),
      docs: uids(h.docs) };
  }
  const save = (caseData, h) => { caseData.housingHearing = h; return h; };

  function set(caseData, f = {}) {
    const h = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["program", PROGRAMS], ["outcome", OUTCOMES]]) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    for (const k of ["authority", "reasons", "ruleCited", ...DATES]) if (k in f) h[k] = str(f[k]);
    for (const [k, d] of [["program", "voucher"], ["outcome", "pending"]]) if (k in f) h[k] = str(f[k]) || d;
    for (const k of ["vawa", "disability", "accommodationAsked"]) if (k in f) h[k] = yes(f[k]);
    if ("requestDays" in f) h.requestDays = whole(f.requestDays);
    return { record: save(caseData, h) };
  }
  function addPoint(caseData, f = {}) {
    if (!str(f.note)) return { error: "note is required." };
    if (str(f.kind) && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    const h = read(caseData), x = { id: `P${h.points.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, kind: str(f.kind) || "mitigation", note: str(f.note) };
    h.points.push(x); save(caseData, h); return { item: x };
  }
  function removePoint(caseData, id) {
    const h = read(caseData), n = h.points.length;
    h.points = h.points.filter(y => y.id !== id);
    if (h.points.length === n) return { error: `No point ${id}.` };
    save(caseData, h); return { ok: true };
  }
  function attachDocs(caseData, list) { const h = read(caseData); h.docs = uids([...h.docs, ...(list || [])]); save(caseData, h); return h.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const h = read(caseData), open = h.outcome === "pending";
    const requestBy = h.noticeOn && !h.requestedOn && open ? addDays(h.noticeOn, h.requestDays || REQUEST_DAYS) : "";
    const requestLeft = requestBy ? days(today, requestBy) : null;
    const hearingLeft = h.hearingOn && open ? days(today, h.hearingOn) : null;
    return { requestBy, requestLeft, requestNear: requestLeft != null && requestLeft >= 0 && requestLeft <= NEAR, requestPassed: requestLeft != null && requestLeft < 0,
      vagueNotice: !!h.noticeOn && (!h.reasons || !h.ruleCited), hearingLeft, fileNotSeen: hearingLeft != null && hearingLeft >= 0 && !h.fileReviewedOn,
      accommodationOpen: h.disability && !h.accommodationAsked && open };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const h = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!h.authority || !h.noticeOn) out.push("Enter the housing authority and the date on the termination notice.");
    if (A.requestNear) out.push(`Ask for the hearing by ${longDate(A.requestBy)} (${A.requestLeft} day${A.requestLeft === 1 ? "" : "s"} left)${h.requestDays ? "" : `, ${REQUEST_DAYS} days if the notice gives no number; use the number on your notice`}. Ask in writing and keep a copy or a receipt.`);
    else if (A.requestPassed) out.push(`The time to ask for a hearing may have passed (${longDate(A.requestBy)}). Ask anyway, in writing, and say why it's late; some authorities accept late requests for good cause.`);
    if (A.vagueNotice) out.push("The notice should say why the assistance is ending and which rule applies. A notice without reasons or the rule may be defective; point it out in the hearing request.");
    if (A.fileNotSeen) out.push(`The hearing is ${A.hearingLeft === 0 ? "today" : `in ${A.hearingLeft} day${A.hearingLeft === 1 ? "" : "s"}`} and you haven't reviewed your file. You can usually see and copy the documents the authority relies on before the hearing; ask now.`);
    if (h.vawa) out.push("If the termination is tied to domestic violence, dating violence, sexual assault or stalking against you, the Violence Against Women Act may protect your assistance. Say so in writing and ask for the authority's VAWA certification form.");
    if (A.accommodationOpen) out.push("If a disability played a part (a missed appointment, a late form), you can ask for a reasonable accommodation, such as another chance to recertify. Ask in writing before or at the hearing.");
    out.push("The hearing officer should decide based on the evidence at the hearing and give a written decision with reasons.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, voucher or unit number]")}`);
  const head = (h, today, re) => p(longDate(today)) + p(`To: ${esc(h.authority) || "[housing authority]"}`) + p(`Re: ${re}${h.noticeOn ? `; notice dated ${longDate(h.noticeOn)}` : ""}`);

  function requestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const h = read(caseData), A = analysis(caseData, { today });
    return head(h, today, `Request for informal hearing, ${esc(PROGRAMS[h.program])}`)
      + p(`I received your notice${h.noticeOn ? ` dated ${longDate(h.noticeOn)}` : ""} that my ${esc(PROGRAMS[h.program].toLowerCase())} assistance will end. I disagree and ask for an informal hearing.`)
      + (A.vagueNotice ? p("The notice does not state the specific reasons and the rule relied on. Please provide them.") : "")
      + p("Please continue my assistance until the hearing decision, send me the date, time and place of the hearing in writing, and let me review and copy my file and the documents you will rely on before the hearing.")
      + (h.vawa ? p("The matter relates to domestic violence, dating violence, sexual assault or stalking against me. I ask for the protections of the Violence Against Women Act and your certification form.") : "")
      + (h.disability ? p("I have a disability and ask for a reasonable accommodation, which I will describe.") : "")
      + (A.requestPassed ? p("If this request is late, I ask that you accept it for good cause, which I will explain.") : "") + sign(name);
  }
  function fileHtml(caseData, { name = "", today = todayIso() } = {}) {
    const h = read(caseData);
    return head(h, today, "Request to review and copy my file")
      + p(`Before the hearing${h.hearingOn ? ` set for ${longDate(h.hearingOn)}` : ""}, I ask to review and copy my tenant file and every document, record and statement you will rely on, including the documents supporting: ${esc(h.reasons) || "[the reasons in the notice]"}.`)
      + p("Please tell me when I can come in, or send copies. I will pay reasonable copying costs if required.") + sign(name);
  }
  function statementHtml(caseData, { name = "", today = todayIso() } = {}) {
    const h = read(caseData), by = k => h.points.filter(x => x.kind === k);
    const list = (title, items) => (items.length ? p(`<strong>${title}</strong>`) + `<ul>${items.map(x => `<li>${esc(x.note)}</li>`).join("")}</ul>` : "");
    return p(`Statement for informal hearing${h.hearingOn ? `, ${longDate(h.hearingOn)}` : ""}`) + p(`${esc(h.authority) || "[housing authority]"}; ${esc(PROGRAMS[h.program])}`)
      + p(`The authority says: ${esc(h.reasons) || "[reasons in the notice]"}${h.ruleCited ? ` (${esc(h.ruleCited)})` : ""}.`)
      + list("Responses to the authority's evidence", by("theirs")) + list("My evidence", by("ours")) + list("Circumstances I ask the hearing officer to consider", by("mitigation"))
      + (h.vawa ? p("The Violence Against Women Act protections apply as explained above.") : "")
      + (h.disability ? p(`I ${h.accommodationAsked ? "asked" : "ask"} for a reasonable accommodation for my disability.`) : "")
      + p("I ask that the termination be reversed and my assistance continue.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const h = read(caseData), A = analysis(caseData, { today }), out = [];
    if (A.requestBy) out.push({ id: "phh-request", type: "deadline", kind: "housing-hearing", title: "Ask for the housing hearing", due: A.requestBy,
      rule: h.requestDays ? `${h.requestDays} days from the notice (number on the notice)` : `${REQUEST_DAYS} days from the notice (check your notice)`, steps: ["Send the hearing request in writing and keep proof."], servedOn: h.noticeOn, method: "", count: 1, done: false });
    if (A.hearingLeft != null) out.push({ id: "phh-hearing", type: "deadline", kind: "housing-hearing", title: `Housing hearing${h.authority ? ` (${h.authority})` : ""}`, due: h.hearingOn,
      rule: "Date set by the authority", steps: ["Review the file first.", "Bring your statement, evidence and witnesses."], servedOn: h.requestedOn, method: "", count: 1, done: false });
    return out;
  }

  return { PROGRAMS, OUTCOMES, KINDS, TAG, REQUEST_DAYS, read, set, addPoint, removePoint, attachDocs, analysis, warnings, requestHtml, fileHtml, statementHtml, deadlineEntries };
});
