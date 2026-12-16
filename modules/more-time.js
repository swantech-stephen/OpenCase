// More time (extensions and continuances): pick a deadline or hearing, ask the other side whether they agree,
// draft the motion and a proposed order, and when the court grants it, move the date in the case.
// Shared with Node (tests). caseData.timeRequests = [{ id, target: { key, kind, label, due, ref }, newDate, reason,
//   consent, status, grantedTo, createdOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MoreTime = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = iso => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  const STATUSES = ["Draft", "Filed", "Granted", "Denied"];
  const CONSENT = [
    { id: "not-asked", label: "Not asked yet" },
    { id: "asked", label: "Asked, waiting" },
    { id: "agreed", label: "They agree" },
    { id: "opposed", label: "They oppose" },
    { id: "no-reply", label: "No reply" }
  ];
  const DISCOVERY = ["interrogatories", "documentRequests", "timeline", "admissions"];

  /** The rule that allows extending a deadline, or null when this court's isn't on record here */
  function rule(caseData) {
    let id = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction);
    if (!id) try { const j = need("Jurisdictions", "./jurisdictions").forCase(caseData); id = str(j && j.id); } catch (_) { /* federal */ }
    if (id === "GA") return "O.C.G.A. § 9-11-6(b)";
    if (id === "US" || !id) return "Fed. R. Civ. P. 6(b)(1)";
    return null;
  }

  /** What can be asked about: open deadlines and upcoming hearings, soonest first */
  function targets(caseData, { now = new Date() } = {}) {
    const today = typeof now === "string" ? now : todayIso(now);
    const out = [];
    try {
      need("DeadlineRules", "./deadline-rules").list(caseData, { now: today })
        .filter(d => !d.done && ISO.test(str(d.due)) && daysBetween(today, d.due) >= -60)
        .forEach(d => out.push({ key: `d:${d.id}`, kind: "deadline", label: d.title, due: d.due, ref: { kind: d.kind, id: d.id, indexes: d.indexes || [] } }));
    } catch (_) { /* no deadline engine */ }
    try {
      need("HearingPrep", "./hearing-prep").hearings(caseData, { today })
        .forEach(h => out.push({ key: `h:${h.index}`, kind: "hearing", label: h.title, due: h.date, ref: { index: h.index } }));
    } catch (_) { /* none */ }
    return out.sort((a, b) => a.due.localeCompare(b.due));
  }

  function list(caseData) {
    if (!caseData) return [];
    if (!Array.isArray(caseData.timeRequests)) caseData.timeRequests = [];
    return caseData.timeRequests;
  }

  /** Adds a request; returns { request } or { error } */
  function add(caseData, { target, newDate = "", reason = "", consent = "not-asked" } = {}, { now = new Date(), id } = {}) {
    if (!target || !target.key || !ISO.test(str(target.due))) return { error: "Choose the deadline or hearing." };
    if (newDate && !ISO.test(str(newDate))) return { error: "The new date isn't a date." };
    if (newDate && newDate <= target.due) return { error: "The new date has to be after the current one." };
    if (!str(reason).trim()) return { error: "Say why you need more time. The court decides whether there is good cause." };
    const request = {
      id: id || `mt-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      target: { key: target.key, kind: target.kind, label: str(target.label), due: target.due, ref: target.ref || {} },
      newDate: str(newDate), reason: str(reason).trim(),
      consent: CONSENT.some(c => c.id === consent) ? consent : "not-asked",
      status: "Draft", grantedTo: "", createdOn: typeof now === "string" ? now : todayIso(now)
    };
    list(caseData).unshift(request);
    return { request };
  }

  function update(caseData, id, patch = {}) {
    const r = list(caseData).find(x => x.id === id);
    if (!r) return null;
    if (patch.status && STATUSES.includes(patch.status)) r.status = patch.status;
    if (patch.consent && CONSENT.some(c => c.id === patch.consent)) r.consent = patch.consent;
    if (patch.newDate !== undefined && (!patch.newDate || ISO.test(patch.newDate))) r.newDate = patch.newDate;
    if (patch.reason !== undefined) r.reason = str(patch.reason).trim();
    return r;
  }

  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(x => x.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  /** Asked after the date passed: the rule then needs excusable neglect, not just good cause */
  const late = (r, { now = new Date() } = {}) => (typeof now === "string" ? now : todayIso(now)) > r.target.due;
  const extraDays = r => (r.newDate && ISO.test(r.target.due) ? daysBetween(r.target.due, r.newDate) : null);
  /** Earlier requests for the same deadline that the court granted */
  const prior = (caseData, r) => list(caseData).filter(x => x !== r && x.target.key === r.target.key && x.status === "Granted").length;
  const isHearing = r => r.target.kind === "hearing";

  /** The motion's title */
  function title(r) {
    const consent = r.consent === "agreed" ? "Consent " : "";
    return isHearing(r) ? `${consent}Motion to Continue Hearing` : `${consent}Motion for Extension of Time`;
  }

  /** The motion's paragraphs, as HTML */
  function motionHtml(caseData, r, { fmt = d => d, we = "", role = "Plaintiff", now = new Date() } = {}) {
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const cite = rule(caseData);
    const what = isHearing(r) ? `the hearing set for ${esc(fmt(r.target.due))} (${esc(r.target.label)})` : `the deadline for ${esc(r.target.label.replace(/^Our /, "my ").toLowerCase())}, now due ${esc(fmt(r.target.due))}`;
    const n = extraDays(r);
    const asked = isHearing(r)
      ? (r.newDate ? `to continue ${what} to ${esc(fmt(r.newDate))} or a later date convenient to the Court` : `to continue ${what} to a later date convenient to the Court`)
      : (r.newDate ? `to extend ${what}, to ${esc(fmt(r.newDate))}${n ? ` (${n} days)` : ""}` : `to extend ${what}`);
    const consentText = {
      agreed: "I asked the other side about this request, and they agree to it.",
      opposed: "I asked the other side about this request, and they oppose it.",
      asked: "I asked the other side about this request and have not had an answer.",
      "no-reply": "I asked the other side about this request and they did not reply.",
      "not-asked": ""
    }[r.consent];
    const before = prior(caseData, r);
    return [
      p(`${esc(role)} ${esc(we)} respectfully asks the Court${cite ? `, under ${esc(cite)},` : ""} ${asked}.`),
      p(`The reason more time is needed: ${esc(r.reason)}`),
      late(r, { now }) ? p(`This request is made after the date passed. The failure to act in time was the result of excusable neglect, as follows: ${esc(r.reason)}`) : "",
      p(before ? `The Court has granted ${before === 1 ? "one earlier extension" : `${before} earlier extensions`} of this date.` : `This is the first request to ${isHearing(r) ? "continue this hearing" : "extend this deadline"}.`),
      p(`This request is made in good faith and not for delay${isHearing(r) ? "" : ", and the extension will not prejudice any party"}.`),
      consentText ? p(consentText) : "",
      p(`WHEREFORE, ${esc(role)} asks the Court to grant this motion${r.newDate ? ` and set the new date at ${esc(fmt(r.newDate))}` : ""}.`)
    ].filter(Boolean).join("");
  }

  /** The proposed order, as HTML (the judge signs it) */
  function orderHtml(caseData, r, { fmt = d => d } = {}) {
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const date = r.newDate ? esc(fmt(r.newDate)) : "______________________";
    return [
      p(`This matter is before the Court on the ${esc(title(r))}. Having considered the motion${r.consent === "agreed" ? " and the consent of the parties" : ""}, the motion is GRANTED.`),
      p(isHearing(r) ? `The hearing set for ${esc(fmt(r.target.due))} is continued to ${date}.` : `The deadline for ${esc(r.target.label.replace(/^Our /, "the movant's ").toLowerCase())} is extended to ${date}.`),
      p(`SO ORDERED this _____ day of __________________, 20____.`),
      `<p style="margin-top: 36pt; margin-left: 50%;">____________________________________<br>Judge</p>`
    ].join("");
  }

  /** A letter asking the other side whether they agree */
  function consentLetterHtml(caseData, r, { fmt = d => d, we = "" } = {}) {
    const info = (caseData && caseData.caseInfo) || {};
    const p = t => `<p>${t}</p>`;
    const what = isHearing(r) ? `continue the hearing set for ${esc(fmt(r.target.due))}` : `extend ${esc(r.target.label.replace(/^Our /, "my ").toLowerCase())}, now due ${esc(fmt(r.target.due))}`;
    return [
      p(`Re: ${esc(info.plaintiff || "Plaintiff")} v. ${esc(info.defendant || "Defendant")}${info.caseNumber ? `, Case No. ${esc(info.caseNumber)}` : ""}`),
      p(`I plan to ask the Court to ${what}${r.newDate ? ` to ${esc(fmt(r.newDate))}` : ""}. The reason: ${esc(r.reason)}`),
      p(`Please let me know by reply whether you agree, oppose, or take no position, so that I can tell the Court. If I don't hear back, I will tell the Court that I asked.`),
      p(`Thank you.`),
      p(esc(we))
    ].join("");
  }

  /**
   * The court granted it: moves the date in the case. Discovery responses get extendedTo, the answer gets
   * caseInfo.answerExtendedTo, a court calendar entry (deadline or hearing) gets the new date and keeps the old one.
   * Returns the number of places changed.
   */
  function applyGrant(caseData, r, grantedTo) {
    if (!r || !ISO.test(str(grantedTo))) return 0;
    r.status = "Granted";
    r.grantedTo = grantedTo;
    const ref = r.target.ref || {};
    let n = 0;
    if (r.target.kind === "hearing" || ref.kind === "clerk") {
      const idx = r.target.kind === "hearing" ? ref.index : Number(str(ref.id).replace(/^clerk-/, ""));
      const e = (caseData.clerkCalendarEvents || [])[idx];
      if (e) { if (!e.originalDate) e.originalDate = e.date; e.date = grantedTo; n++; }
    } else if (ref.kind === "answer") {
      caseData.caseInfo = caseData.caseInfo || {};
      caseData.caseInfo.answerExtendedTo = grantedTo; n++;
    } else if (DISCOVERY.includes(ref.kind)) {
      (ref.indexes || []).forEach(i => { const item = (caseData[ref.kind] || [])[i]; if (item) { item.extendedTo = grantedTo; n++; } });
    }
    return n;
  }

  /** Requests still to act on: drafts for dates within `within` days, and filed ones past their date */
  function due(caseData, { now = new Date(), within = 14 } = {}) {
    const today = typeof now === "string" ? now : todayIso(now);
    return list(caseData).filter(r => (r.status === "Draft" && daysBetween(today, r.target.due) <= within) || (r.status === "Filed" && r.target.due <= today));
  }

  return { STATUSES, CONSENT, rule, targets, list, add, update, remove, late, extraDays, prior, title, motionHtml, orderHtml, consentLetterHtml, applyGrant, due };
});
