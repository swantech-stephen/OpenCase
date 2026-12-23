// Code enforcement notice (#949). A city or county notice of violation (overgrowth, junk vehicles, unpermitted work,
// occupancy) sets a date to fix it and a date to appeal, and fines can add up daily. This keeps the notice, each
// violation as fixed, disputed or still open with before-and-after photos (exhibits), the daily fine exposure, and
// drafts a request for more time, an appeal or hearing request, and a compliance letter that lists the photos.
//
//   caseData.codeEnforcement = { agency, caseNo, address, noticeOn, inspectedOn, fixBy, appealBy, hearingOn,
//     finePerDay (cents), finesFrom, extensionAskedOn, extendedTo, complianceSentOn, resolvedOn,
//     items: [{ id, what, code, status: "open"|"fixed"|"disputed", fixedOn, why, before: [uid], after: [uid] }], notes }
//
// Pure logic with no DOM code, shared by the browser (window.CodeEnforcement) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CodeEnforcement = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const STATUS = { open: "Still to fix", fixed: "Fixed", disputed: "Disputed (not a violation)" };
  const DATES = ["noticeOn", "inspectedOn", "fixBy", "appealBy", "hearingOn", "finesFrom", "extensionAskedOn", "extendedTo", "complianceSentOn", "resolvedOn"];

  function readItem(x) {
    return { id: str(x.id), what: str(x.what), code: str(x.code), status: STATUS[x.status] ? x.status : "open", fixedOn: date(x.fixedOn), why: str(x.why), before: uids(x.before), after: uids(x.after) };
  }
  function read(caseData) {
    const t = caseData && caseData.codeEnforcement && typeof caseData.codeEnforcement === "object" ? caseData.codeEnforcement : {};
    const out = { agency: str(t.agency), caseNo: str(t.caseNo), address: str(t.address), finePerDay: stored(t.finePerDay), notes: str(t.notes) };
    DATES.forEach(k => { out[k] = date(t[k]); });
    out.items = (Array.isArray(t.items) ? t.items : []).filter(x => x && str(x.id) && str(x.what)).map(readItem);
    return out;
  }
  const save = (caseData, t) => { caseData.codeEnforcement = t; return t; };
  const nextId = t => `V${t.items.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["agency", "caseNo", "address", "notes", ...DATES]) if (k in f) t[k] = str(f[k]);
    if ("finePerDay" in f) t.finePerDay = dollars(f.finePerDay);
    return { record: save(caseData, t) };
  }
  function checkItem(f) {
    if ("status" in f && str(f.status) && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    if ("fixedOn" in f && str(f.fixedOn) && !ISO.test(str(f.fixedOn))) return "fixedOn should be YYYY-MM-DD.";
    return "";
  }
  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "What does the notice say is wrong?" };
    const err = checkItem(f); if (err) return { error: err };
    const t = read(caseData), x = readItem({ id: nextId(t), what: f.what, code: f.code, status: f.status || "open", fixedOn: f.fixedOn, why: f.why });
    t.items.push(x); save(caseData, t);
    return { item: x };
  }
  function updateItem(caseData, vid, f = {}) {
    const t = read(caseData), i = t.items.findIndex(x => x.id === vid);
    if (i < 0) return { error: `No violation ${vid}.` };
    if ("what" in f && !str(f.what)) return { error: "A violation needs a description." };
    const err = checkItem(f); if (err) return { error: err };
    const x = { ...t.items[i] };
    for (const k of ["what", "code", "status", "fixedOn", "why"]) if (k in f) x[k] = str(f[k]);
    if (f.status === "fixed" && !x.fixedOn && !("fixedOn" in f)) x.fixedOn = todayIso();
    t.items[i] = readItem(x); save(caseData, t);
    return { item: t.items[i] };
  }
  function removeItem(caseData, vid) {
    const t = read(caseData), n = t.items.length;
    t.items = t.items.filter(x => x.id !== vid);
    if (t.items.length === n) return { error: `No violation ${vid}.` };
    save(caseData, t); return { removed: vid };
  }
  /** Links photos (exhibit uids) to a violation as "before" or "after" */
  function attachPhotos(caseData, vid, which, list = []) {
    if (!["before", "after"].includes(which)) return { error: "Photos are before or after." };
    const t = read(caseData), x = t.items.find(i => i.id === vid);
    if (!x) return { error: `No violation ${vid}.` };
    x[which] = uids([...x[which], ...list]); save(caseData, t);
    return { item: x };
  }
  const tagOf = x => `code-${x.id}`;

  const unresolved = t => !t.resolvedOn && t.items.some(x => x.status !== "fixed");
  /** Fines so far at the daily rate, from the day fines start (or the day after the fix-by date) until resolved or today */
  function fines(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), fixBy = t.extendedTo || t.fixBy;
    const from = t.finesFrom || (fixBy ? addDays(fixBy, 1) : "");
    if (!t.finePerDay || !from) return { from, days: 0, total: 0, perMonth: t.finePerDay * 30, running: false };
    const lastFixed = t.items.length && t.items.every(x => x.status === "fixed") ? t.items.map(x => x.fixedOn).filter(Boolean).sort().pop() : "";
    const end = t.resolvedOn || lastFixed || today;
    // still running: count today too; once fixed or resolved, count up to the day before
    const days = Math.max(0, daysBetween(from, end) + (!t.resolvedOn && !lastFixed ? 1 : 0));
    return { from, end, days, total: days * t.finePerDay, perMonth: t.finePerDay * 30, running: unresolved(t) && today >= from };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), F = fines(caseData, { today }), out = [], fixBy = t.extendedTo || t.fixBy;
    if (!t.noticeOn) out.push("Add the date on the notice and the dates it gives to fix the problem and to appeal.");
    if (t.appealBy && !t.resolvedOn && today <= t.appealBy) out.push(`Appeal or ask for a hearing by ${t.appealBy} (${daysBetween(today, t.appealBy)} days left) if any item isn't a violation. Asking for more time usually doesn't move the appeal date.`);
    if (t.appealBy && today > t.appealBy && t.items.some(x => x.status === "disputed")) out.push(`The appeal date on the notice (${t.appealBy}) has passed with items disputed; ask the code office whether a hearing is still possible.`);
    if (fixBy && unresolved(t)) out.push(today > fixBy ? `The fix-by date${t.extendedTo ? " (extended)" : ""} ${fixBy} has passed with items open.` : `Fix by ${fixBy}${t.extendedTo ? " (extended)" : ""}: ${daysBetween(today, fixBy)} days left.`);
    if (F.running) out.push(`Fines of ${money(t.finePerDay)} a day since ${F.from}: about ${money(F.total)} so far, ${money(F.perMonth)} more every 30 days. Fines left unpaid can become a lien on the property in many places.`);
    else if (t.finePerDay && unresolved(t)) out.push(`Fines would be ${money(t.finePerDay)} a day (${money(F.perMonth)} every 30 days) if not fixed in time.`);
    t.items.filter(x => x.status === "disputed" && !x.why).forEach(x => out.push(`${x.what}: say why it isn't a violation (a permit, an exemption, it's not on your property, it was already fixed).`));
    t.items.filter(x => x.status === "fixed" && !x.after.length).forEach(x => out.push(`${x.what}: add an "after" photo with the date showing it's fixed.`));
    if (t.items.length && t.items.every(x => x.status !== "open") && t.items.some(x => x.status === "fixed") && !t.complianceSentOn && !t.resolvedOn) out.push("Everything is fixed or disputed: send the compliance letter with the photos and ask for a re-inspection in writing.");
    if (t.complianceSentOn && !t.resolvedOn) out.push(`Compliance letter sent ${t.complianceSentOn}; ask for written confirmation that the case is closed and any fines stopped.`);
    out.push("This is a city or county notice. A homeowners association notice is different: use HOA dispute.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.agency) || "[city or county] Code Enforcement"}`)
    + p(`Re: ${re}${t.caseNo ? `, case ${esc(t.caseNo)}` : ""}${t.address ? `, ${esc(t.address)}` : ""}${t.noticeOn ? `, notice dated ${longDate(t.noticeOn)}` : ""}`);
  const itemLine = x => `${esc(x.what)}${x.code ? ` (${esc(x.code)})` : ""}`;
  function extensionHtml(caseData, { name = "", today = todayIso(), until = "", reason = "" } = {}) {
    const t = read(caseData), open = t.items.filter(x => x.status === "open");
    return head(t, today, "Request for more time to comply")
      + p(`I am working to correct the items in the notice${t.fixBy ? `, which gives until ${longDate(t.fixBy)}` : ""}. I ask for more time${until ? `, until ${longDate(until)}` : ""}${reason ? `, because ${esc(reason)}` : ""}.`)
      + (open.length ? p("Still in progress:") + `<ul>${open.map(x => `<li>${itemLine(x)}</li>`).join("")}</ul>` : "")
      + (t.items.some(x => x.status === "fixed") ? p("Already fixed:") + `<ul>${t.items.filter(x => x.status === "fixed").map(x => `<li>${itemLine(x)}${x.fixedOn ? `, ${longDate(x.fixedOn)}` : ""}</li>`).join("")}</ul>` : "")
      + p("Please confirm in writing, and that no fines will accrue during the extension.") + sign(name);
  }
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), disputed = t.items.filter(x => x.status === "disputed");
    return head(t, today, "Appeal and request for a hearing")
      + p(`I appeal the notice of violation and ask for a hearing${t.appealBy ? `. This request is made by the ${longDate(t.appealBy)} deadline in the notice` : ""}.`)
      + (disputed.length ? p("These items are not violations:") + `<ul>${disputed.map(x => `<li>${itemLine(x)}: ${esc(x.why) || "[why it isn't a violation]"}</li>`).join("")}</ul>` : p("[Which items you dispute and why]"))
      + p("Please send me the inspection report, photos and any complaint the notice is based on, and the date, time and place of the hearing.") + sign(name);
  }
  function complianceHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), fixed = t.items.filter(x => x.status === "fixed"), disputed = t.items.filter(x => x.status === "disputed");
    const photos = x => [x.before.length ? `before: ${x.before.map(u => esc(label(u))).join(", ")}` : "", x.after.length ? `after: ${x.after.map(u => esc(label(u))).join(", ")}` : ""].filter(Boolean).join("; ");
    return head(t, today, "Notice of compliance and request for re-inspection")
      + p("The items in the notice have been corrected:")
      + `<ul>${fixed.map(x => `<li>${itemLine(x)}${x.fixedOn ? `, fixed ${longDate(x.fixedOn)}` : ""}${photos(x) ? ` (photos ${photos(x)})` : ""}</li>`).join("") || "<li>[what was fixed and when]</li>"}</ul>`
      + (disputed.length ? p(`I dispute ${disputed.length === 1 ? "this item" : "these items"}, as stated in my appeal: ${disputed.map(itemLine).join("; ")}.`) : "")
      + p("Photos are attached. Please re-inspect, close the case, and confirm in writing that no fines are owed.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (t.resolvedOn) return out;
    const fixBy = t.extendedTo || t.fixBy;
    if (fixBy && unresolved(t)) out.push({ id: "cde-fix", type: "deadline", kind: "code-enforcement", title: `Fix the code violations${t.caseNo ? ` (${t.caseNo})` : ""}`, due: fixBy, rule: t.extendedTo ? "Extended date from the code office" : "Fix-by date on the notice", steps: ["Fix each item, take dated photos, then send the compliance letter from Code enforcement notice."], servedOn: t.noticeOn, method: "", count: 1, done: false });
    if (t.appealBy && t.items.some(x => x.status === "disputed")) out.push({ id: "cde-appeal", type: "deadline", kind: "code-enforcement", title: `Appeal the code violation notice${t.caseNo ? ` (${t.caseNo})` : ""}`, due: t.appealBy, rule: "Appeal date on the notice", steps: ["Draft the appeal and hearing request from Code enforcement notice."], servedOn: t.noticeOn, method: "", count: 1, done: false });
    if (t.hearingOn && today <= t.hearingOn) out.push({ id: "cde-hearing", type: "hearing", kind: "code-enforcement", title: "Code enforcement hearing", due: t.hearingOn, rule: "Date set by the code office or hearing officer", steps: ["Bring dated photos, permits and the compliance letter."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { STATUS, read, set, addItem, updateItem, removeItem, attachPhotos, tagOf, fines, warnings, extensionHtml, appealHtml, complianceHtml, deadlineEntries, money };
});
