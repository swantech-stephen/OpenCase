// Taking a deposition: who, when, where and how it's recorded; the Notice of Deposition; a checklist of what has
// to happen first (a subpoena for someone outside the case, the court reporter, notice time, the limit on how many);
// and the date on the calendar. Shared with Node (tests).
// caseData.depoNotices = [{ id, deponent, kind, date, time, place, remote, method, reporter, topics[], documents[],
//   status, servedOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DepoNotices = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = iso => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const lines = v => (Array.isArray(v) ? v : str(v).split(/\n+/)).map(t => str(t).replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter(Boolean).slice(0, 60);

  const KINDS = {
    party: { label: "The other party", explain: "A party can be noticed directly; no subpoena is needed." },
    nonparty: { label: "A witness outside the case", explain: "Someone who isn't a party has to be subpoenaed to come; the notice alone doesn't make them appear." },
    organization: { label: "A company or agency", explain: "Name the topics; the organization picks who testifies about them." }
  };
  const METHODS = { stenographic: "stenographic means (a court reporter)", audio: "audio recording", video: "audiovisual recording and stenographic means" };
  const STATUSES = ["Planned", "Noticed", "Taken", "Cancelled"];
  const NOTICE_DAYS = 14;
  const FEDERAL_LIMIT = 10;

  /** The rules, by court: notice, organizations, recording, remote, limits */
  function rules(caseData) {
    const id = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction);
    if (id === "GA") return { notice: "O.C.G.A. § 9-11-30(b)(1)", organization: "O.C.G.A. § 9-11-30(b)(6)", subpoena: "O.C.G.A. § 9-11-45", limit: null };
    if (id === "US" || !id) return { notice: "Fed. R. Civ. P. 30(b)(1)", organization: "Fed. R. Civ. P. 30(b)(6)", method: "Fed. R. Civ. P. 30(b)(3)", remote: "Fed. R. Civ. P. 30(b)(4)", subpoena: "Fed. R. Civ. P. 45", documents: "Fed. R. Civ. P. 30(b)(2) and 34", limit: FEDERAL_LIMIT, duration: "Fed. R. Civ. P. 30(d)(1)" };
    return { notice: null, organization: null, subpoena: null, limit: null };
  }

  function list(caseData) {
    if (!caseData) return [];
    if (!Array.isArray(caseData.depoNotices)) caseData.depoNotices = [];
    return caseData.depoNotices;
  }
  const find = (caseData, id) => list(caseData).find(n => n.id === id) || null;

  function clean(f) {
    return {
      deponent: str(f.deponent).trim().slice(0, 200),
      kind: KINDS[f.kind] ? f.kind : "party",
      date: ISO.test(str(f.date)) ? f.date : "",
      time: /^\d{1,2}:\d{2}/.test(str(f.time)) ? str(f.time).slice(0, 5) : "",
      place: str(f.place).trim().slice(0, 300),
      remote: !!f.remote,
      method: METHODS[f.method] ? f.method : "stenographic",
      reporter: str(f.reporter).trim().slice(0, 200),
      topics: lines(f.topics),
      documents: lines(f.documents),
      servedOn: ISO.test(str(f.servedOn)) ? f.servedOn : ""
    };
  }

  /** Adds a deposition; returns { notice } or { error } */
  function add(caseData, fields = {}, { id } = {}) {
    const c = clean(fields);
    if (!c.deponent) return { error: "Name who you want to depose." };
    if (c.kind === "organization" && !c.topics.length) return { error: "List the topics for the organization, one per line." };
    const n = list(caseData).reduce((m, x) => Math.max(m, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1;
    const notice = { id: id || `DN${n}`, ...c, status: "Planned" };
    list(caseData).push(notice);
    return { notice };
  }

  function edit(caseData, id, fields = {}) {
    const n = find(caseData, id);
    if (!n) return { error: `No deposition ${id}.` };
    const c = clean({ ...n, ...fields });
    if (!c.deponent) return { error: "Name who you want to depose." };
    Object.assign(n, c);
    if (fields.status && STATUSES.includes(fields.status)) n.status = fields.status;
    return { notice: n };
  }

  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(n => n.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  const sameName = (a, b) => { const k = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); return !!k(a) && (k(a) === k(b) || k(b).includes(k(a)) || k(a).includes(k(b))); };

  /**
   * What still has to happen, as [{ id, ok, text }]: a date, notice time, a subpoena for someone outside the case,
   * the court reporter, topics for an organization, and the federal limit on depositions per side.
   */
  function checklist(caseData, n, { today = "" } = {}) {
    const r = rules(caseData);
    const out = [];
    out.push({ id: "date", ok: !!n.date, text: n.date ? "Date set" : "Pick a date and time (ask the other side for dates that work, to avoid a fight over it)." });
    if (n.date) {
      const lead = daysBetween(n.servedOn || today || n.date, n.date);
      out.push({ id: "notice", ok: lead >= NOTICE_DAYS, text: `${n.servedOn ? `Notice served ${lead} days before` : `${lead} days from today`}. The rule asks for reasonable written notice to every party; many courts expect at least ${NOTICE_DAYS} days. Check your local rules.` });
    }
    if (n.kind === "nonparty") {
      let has = false;
      try { has = need("Subpoenas", "./subpoenas").list(caseData).some(s => sameName(s.recipient, n.deponent) && s.kind !== "documents"); } catch (_) { /* none */ }
      out.push({ id: "subpoena", ok: has, text: has ? "Subpoena for testimony on record" : `Subpoena ${n.deponent} to testify${r.subpoena ? ` (${r.subpoena})` : ""}; the notice alone doesn't make someone outside the case appear.` });
    }
    if (n.kind === "organization") out.push({ id: "topics", ok: n.topics.length > 0, text: n.topics.length ? `${n.topics.length} topic${n.topics.length === 1 ? "" : "s"} listed` : "List the topics with reasonable particularity." });
    out.push({ id: "reporter", ok: !!n.reporter, text: n.reporter ? `Court reporter: ${n.reporter}` : "Book a court reporter or other officer to swear the witness and record it. You pay for it." });
    if (r.limit) {
      const count = list(caseData).filter(x => x.status !== "Cancelled").length;
      out.push({ id: "limit", ok: count <= r.limit, text: `${count} of ${r.limit} depositions each side may take without the court's permission or the other side's agreement.` });
    }
    return out;
  }

  /** The Notice of Deposition's body, as HTML */
  function noticeHtml(caseData, n, { fmt = d => d, role = "Plaintiff", we = "" } = {}) {
    const r = rules(caseData);
    const p = t => `<p style="text-indent: 36pt;">${t}</p>`;
    const when = n.date ? `on ${esc(fmt(n.date))}${n.time ? ` at ${esc(n.time)}` : ""}` : "on a date and time to be set";
    const where = n.remote ? `by remote means (video conference)${n.place ? `, with connection details: ${esc(n.place)}` : ", with connection details to be sent before the deposition"}` : `at ${n.place ? esc(n.place) : "a place to be set"}`;
    const cite = n.kind === "organization" ? [r.notice, r.organization].filter(Boolean).join(" and ") : r.notice;
    const out = [
      p(`PLEASE TAKE NOTICE that ${esc(role)}${we ? ` ${esc(we)}` : ""}${cite ? `, under ${esc(cite)},` : ""} will take the deposition upon oral examination of ${esc(n.deponent)} ${when}, ${where}.`),
      p(`The deposition will be recorded by ${esc(METHODS[n.method])}${n.reporter ? `, before ${esc(n.reporter)}` : ""}, before an officer authorized to administer oaths, and will continue from day to day until completed${r.duration ? `, subject to the limits of ${esc(r.duration)}` : ""}.`),
      n.remote && r.remote ? p(`The deposition will be taken by remote means as permitted by ${esc(r.remote)}.`) : ""
    ];
    if (n.kind === "organization") {
      out.push(p(`${esc(n.deponent)} is to designate one or more officers, directors, managing agents or other persons who consent to testify on its behalf about the following matters:`));
      out.push(`<ol>${n.topics.map(t => `<li>${esc(t)}</li>`).join("")}</ol>`);
    }
    if (n.documents.length) {
      out.push(p(`The deponent is asked to bring the following documents to the deposition${r.documents && n.kind !== "nonparty" ? ` (${esc(r.documents)})` : ""}:`));
      out.push(`<ol>${n.documents.map(t => `<li>${esc(t)}</li>`).join("")}</ol>`);
    }
    if (n.kind === "nonparty") out.push(p(`A subpoena compelling attendance is being served on the deponent separately.`));
    out.push(p(`All parties are invited to attend and examine.`));
    return out.filter(Boolean).join("");
  }

  /** Puts a noticed deposition on the court calendar (once); returns true when it added or moved the entry */
  function toCalendar(caseData, n) {
    if (!n || !n.date) return false;
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    const ev = caseData.clerkCalendarEvents.find(e => e && e.depoNoticeId === n.id);
    const fields = { title: `Deposition of ${n.deponent}`, date: n.date, time: n.time, type: "Deposition", location: n.remote ? "Remote" : n.place, notes: n.reporter ? `Court reporter: ${n.reporter}` : "" };
    if (ev) { const moved = ev.date !== n.date || ev.time !== n.time; Object.assign(ev, fields); return moved; }
    caseData.clerkCalendarEvents.push({ ...fields, depoNoticeId: n.id });
    return true;
  }

  return { KINDS, METHODS, STATUSES, NOTICE_DAYS, rules, list, find, add, edit, remove, checklist, noticeHtml, toCalendar };
});
