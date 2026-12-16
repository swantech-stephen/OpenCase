// Ask for a hearing: for a motion, the Request for Oral Hearing; once the court sets a date, the Notice of Hearing,
// the calendar entry (so Hearing prep finds it) and a checklist of what's left. Shared with Node (tests).
// caseData.hearingRequests = [{ id, motion, reason, status, filedOn, requestedOn, setDate, setTime, location,
//   noticeServedOn, eventIndex, createdOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HearingRequests = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = iso => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const dayOf = now => (typeof now === "string" ? now : todayIso(now));
  const STATUSES = ["Draft", "Requested", "Set", "Heard", "Denied"];

  function jurisdictionId(caseData) {
    let id = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction);
    if (!id) try { const j = need("Jurisdictions", "./jurisdictions").forCase(caseData); id = str(j && j.id); } catch (_) { /* federal */ }
    return id || "US";
  }

  /** The rules for asking for a hearing and giving notice of it, for this court */
  function rule(caseData) {
    const id = jurisdictionId(caseData);
    if (id === "GA") return {
      request: "Uniform Superior Court Rule 6.3", notice: "", noticeDays: 0,
      note: "Georgia superior courts decide most motions on the papers. To be heard, file a separate paper titled \"Request for Oral Hearing.\" For summary judgment, file it with the motion or the response, or within 5 days after the response is due."
    };
    if (id === "US") return {
      request: "Fed. R. Civ. P. 78", notice: "Fed. R. Civ. P. 6(c)(1)", noticeDays: 14,
      note: "Federal courts set hearings by local rule and the judge's own practices; many decide motions on the papers. Check the local rules. Notice of a hearing on a written motion is served at least 14 days before it unless a rule or order says otherwise."
    };
    return { request: "", notice: "", noticeDays: 0, note: "Look up your court's rule on asking for a hearing and on notice of hearing (often in the local rules)." };
  }

  /** Motions in the case's drafts, to pick from */
  function motions(caseData) {
    const seen = new Set();
    return ((caseData && caseData.drafts) || [])
      .map(d => str(d && d.title).trim())
      .filter(t => /\bmotion\b/i.test(t) && !/^(proposed order|asking them)/i.test(t))
      .filter(t => (seen.has(t.toLowerCase()) ? false : seen.add(t.toLowerCase())));
  }

  function list(caseData) {
    if (!caseData) return [];
    if (!Array.isArray(caseData.hearingRequests)) caseData.hearingRequests = [];
    return caseData.hearingRequests;
  }
  const find = (caseData, id) => list(caseData).find(x => x.id === id) || null;

  /** Adds a request; returns { request } or { error } */
  function add(caseData, { motion = "", reason = "", filedOn = "" } = {}, { now = new Date(), id } = {}) {
    const m = str(motion).trim();
    if (!m) return { error: "Name the motion you want heard." };
    if (filedOn && !ISO.test(str(filedOn))) return { error: "The filing date isn't a date." };
    const request = {
      id: id || `hr-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      motion: m, reason: str(reason).trim(), status: "Draft", filedOn: str(filedOn), requestedOn: "",
      setDate: "", setTime: "", location: "", noticeServedOn: "", eventIndex: null, createdOn: dayOf(now)
    };
    list(caseData).unshift(request);
    return { request };
  }

  function update(caseData, id, patch = {}) {
    const r = find(caseData, id);
    if (!r) return null;
    if (patch.status && STATUSES.includes(patch.status)) r.status = patch.status;
    ["filedOn", "requestedOn", "noticeServedOn"].forEach(k => { if (patch[k] !== undefined && (!patch[k] || ISO.test(patch[k]))) r[k] = patch[k]; });
    if (patch.reason !== undefined) r.reason = str(patch.reason).trim();
    if (patch.motion !== undefined && str(patch.motion).trim()) r.motion = str(patch.motion).trim();
    return r;
  }

  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(x => x.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  /**
   * The court set the hearing: records the date and puts it on the court calendar (type Hearing), or moves the entry
   * already made for it. Returns { event } or { error }.
   */
  function setHearing(caseData, id, { date = "", time = "", location = "" } = {}) {
    const r = find(caseData, id);
    if (!r) return { error: `No hearing request ${id}.` };
    if (!ISO.test(str(date))) return { error: "Enter the date the court set." };
    r.setDate = date; r.setTime = str(time).trim(); r.location = str(location).trim(); r.status = "Set";
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    const cal = caseData.clerkCalendarEvents;
    let i = cal.findIndex(e => e && e.hearingRequestId === r.id);
    const event = { date, time: r.setTime, title: `Hearing: ${r.motion}`, type: "Hearing", location: r.location, notes: "Set on our request for a hearing.", hearingRequestId: r.id };
    if (i >= 0) {
      if (cal[i].date !== date && !cal[i].originalDate) cal[i].originalDate = cal[i].date;
      Object.assign(cal[i], event);
    } else { cal.push(event); i = cal.length - 1; }
    r.eventIndex = i;
    return { event: cal[i] };
  }

  /** The last day to serve the notice, when the rule counts days; else "" */
  function noticeBy(caseData, r) {
    const { noticeDays } = rule(caseData);
    if (!noticeDays || !ISO.test(str(r.setDate))) return "";
    const d = new Date(toUtc(r.setDate) - noticeDays * 86400000);
    return d.toISOString().slice(0, 10);
  }

  /** What's done and what's left for one request */
  function checklist(caseData, r, { now = new Date() } = {}) {
    const today = dayOf(now);
    const by = noticeBy(caseData, r);
    const items = [
      { id: "motion", ok: !!r.filedOn, text: r.filedOn ? `Motion filed ${r.filedOn}` : "File the motion (or note the date you filed it)" },
      { id: "request", ok: !!r.requestedOn || ["Set", "Heard"].includes(r.status), text: r.requestedOn ? `Request for hearing filed ${r.requestedOn}` : ["Set", "Heard"].includes(r.status) ? "The court set a hearing" : "File the request for a hearing and serve it on the other side" },
      { id: "set", ok: !!r.setDate, text: r.setDate ? `Hearing set for ${r.setDate}${r.setTime ? ` at ${r.setTime}` : ""}` : "Wait for the court to set a date (watch the docket and your mail)" }
    ];
    if (r.setDate) {
      const late = by && !r.noticeServedOn && today > by;
      items.push({ id: "notice", ok: !!r.noticeServedOn, late: !!late,
        text: r.noticeServedOn ? `Notice of hearing served ${r.noticeServedOn}` : `Serve the notice of hearing on every party${by ? ` by ${by}` : ""} (unless the court sent it to everyone)` });
      let prepped = false;
      try { prepped = !!need("HearingPrep", "./hearing-prep").saved(caseData, { key: `${r.setDate}|Hearing: ${r.motion}` }); } catch (_) { /* none */ }
      items.push({ id: "prep", ok: prepped, text: prepped ? "Hearing prep cards made" : "Make hearing prep cards: the argument, the judge's likely questions, the exhibits" });
    }
    return items;
  }

  /** Requests to act on: notice not served for a hearing within `within` days, or the date passed without an outcome */
  function due(caseData, { now = new Date(), within = 21 } = {}) {
    const today = dayOf(now);
    return list(caseData).filter(r => r.status === "Set" && ISO.test(r.setDate) &&
      ((!r.noticeServedOn && daysBetween(today, r.setDate) <= within && r.setDate >= today) || r.setDate < today));
  }

  /** The Request for Oral Hearing's paragraphs, as HTML */
  function requestHtml(caseData, r, { fmt = d => d, we = "", role = "Plaintiff" } = {}) {
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const cite = rule(caseData).request;
    return [
      p(`${esc(role)} ${esc(we)} respectfully requests oral argument${cite ? `, under ${esc(cite)},` : ""} on the ${esc(r.motion)}${r.filedOn ? `, filed ${esc(fmt(r.filedOn))}` : ""}.`),
      r.reason ? p(`Oral argument will help the Court because ${esc(r.reason.replace(/^because\s+/i, ""))}`) : "",
      p(`${esc(role)} asks the Court to set the motion for hearing at a date and time convenient to the Court and to give notice to all parties.`)
    ].filter(Boolean).join("");
  }

  /** The Notice of Hearing's paragraphs, as HTML; needs the date the court set */
  function noticeHtml(caseData, r, { fmt = d => d } = {}) {
    if (!r.setDate) return "";
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    return [
      p(`PLEASE TAKE NOTICE that the ${esc(r.motion)} will be heard before the Court on ${esc(fmt(r.setDate))}${r.setTime ? ` at ${esc(r.setTime)}` : ""}${r.location ? `, at ${esc(r.location)}` : ""}, or as soon after that as the matter can be heard.`),
      p(`All parties are invited to attend.`)
    ].join("");
  }

  return { STATUSES, rule, motions, list, find, add, update, remove, setHearing, noticeBy, checklist, due, requestHtml, noticeHtml };
});
