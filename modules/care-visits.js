// Care visits (#1236): the record of care in an injury, disability or workers' comp matter. Every visit, what was
// done and what comes next, matched with Medical bills and the explanations of benefits read there, so a visit with
// no bill, a bill with no visit and an EOB with no bill stand out. Logged on the computer or with the Care visits
// phone app. Pure logic, shared with the tests; the page is open-care-visits.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CareVisits = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const KINDS = { er: "Emergency room", urgent: "Urgent care", doctor: "Doctor", specialist: "Specialist", pt: "Physical therapy", chiro: "Chiropractor",
    imaging: "Imaging (X-ray, MRI, CT)", surgery: "Surgery or procedure", counseling: "Counseling", dentist: "Dentist", pharmacy: "Pharmacy", other: "Other" };
  const BILL_DAYS = 60;      // a visit with no bill this long after is worth asking about
  const NEAR_DAYS = 3;       // a bill's date of service this close to the visit's date is the same visit
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => str(v).replace(/\s+/g, " ").trim().slice(0, n);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

  /** Dollars ("1,234.50", "$80") or cents (a number) → whole cents, or 0 */
  function cents(v) {
    if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
    const n = Number(str(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  }
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  /** "03/05/2026", "3/5/26" or "2026-03-05" → "2026-03-05", or "" */
  function isoDate(v) {
    const s = str(v).trim();
    if (ISO.test(s)) return s;
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
    if (!m) return "";
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }

  /** A provider's name for matching: "Valley Physical Therapy, LLC" → "valley physical therapy" */
  function providerKey(name) {
    return str(name).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\b(llc|inc|pc|pllc|pa|ltd|corp|co|the|of|dr|md|do|dds)\b/g, " ").replace(/\s+/g, " ").trim();
  }
  function sameProvider(a, b) {
    const x = providerKey(a), y = providerKey(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const [s, l] = x.length < y.length ? [x, y] : [y, x];
    return (s.includes(" ") || s.length >= 8) && (` ${l} `).includes(` ${s} `);   // one short word is too loose
  }

  function store(caseData) {
    if (!caseData.careVisits || !Array.isArray(caseData.careVisits.visits)) caseData.careVisits = { visits: [] };
    return caseData.careVisits;
  }
  const list = caseData => (caseData && caseData.careVisits && Array.isArray(caseData.careVisits.visits) ? caseData.careVisits.visits : [])
    .slice().sort((a, b) => str(a.on).localeCompare(str(b.on)) || str(a.id).localeCompare(str(b.id)));
  const find = (caseData, id) => list(caseData).find(v => v.id === id) || null;

  /** Checked fields for a visit: { fields } or { error } */
  function clean(input = {}) {
    const on = isoDate(input.on);
    if (!on) return { error: "When was the visit? Use YYYY-MM-DD." };
    const provider = clip(input.provider, 160);
    if (!provider) return { error: "Who was the visit with? Name the provider." };
    const nextOn = isoDate(input.nextOn);
    if (input.nextOn && !nextOn) return { error: "The next appointment's date should be YYYY-MM-DD." };
    return { fields: {
      on, provider, kind: KINDS[input.kind] ? input.kind : "other", what: clip(input.what, 600),
      nextOn, nextTime: /^\d{1,2}:\d{2}$/.test(str(input.nextTime)) ? str(input.nextTime) : "", nextWhat: clip(input.nextWhat, 200),
      paid: cents(input.paid), miles: Math.max(0, Math.round(Number(input.miles) * 10) / 10 || 0), note: clip(input.note, 2000)
    } };
  }

  function add(caseData, input = {}, { source = "you", now = new Date() } = {}) {
    const c = clean(input);
    if (c.error) return c;
    const s = store(caseData);
    const same = s.visits.find(v => v.on === c.fields.on && sameProvider(v.provider, c.fields.provider) && v.kind === c.fields.kind);
    if (same) return { error: `A ${KINDS[same.kind].toLowerCase()} visit with ${same.provider} on ${same.on} is already logged.`, visit: same };
    const n = s.visits.reduce((m, v) => Math.max(m, Number(str(v.id).replace(/^CV/, "")) || 0), 0) + 1;
    const visit = { id: `CV${n}`, ...c.fields, photos: (Array.isArray(input.photos) ? input.photos : []).map(str).filter(Boolean).slice(0, 8), source: source === "phone" ? "phone" : "you", at: new Date(now).toISOString() };
    s.visits.push(visit);
    return { visit };
  }

  function update(caseData, id, input = {}) {
    const v = find(caseData, id);
    if (!v) return { error: `No visit ${id}.` };
    const c = clean({ ...v, ...input, paid: input.paid !== undefined ? input.paid : v.paid });
    if (c.error) return c;
    Object.assign(v, c.fields);
    return { visit: v };
  }

  function remove(caseData, id) {
    const s = store(caseData), before = s.visits.length;
    s.visits = s.visits.filter(v => v.id !== id);
    return before === s.visits.length ? { error: `No visit ${id}.` } : { removed: id };
  }

  /** Providers already in the case: logged visits, Medical bills and EOBs read there */
  function providers(caseData) {
    const names = [...list(caseData).map(v => v.provider), ...bills(caseData).map(b => b.provider), ...eobs(caseData).map(r => r.provider)];
    const out = [];
    for (const n of names.map(x => clip(x, 160)).filter(Boolean)) if (!out.some(o => sameProvider(o, n))) out.push(n);
    return out.sort((a, b) => a.localeCompare(b)).slice(0, 80);
  }

  const bills = caseData => (caseData && caseData.medicalBills && Array.isArray(caseData.medicalBills.bills) ? caseData.medicalBills.bills : []);
  const eobs = caseData => (caseData && caseData.medicalBills && Array.isArray(caseData.medicalBills.readings) ? caseData.medicalBills.readings : []).filter(r => r && r.kind === "eob");
  /** The dates of service a bill shows: its own and its lines' */
  const billDates = b => [b.serviceOn, ...(Array.isArray(b.lines) ? b.lines.map(l => l && l.date) : [])].map(isoDate).filter(Boolean);
  /** The bill for a visit: the same provider, and a date of service near the visit's when the bill shows any */
  function billFor(caseData, visit) {
    return bills(caseData).find(b => sameProvider(b.provider, visit.provider) && (() => {
      const ds = billDates(b);
      return !ds.length || ds.some(d => Math.abs(days(d, visit.on)) <= NEAR_DAYS);
    })()) || null;
  }

  /**
   * The record of care next to the bills: { rows: [{ visit, bill, status }], noBill, billNoVisit, eobNoBill, waiting }.
   * status is "billed", "waiting" (no bill yet, under BILL_DAYS) or "no-bill".
   */
  function matchBills(caseData, { today = todayIso() } = {}) {
    const rows = list(caseData).map(visit => {
      const bill = billFor(caseData, visit);
      const status = bill ? "billed" : days(visit.on, today) >= BILL_DAYS ? "no-bill" : "waiting";
      return { visit, bill, status, age: days(visit.on, today) };
    });
    const visits = list(caseData);
    const billNoVisit = bills(caseData).filter(b => !visits.some(v => sameProvider(b.provider, v.provider) && (() => {
      const ds = billDates(b);
      return !ds.length || ds.some(d => Math.abs(days(d, v.on)) <= NEAR_DAYS);
    })()));
    const eobNoBill = eobs(caseData).filter(r => !bills(caseData).some(b => sameProvider(b.provider, r.provider)));
    return { rows, noBill: rows.filter(r => r.status === "no-bill"), waiting: rows.filter(r => r.status === "waiting"), billNoVisit, eobNoBill };
  }

  /** Appointments still to come, soonest first */
  function upcoming(caseData, { today = todayIso() } = {}) {
    return list(caseData).filter(v => v.nextOn && v.nextOn >= today).map(v => ({ on: v.nextOn, time: v.nextTime, provider: v.provider, what: v.nextWhat, from: v.id }))
      .sort((a, b) => a.on.localeCompare(b.on));
  }

  /** The calendar entry for a visit's next appointment, or null */
  function calendarEvent(visit) {
    if (!visit || !visit.nextOn) return null;
    return { title: `Appointment: ${visit.provider}${visit.nextWhat ? ` (${visit.nextWhat})` : ""}`.slice(0, 200), date: visit.nextOn, ...(visit.nextTime ? { time: visit.nextTime } : {}),
      type: "Appointment", notes: `Set at the ${visit.on} visit (${visit.id}).` };
  }

  function summary(caseData, { today = todayIso() } = {}) {
    const vs = list(caseData), m = matchBills(caseData, { today });
    const byKind = {};
    vs.forEach(v => { byKind[v.kind] = (byKind[v.kind] || 0) + 1; });
    return { visits: vs.length, first: vs[0] ? vs[0].on : "", last: vs.length ? vs[vs.length - 1].on : "", providers: new Set(vs.map(v => providerKey(v.provider))).size,
      paid: vs.reduce((s, v) => s + (v.paid || 0), 0), miles: Math.round(vs.reduce((s, v) => s + (v.miles || 0), 0) * 10) / 10, byKind,
      noBill: m.noBill.length, billNoVisit: m.billNoVisit.length, eobNoBill: m.eobNoBill.length, upcoming: upcoming(caseData, { today }).length };
  }

  /** The record of care as plain text, one visit a line, for a proof packet or the agent */
  function timelineText(caseData, { today = todayIso(), labelOf = u => u } = {}) {
    const m = matchBills(caseData, { today });
    if (!m.rows.length) return "";
    const s = summary(caseData, { today });
    const head = `Record of care: ${s.visits} visit${s.visits === 1 ? "" : "s"} with ${s.providers} provider${s.providers === 1 ? "" : "s"}, ${s.first} to ${s.last}.` +
      `${s.paid ? ` Paid out of pocket: ${money(s.paid)}.` : ""}${s.miles ? ` Miles driven for care: ${s.miles}.` : ""}`;
    return [head, ...m.rows.map(({ visit: v, bill, status }) => `- ${v.on} · ${v.provider} · ${KINDS[v.kind]}${v.what ? ` · ${v.what}` : ""}` +
      `${v.paid ? ` · paid ${money(v.paid)}` : ""}${v.photos && v.photos.length ? ` · ${v.photos.map(labelOf).join(", ")}` : ""}` +
      ` · ${status === "billed" ? `bill: ${bill.provider}${bill.account ? ` #${bill.account}` : ""}` : status === "no-bill" ? "no bill yet" : "bill not due yet"}`)].join("\n");
  }

  return { KINDS, BILL_DAYS, NEAR_DAYS, cents, money, isoDate, providerKey, sameProvider, list, find, clean, add, update, remove, providers, billFor, matchBills, upcoming, calendarEvent, summary, timelineText };
});
