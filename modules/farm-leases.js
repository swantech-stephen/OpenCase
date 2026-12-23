// Farmland leases (#1098). Cash-rent and crop-share leases often run year to year, and a notice to end or change one
// usually has to be given by a date before the lease year ends; miss it and the lease carries on. Keeps each lease
// (landlord or tenant, the other party, fields, acres, rent, lease year, written or oral, the notice rule the user
// enters from the lease or their state), rent due and paid, and each side's duties; works out the last day to give
// notice; drafts a notice to end or change the lease and a rent receipt. Nothing about the notice rule is assumed.
//
//   caseData.farmLeases = { leases: [{ id: FL1, role, other, otherContact, fieldIds, acres, kind, rent (cents per acre),
//     share, yearStart (MM-DD), written, noticeBy (MM-DD), noticeDays, noticeHow, noticeGivenOn, duties: [], notes,
//     rents: [{ id: R1, dueOn, amount (cents), paidOn, paid (cents) }] }] }
//
// Pure logic with no DOM code, shared by the browser (window.FarmLeases) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FarmLeases = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const farmLogs = () => (isNode ? require("./farm-logs") : self.FarmLogs);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/, MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : 0; const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const md = v => (MD.test(str(v)) ? str(v) : "");
  const whole = (v, max) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= max ? n : 0; };
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const seqOf = (ids, p) => `${p}${ids.reduce((m, id) => Math.max(m, Number(String(id).slice(p.length)) || 0), 0) + 1}`;

  const ROLES = { tenant: "I rent the land (tenant)", landlord: "I own the land (landlord)" };
  const KINDS = { cash: "Cash rent", share: "Crop share", flex: "Flexible cash rent", pasture: "Pasture or grazing", other: "Other" };
  const TAG = "farm-lease";

  const readRent = x => ({ id: str(x.id), dueOn: date(x.dueOn), amount: stored(x.amount), paidOn: date(x.paidOn), paid: stored(x.paid) });
  const readLease = x => ({ id: str(x.id), role: ROLES[x.role] ? x.role : "tenant", other: str(x.other), otherContact: str(x.otherContact),
    fieldIds: [...new Set((Array.isArray(x.fieldIds) ? x.fieldIds : []).map(str).filter(Boolean))], acres: num(x.acres), kind: KINDS[x.kind] ? x.kind : "cash",
    rent: stored(x.rent), share: str(x.share), yearStart: md(x.yearStart), written: x.written === true, noticeBy: md(x.noticeBy), noticeDays: whole(x.noticeDays, 730),
    noticeHow: str(x.noticeHow), noticeGivenOn: date(x.noticeGivenOn), duties: (Array.isArray(x.duties) ? x.duties : []).map(str).filter(Boolean), notes: str(x.notes),
    rents: (Array.isArray(x.rents) ? x.rents : []).filter(y => y && y.id).map(readRent) });
  function read(caseData) {
    const t = caseData && caseData.farmLeases && typeof caseData.farmLeases === "object" ? caseData.farmLeases : {};
    return { leases: (Array.isArray(t.leases) ? t.leases : []).filter(x => x && x.id).map(readLease) };
  }
  const save = (caseData, t) => { caseData.farmLeases = t; return t; };
  const FIELDS = ["role", "other", "otherContact", "fieldIds", "acres", "kind", "rent", "share", "yearStart", "written", "noticeBy", "noticeDays", "noticeHow", "noticeGivenOn", "duties", "notes"];
  const check = f => {
    const bd = ["noticeGivenOn", "dueOn", "paidOn"].find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    const bm = ["yearStart", "noticeBy"].find(k => k in f && str(f[k]) && !MD.test(str(f[k]))); if (bm) return `${bm} is a month and day, MM-DD (for example 03-01).`;
    if ("role" in f && !ROLES[f.role]) return `role is one of ${Object.keys(ROLES).join(", ")}.`;
    if ("kind" in f && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("noticeDays" in f && str(f.noticeDays) && !whole(f.noticeDays, 730)) return "noticeDays is a whole number of days before the lease year ends, from the lease or your state's rule.";
    return "";
  };
  const apply = (x, f) => { const o = { ...x }; for (const k of FIELDS) if (k in f) o[k] = k === "rent" ? dollars(f.rent) : k === "written" ? f.written === true || f.written === "true" || f.written === "yes" : k === "duties" && typeof f.duties === "string" ? f.duties.split(/\n|;/) : f[k]; return readLease(o); };

  function addLease(caseData, f = {}) {
    if (!str(f.other)) return { error: "Name the other side (the landlord or the tenant)." };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), lease = apply({ id: seqOf(t.leases.map(x => x.id), "FL"), rents: [] }, f);
    t.leases.push(lease); save(caseData, t); return { lease };
  }
  function updateLease(caseData, id, f = {}) {
    const t = read(caseData), i = t.leases.findIndex(x => x.id === id); if (i < 0) return { error: `No lease ${id}.` };
    const bad = check(f); if (bad) return { error: bad };
    if ("other" in f && !str(f.other)) return { error: "The lease needs the other side's name." };
    t.leases[i] = apply(t.leases[i], f); save(caseData, t); return { lease: t.leases[i] };
  }
  function addRent(caseData, id, f = {}) {
    const t = read(caseData), x = t.leases.find(y => y.id === id); if (!x) return { error: `No lease ${id}.` };
    if (!date(f.dueOn)) return { error: "Enter the date the rent is due (YYYY-MM-DD)." };
    const bad = check(f); if (bad) return { error: bad };
    const rent = readRent({ id: seqOf(t.leases.flatMap(y => y.rents.map(z => z.id)), "R"), dueOn: f.dueOn, amount: f.amount != null && str(f.amount) ? dollars(f.amount) : yearlyRent(x, caseData), paidOn: f.paidOn, paid: dollars(f.paid) });
    x.rents.push(rent); save(caseData, t); return { rent };
  }
  function payRent(caseData, rid, f = {}) {
    const t = read(caseData), x = t.leases.find(y => y.rents.some(z => z.id === rid)); if (!x) return { error: `No rent ${rid}.` };
    const bad = check(f); if (bad) return { error: bad };
    const r = x.rents.find(z => z.id === rid);
    r.paidOn = date(f.paidOn) || todayIso(); r.paid = f.paid != null && str(f.paid) ? dollars(f.paid) : r.amount;
    save(caseData, t); return { rent: r };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = JSON.stringify(t);
    t.leases = t.leases.filter(x => x.id !== id);
    for (const x of t.leases) x.rents = x.rents.filter(z => z.id !== id);
    if (JSON.stringify(t) === n) return { error: `Nothing called ${id}.` };
    save(caseData, t); return { removed: id };
  }

  const fieldsOf = (caseData, x) => { const F = farmLogs(); return F && caseData.farm ? F.state(caseData).fields.filter(f => x.fieldIds.includes(f.id)) : []; };
  const acresOf = (caseData, x) => x.acres || fieldsOf(caseData, x).reduce((s, f) => s + (Number(f.acres) || 0), 0);
  const yearlyRent = (x, caseData) => (x.kind === "share" ? 0 : Math.round(x.rent * (caseData ? acresOf(caseData, x) : x.acres)));
  /** The next lease-year start on or after today */
  function nextYearStart(x, today = todayIso()) {
    if (!x.yearStart) return "";
    const y = Number(today.slice(0, 4)), d = `${y}-${x.yearStart}`;
    return d > today ? d : `${y + 1}-${x.yearStart}`;
  }
  const addYear = d => `${Number(d.slice(0, 4)) + 1}${d.slice(4)}`;
  /** The last day for notice before the lease year starting on start */
  function deadlineFor(x, start) {
    if (!start) return "";
    if (x.noticeDays) return addDays(start, -x.noticeDays);
    if (x.noticeBy) { const y = Number(start.slice(0, 4)), d = `${y}-${x.noticeBy}`; return d < start ? d : `${y - 1}-${x.noticeBy}`; }
    return "";
  }
  /** The next notice deadline still ahead, and the lease year it's for: once this year's has passed, it's next year's */
  function noticeWindow(x, today = todayIso()) {
    let start = nextYearStart(x, today), by = deadlineFor(x, start);
    if (by && by < today) { start = addYear(start); by = deadlineFor(x, start); }
    return { start, by };
  }
  const noticeDeadline = (x, today) => noticeWindow(x, today).by;
  /** Notice the user gave counts for the lease year that follows it; late if after that year's deadline */
  const givenFor = x => { if (!x.noticeGivenOn) return null; const start = nextYearStart(x, x.noticeGivenOn), by = deadlineFor(x, start); return { start, by, late: !!by && x.noticeGivenOn > by }; };

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = { noticeBy: {}, yearStart: {}, overdue: [], owed: {}, yearly: {}, given: {} };
    for (const x of t.leases) {
      const w = noticeWindow(x, today), g = givenFor(x);
      out.yearStart[x.id] = w.start; out.noticeBy[x.id] = g && g.start === w.start ? "" : w.by; out.yearly[x.id] = yearlyRent(x, caseData);
      if (g) out.given[x.id] = g;
      out.owed[x.id] = x.rents.filter(r => r.dueOn <= today).reduce((s, r) => s + Math.max(0, r.amount - r.paid), 0);
      for (const r of x.rents) if (r.dueOn < today && r.paid < r.amount) out.overdue.push(r.id);
    }
    return out;
  }
  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], soon = addDays(today, 60);
    for (const x of t.leases) {
      const name = `${x.other}${x.fieldIds.length ? ` (${fieldsOf(caseData, x).map(f => f.name).join(", ")})` : ""}`;
      if (!x.written) out.push(`${name}: the lease is oral. Write down the terms you both agreed to (rent, dates, duties) and ask the other side to sign or confirm by text or email.`);
      if (!x.yearStart) out.push(`${name}: enter when the lease year starts (for example 03-01) so the notice date can be worked out.`);
      else if (!x.noticeBy && !x.noticeDays) out.push(`${name}: enter the notice rule from the lease or your state (a date like 09-01, or a number of days before the lease year ends). If the lease is silent, look up your state's farm lease termination rule.`);
      const by = A.noticeBy[x.id];
      if (by && by <= soon) out.push(`${name}: to end or change the lease for the year starting ${A.yearStart[x.id]}, the notice has to be received by ${by}${x.noticeHow ? ` (${x.noticeHow})` : ""}. Send it so you can prove delivery.`);
      const g = A.given[x.id];
      if (g && g.late && g.start >= today) out.push(`${name}: notice given ${x.noticeGivenOn} is after the ${g.by} deadline for the lease year starting ${g.start}; the lease may carry on for that year.`);
      if (A.owed[x.id]) out.push(`${name}: ${money(A.owed[x.id])} in rent is past due${x.role === "tenant" ? "; pay it or get any change agreed in writing" : "; send a written reminder with the amount and due date"}.`);
      if (x.kind === "share" && !x.share) out.push(`${name}: write down how the crop and costs are shared.`);
    }
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone]`);
  function noticeHtml(caseData, id, { name = "", today = todayIso(), change = "end", terms = "" } = {}) {
    const t = read(caseData), x = t.leases.find(y => y.id === id); if (!x) return "";
    const start = noticeWindow(x, today).start, fields = fieldsOf(caseData, x);
    const land = fields.length ? fields.map(f => `${esc(f.name)}${f.acres ? ` (${f.acres} acres)` : ""}${f.fsa ? `, ${esc(f.fsa)}` : ""}`).join("; ") : x.acres ? `${x.acres} acres` : "[describe the land]";
    return p(longDate(today)) + p(`To: ${esc(x.other)}${x.otherContact ? `<br>${esc(x.otherContact)}` : ""}`) + p(`Re: ${x.written ? "Farm lease" : "Oral farm lease"} of ${land}`)
      + (change === "end" ? p(`This is notice that the lease of this land ends at the end of the current lease year${start ? `, and will not continue after ${longDate(addDays(start, -1))}` : ""}.`)
        : p(`This is notice that the lease of this land will continue for the lease year starting ${longDate(start) || "[date]"} only on these changed terms: ${esc(terms) || "[new rent and terms]"}. Please tell me in writing whether you agree.`))
      + p("Please confirm in writing that you received this notice.") + sign(name);
  }
  function receiptHtml(caseData, rid, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), x = t.leases.find(y => y.rents.some(z => z.id === rid)); if (!x) return "";
    const r = x.rents.find(z => z.id === rid);
    return p(longDate(today)) + p(`<strong>Rent receipt</strong>`) + p(`Received from ${x.role === "landlord" ? esc(x.other) : esc(name) || "[tenant]"} the sum of ${money(r.paid || r.amount)}${r.paidOn ? ` on ${longDate(r.paidOn)}` : ""}, for rent due ${longDate(r.dueOn)} on the farm lease of ${x.acres ? `${x.acres} acres` : "[land]"}.`)
      + p(`Received by: ${x.role === "landlord" ? esc(name) || "[landlord]" : esc(x.other)}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], base = { type: "deadline", kind: "farm-lease", servedOn: "", method: "", count: 1, done: false };
    for (const x of t.leases) {
      const by = A.noticeBy[x.id];
      if (by) out.push({ ...base, id: `fl-notice-${x.id}`, title: `Last day for notice to end or change the lease: ${x.other}`, due: by, rule: x.noticeDays ? `${x.noticeDays} days before the lease year starting ${A.yearStart[x.id]} (as you entered)` : `${x.noticeBy} before the lease year (as you entered)`, steps: ["Decide whether to keep, change or end the lease.", "Send the notice so you can prove it was received."] });
      for (const r of x.rents) if (r.dueOn >= today && r.paid < r.amount) out.push({ ...base, id: `fl-rent-${r.id}`, title: `Farm rent due: ${x.other}`, due: r.dueOn, rule: "Rent due date from the lease", steps: [x.role === "tenant" ? "Pay by check or transfer and keep the record." : "Send a receipt when paid."] });
    }
    return out;
  }

  return { ROLES, KINDS, TAG, read, addLease, updateLease, addRent, payRent, remove, nextYearStart, noticeWindow, noticeDeadline, analysis, warnings, noticeHtml, receiptHtml, deadlineEntries, money };
});
