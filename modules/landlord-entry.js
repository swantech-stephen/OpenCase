// Landlord entry and privacy (#1011): landlords usually must give advance notice before entering a rented home (often
// 24 hours, set by state law or the lease) except in an emergency or with the tenant's OK, at reasonable times, and
// repeated or harassing entry can breach the tenant's right to quiet enjoyment. Keeps the landlord, the notice period
// the user enters, the last complaint or repair request, each entry E1.. (date, time, when and how notice was given,
// reason, who came in, permission, what happened), documents (exhibits), and flags short-notice and odd-hour entries
// and a pattern after a complaint. Drafts a letter asking for proper notice, an entry log for court and a complaint to
// the local housing office.
//
//   caseData.landlordEntry = { landlord, address, state, noticeHours, complainedOn, letterOn, replyDays,
//     entries: [{ id, date, time, noticeAt, noticeHow, reason, who, permission, what }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.LandlordEntry) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LandlordEntry = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/, TIME = /^\d{2}:\d{2}$/, STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const HOW = { none: "No notice", verbal: "Told in person or by phone", text: "Text message", email: "Email", written: "Written notice", posted: "Posted on the door" };
  const REASONS = { repair: "Repairs", inspection: "Inspection", showing: "Showing to buyers or renters", emergency: "Emergency", none: "No reason given", other: "Other" };
  const PERMISSION = { yes: "I agreed", no: "I didn't agree", absent: "I wasn't home" };
  const EARLY = "08:00", LATE = "20:00", AFTER_DAYS = 90, PATTERN = 3;
  const TAG = "landlord-entry";

  function read(caseData) {
    const t = caseData && caseData.landlordEntry && typeof caseData.landlordEntry === "object" ? caseData.landlordEntry : {};
    return { landlord: str(t.landlord), address: str(t.address), state: str(t.state),
      noticeHours: Number.isInteger(t.noticeHours) && t.noticeHours >= 0 ? t.noticeHours : 24, complainedOn: date(t.complainedOn), letterOn: date(t.letterOn),
      replyDays: Number.isInteger(t.replyDays) && t.replyDays > 0 ? t.replyDays : 14,
      entries: (Array.isArray(t.entries) ? t.entries : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), time: TIME.test(str(x.time)) ? str(x.time) : "",
        noticeAt: STAMP.test(str(x.noticeAt)) ? str(x.noticeAt) : "", noticeHow: HOW[x.noticeHow] ? x.noticeHow : "none", reason: REASONS[x.reason] ? x.reason : "none",
        who: str(x.who), permission: PERMISSION[x.permission] ? x.permission : "no", what: str(x.what) }))
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.landlordEntry = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["complainedOn", "letterOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("noticeHours" in f) { const n = Number(str(f.noticeHours) || 24); if (!Number.isInteger(n) || n < 0 || n > 240) return { error: "noticeHours is a whole number of hours, like 24." }; t.noticeHours = n; }
    if ("replyDays" in f) { const n = Number(str(f.replyDays) || 14); if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "replyDays is a whole number of days." }; t.replyDays = n; }
    for (const k of ["landlord", "address", "state", "complainedOn", "letterOn"]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function check(f) {
    if ("date" in f && str(f.date) && !ISO.test(str(f.date))) return "date should be YYYY-MM-DD.";
    if ("time" in f && str(f.time) && !TIME.test(str(f.time))) return "time should be HH:MM (24-hour).";
    if ("noticeAt" in f && str(f.noticeAt) && !STAMP.test(str(f.noticeAt))) return "noticeAt should be YYYY-MM-DDTHH:MM.";
    if ("noticeHow" in f && str(f.noticeHow) && !HOW[f.noticeHow]) return `noticeHow is one of ${Object.keys(HOW).join(", ")}.`;
    if ("reason" in f && str(f.reason) && !REASONS[f.reason]) return `reason is one of ${Object.keys(REASONS).join(", ")}.`;
    if ("permission" in f && str(f.permission) && !PERMISSION[f.permission]) return "permission is yes, no or absent.";
    return "";
  }
  function addEntry(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!str(f.date)) return { error: "Enter the date they came in." };
    const t = read(caseData), x = { id: `E${t.entries.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, date: "", time: "", noticeAt: "", noticeHow: "none", reason: "none", who: "", permission: "no", what: "" };
    for (const k of Object.keys(x)) if (k !== "id" && k in f) x[k] = str(f[k]) || x[k];
    if (x.noticeAt && x.noticeHow === "none") x.noticeHow = "written";
    t.entries.push(x); save(caseData, t); return { item: x };
  }
  function updateEntry(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.entries.find(y => y.id === id); if (!x) return { error: `No entry ${id}.` };
    for (const k of ["date", "time", "noticeAt", "noticeHow", "reason", "who", "permission", "what"]) if (k in f) x[k] = str(f[k]);
    save(caseData, t); return { item: read({ landlordEntry: t }).entries.find(y => y.id === id) };
  }
  function removeEntry(caseData, id) {
    const t = read(caseData), n = t.entries.length;
    t.entries = t.entries.filter(y => y.id !== id);
    if (t.entries.length === n) return { error: `No entry ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** Hours of notice before one entry, or null if none was given */
  function hoursNotice(x) {
    if (!x.noticeAt || !x.date) return null;
    const at = new Date(`${x.date}T${x.time || "12:00"}:00Z`), n = new Date(`${x.noticeAt}:00Z`);
    return Math.round((at - n) / 3600000);
  }
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.entries.map(x => {
      const h = hoursNotice(x), excused = x.reason === "emergency" || x.permission === "yes";
      const short = !excused && (h == null || h < t.noticeHours), odd = !excused && !!x.time && (x.time < EARLY || x.time >= LATE);
      const after = !!t.complainedOn && x.date > t.complainedOn && daysBetween(t.complainedOn, x.date) <= AFTER_DAYS;
      return { id: x.id, hours: h, short, odd, after, flagged: short || odd };
    });
    const short = rows.filter(r => r.short).map(r => r.id), odd = rows.filter(r => r.odd).map(r => r.id), after = rows.filter(r => r.after && r.flagged).map(r => r.id);
    return { rows, short, odd, after, pattern: rows.filter(r => r.flagged).length >= PATTERN, replyBy: t.letterOn ? addDays(t.letterOn, t.replyDays) : "",
      recent: t.entries.filter(x => x.date && daysBetween(x.date, today) <= AFTER_DAYS && daysBetween(x.date, today) >= 0).length };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.entries.length) out.push("Log each time the landlord or their workers came in: the date and time, when and how you were told, why, who came in and what happened. Write it down the same day.");
    out.push(`The notice period is set to ${t.noticeHours} hours. Check your lease and your state's law; many states require 24 hours, some 48, and some only \"reasonable\" notice.`);
    if (A.short.length) out.push(`${A.short.join(", ")}: less than ${t.noticeHours} hours' notice or none, without an emergency or your OK.`);
    if (A.odd.length) out.push(`${A.odd.join(", ")}: outside usual hours (before ${EARLY} or after ${LATE}).`);
    if (A.after.length) out.push(`${A.after.join(", ")} came within ${AFTER_DAYS} days after your complaint or repair request on ${t.complainedOn}. Many states treat harassment after a complaint as retaliation.`);
    if (A.pattern) out.push("Repeated entries without proper notice can breach your right to quiet enjoyment. Keep the log, photos and messages; a court or housing office will want dates.");
    out.push("Don't change the locks or block entry without checking your lease and state law first; ask in writing for proper notice instead.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  function entryLine(x, r) {
    return `${longDate(x.date)}${x.time ? ` at ${esc(x.time)}` : ""}: ${esc(REASONS[x.reason])}${x.who ? `, ${esc(x.who)}` : ""}; ${r.hours == null ? "no notice" : `${r.hours} hours' notice (${esc(HOW[x.noticeHow].toLowerCase())})`}${x.what ? `. ${esc(x.what)}` : ""}`;
  }
  function noticeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), bad = t.entries.filter(x => A.rows.find(r => r.id === x.id).flagged);
    return p(longDate(today)) + p(`To: ${esc(t.landlord) || "[landlord]"}`) + p(`Re: Entry into ${esc(t.address) || "[address]"}`)
      + p(`You or people working for you have entered my home without proper notice:`) + ul(bad.length ? bad.map(x => entryLine(x, A.rows.find(r => r.id === x.id))) : ["[date, time, notice given]"])
      + p(`Except in a real emergency, please give me at least ${t.noticeHours} hours' written notice of the date, a reasonable time and the reason for any entry, as the lease and state law require. Please reply in writing within ${t.replyDays} days.`)
      + sign(name);
  }
  function logHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    const rows = t.entries.map(x => { const r = A.rows.find(y => y.id === x.id); return `<tr><td>${esc(x.id)}</td><td>${esc(x.date)} ${esc(x.time)}</td><td>${r.hours == null ? "None" : `${r.hours} h, ${esc(HOW[x.noticeHow].toLowerCase())}`}</td><td>${esc(REASONS[x.reason])}</td><td>${esc(x.who)}</td><td>${esc(PERMISSION[x.permission])}</td><td>${esc(x.what)}${r.flagged ? ` <strong>[${[r.short ? "short notice" : "", r.odd ? "odd hour" : ""].filter(Boolean).join(", ")}]</strong>` : ""}</td></tr>`; }).join("");
    return p(`<strong>Log of landlord entries: ${esc(t.address) || "[address]"}</strong>`) + p(`Prepared by ${esc(name) || "[your name]"} on ${longDate(today)}. Notice period used: ${t.noticeHours} hours.${t.complainedOn ? ` Complaint or repair request made ${longDate(t.complainedOn)}.` : ""}`)
      + `<table border="1" cellpadding="4" style="border-collapse: collapse; width: 100%;"><tr><th>#</th><th>Date and time</th><th>Notice</th><th>Reason</th><th>Who</th><th>Permission</th><th>What happened</th></tr>${rows || `<tr><td colspan="7">[entries]</td></tr>`}</table>`
      + p(`${A.short.length} of ${t.entries.length} entries came with less than the required notice.`);
  }
  function housingHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: Local housing or code enforcement office${t.state ? `, ${esc(t.state)}` : ""}`) + p(`Re: Landlord entering without notice, ${esc(t.address) || "[address]"}`)
      + p(`My landlord, ${esc(t.landlord) || "[landlord]"}, has entered my home ${t.entries.length} time${t.entries.length === 1 ? "" : "s"}, ${A.short.length} without the required notice${A.odd.length ? ` and ${A.odd.length} at unreasonable hours` : ""}.${A.after.length ? ` These began after I complained or asked for repairs on ${longDate(t.complainedOn)}.` : ""}${t.letterOn ? ` I asked in writing on ${longDate(t.letterOn)} for proper notice.` : ""} A log is attached.`)
      + p("I ask your office to look into this and tell me what help is available.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), out = [];
    if (t.letterOn) out.push({ id: "lne-reply", type: "deadline", kind: "landlord-entry", title: "Landlord reply on entry notice (your letter)", due: addDays(t.letterOn, t.replyDays), rule: `${t.replyDays} days after your letter`, steps: ["If entries continue, send the log to the housing office."], servedOn: t.letterOn, method: "", count: 1, done: false });
    return out;
  }

  return { HOW, REASONS, PERMISSION, TAG, read, set, addEntry, updateEntry, removeEntry, attachDocs, hoursNotice, analysis, warnings, noticeHtml, logHtml, housingHtml, deadlineEntries };
});
