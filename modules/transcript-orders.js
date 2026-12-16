// Transcript orders (#505): ordering a hearing or deposition transcript from the court reporter, tracking it, and,
// for an appeal, which hearings the record needs and the deadline to order them. When a transcript arrives it is
// filed as evidence and marked as a transcript (ex.deposition, depositions.js) so its lines cite as page:line.
//   caseData.transcriptOrders = [{ id: "TR1", kind: "hearing" | "deposition", what, date, witness, reporter, contact,
//     speed, pages, rate (cents a page), orderedOn, receivedOn, cost (cents), exhibit (uid), notes }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TranscriptOrders = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const clerkDates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const procHistory = () => (isNode ? require("./procedural-history") : self.ProceduralHistory);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");

  // Delivery times court reporters commonly offer (the federal courts use these categories)
  const SPEEDS = {
    ordinary: { label: "Ordinary (30 days)", days: 30 },
    "14day": { label: "14-day", days: 14 },
    expedited: { label: "Expedited (7 days)", days: 7 },
    "3day": { label: "3-day", days: 3 },
    daily: { label: "Daily (next day)", days: 1 }
  };
  const DEFAULT_RATE = 400; // cents a page: a rough guess until the reporter quotes one

  // When an appellant must order the transcript, counted from the notice of appeal (entered from memory; check)
  const APPEAL = {
    US: { days: 14, cite: "Fed. R. App. P. 10(b)(1)", text: "Order the transcript of the parts of the proceedings the appeal needs within 14 days after filing the notice of appeal, or file a certificate that none will be ordered." },
    GA: { days: 30, cite: "O.C.G.A. § 5-6-42", text: "The transcript the notice of appeal designates is to be filed within 30 days after the notice of appeal is filed, unless the court extends the time." }
  };

  function list(caseData) {
    if (!Array.isArray(caseData.transcriptOrders)) caseData.transcriptOrders = [];
    return caseData.transcriptOrders;
  }
  const find = (caseData, id) => list(caseData).find(o => o.id === str(id).toUpperCase());

  function clean(fields = {}, old = {}) {
    const o = { ...old };
    if ("kind" in fields) o.kind = fields.kind === "deposition" ? "deposition" : "hearing";
    for (const k of ["what", "witness", "reporter", "contact", "notes"]) if (k in fields) o[k] = str(fields[k]);
    for (const k of ["date", "orderedOn", "receivedOn"]) if (k in fields) o[k] = iso(fields[k]);
    if ("speed" in fields) o.speed = SPEEDS[fields.speed] ? fields.speed : "ordinary";
    if ("pages" in fields) o.pages = Math.max(0, Math.round(Number(fields.pages) || 0));
    if ("rate" in fields) o.rate = Math.max(0, Math.round(Number(fields.rate) || 0));
    if ("cost" in fields) o.cost = Math.max(0, Math.round(Number(fields.cost) || 0));
    if ("forAppeal" in fields) o.forAppeal = !!fields.forAppeal;
    o.kind = o.kind || "hearing";
    o.speed = o.speed || "ordinary";
    if (o.rate == null) o.rate = DEFAULT_RATE;
    return o;
  }

  function add(caseData, fields) {
    const o = clean(fields);
    if (!o.what && !o.witness) return { error: "Say which hearing or deposition the transcript is of." };
    if (!o.what) o.what = `Deposition of ${o.witness}`;
    const n = list(caseData).reduce((m, x) => Math.max(m, Number(String(x.id).slice(2)) || 0), 0) + 1;
    o.id = `TR${n}`;
    list(caseData).push(o);
    syncCalendar(caseData);
    return { order: o };
  }

  function update(caseData, id, fields) {
    const i = list(caseData).findIndex(o => o.id === str(id).toUpperCase());
    if (i < 0) return { error: `No transcript order ${id}.` };
    Object.assign(caseData.transcriptOrders[i], clean(fields, caseData.transcriptOrders[i]));
    syncCalendar(caseData);
    return { order: caseData.transcriptOrders[i] };
  }

  function remove(caseData, id) {
    caseData.transcriptOrders = list(caseData).filter(o => o.id !== str(id).toUpperCase());
    syncCalendar(caseData);
  }

  /** Cents: pages times the rate a page */
  const estimate = o => (Number(o.pages) || 0) * (o.rate == null ? DEFAULT_RATE : Number(o.rate) || 0);
  const money = cents => `$${(Math.round(Number(cents) || 0) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

  /** When it should arrive: the order date plus the delivery time */
  function expected(o) {
    if (!o.orderedOn) return "";
    return clerkDates().addDays(o.orderedOn, (SPEEDS[o.speed] || SPEEDS.ordinary).days);
  }

  function status(o, today = "") {
    if (o.receivedOn) return { state: "received", text: `Received ${o.receivedOn}` };
    if (!o.orderedOn) return { state: "draft", text: "Not ordered yet" };
    const due = expected(o);
    if (today && due && due < today) return { state: "late", text: `Late: expected ${due}` };
    return { state: "ordered", text: `Ordered ${o.orderedOn}, expected ${due}` };
  }

  const sameDay = (caseData, date) => list(caseData).some(o => o.date === date);

  /** Past hearings and trials on the calendar with no transcript ordered */
  function suggestions(caseData, today) {
    const seen = new Set();
    return (caseData.clerkCalendarEvents || [])
      .filter(e => /hearing|trial|conference/i.test(str(e.type)) && iso(e.date) && (!today || e.date <= today))
      .filter(e => !sameDay(caseData, e.date) && !seen.has(e.date) && seen.add(e.date))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(e => ({ kind: "hearing", what: str(e.title) || `${str(e.type)} on ${e.date}`, date: e.date }));
  }

  /** For an appeal: the deadline to order transcripts and the hearings the record needs */
  function appealNeeds(caseData, lawId = "US", today = "") {
    const a = caseData.appeal || {};
    const rule = APPEAL[lawId] || APPEAL.US;
    const noticeOn = iso(a.noticeFiledOn);
    let due = "";
    if (noticeOn) due = clerkDates().rollToCourtDay(clerkDates().addDays(noticeOn, rule.days)).date;
    const fromHistory = (() => {
      try { return procHistory().steps(caseData, { today: today || undefined }).filter(s => /hearing|trial|argument|conference/i.test(s.text)).map(s => ({ date: s.date, what: s.text })); }
      catch { return []; }
    })();
    const fromCalendar = (caseData.clerkCalendarEvents || []).filter(e => /hearing|trial|conference/i.test(str(e.type)) && iso(e.date) && (!today || e.date <= today))
      .map(e => ({ date: e.date, what: str(e.title) || str(e.type) }));
    const byDate = new Map();
    for (const h of [...fromCalendar, ...fromHistory]) if (!byDate.has(h.date)) byDate.set(h.date, h);
    const hearings = [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date))
      .map(h => ({ ...h, order: list(caseData).find(o => o.date === h.date) || null }));
    return { noticeOn, due, rule, hearings };
  }

  /** Calendar entries: each order's expected delivery and the appeal's order-by date */
  function syncCalendar(caseData, lawId) {
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    caseData.clerkCalendarEvents = caseData.clerkCalendarEvents.filter(e => !e.transcriptOrder);
    for (const o of list(caseData)) {
      const due = expected(o);
      if (due && !o.receivedOn) caseData.clerkCalendarEvents.push({ type: "Deadline", date: due, time: "", title: `Transcript ${o.id} expected: ${o.what}`, location: "", notes: o.reporter ? `From ${o.reporter}` : "", transcriptOrder: o.id });
    }
    const need = appealNeeds(caseData, lawId || caseData.transcriptLaw || "US");
    if (need.due && need.hearings.some(h => !h.order || !h.order.orderedOn)) {
      caseData.clerkCalendarEvents.push({ type: "Deadline", date: need.due, time: "", title: "Order the transcripts for the appeal", location: "", notes: need.rule.cite, transcriptOrder: "appeal" });
    }
  }

  /** Marks an order received and links the filed transcript; returns how its lines are cited */
  function markReceived(caseData, id, { date, exhibit } = {}) {
    const o = find(caseData, id);
    if (!o) return { error: `No transcript order ${id}.` };
    o.receivedOn = iso(date) || o.receivedOn || "";
    if (exhibit) o.exhibit = exhibit;
    syncCalendar(caseData);
    return { order: o };
  }

  /** What to set on the filed exhibit so its lines cite as page:line ("Mar. 2, 2026 Hr'g Tr. 12:4") */
  function depositionMark(o) {
    if (o.kind === "deposition") return { witness: o.witness || o.what.replace(/^Deposition of\s+/i, ""), date: o.date || "" };
    const D = clerkDates();
    const when = o.date ? D.formatDate(o.date).replace(/^(\w{3})\w*/, "$1.").replace(/^May\./, "May") : "";
    return { witness: o.what, date: o.date || "", citeAs: `${when ? `${when} ` : ""}Hr'g Tr.`, transcriptOrder: o.id };
  }

  /** The order to the court reporter, as a letter */
  function orderHtml(caseData, o, { requester = "", address = "", email = "", phone = "", today = "", caseName = "", caseNumber = "", court = "" } = {}) {
    const s = SPEEDS[o.speed] || SPEEDS.ordinary;
    const rows = [
      ["Case", [caseName, caseNumber && `No. ${caseNumber}`].filter(Boolean).join(", ")],
      ["Court", court],
      ["Transcript of", o.what],
      [o.kind === "deposition" ? "Deposition date" : "Hearing date", o.date],
      ["Delivery", s.label],
      ["Estimated pages", o.pages ? String(o.pages) : ""],
      ["Estimated cost", o.pages ? `${money(estimate(o))} (${money(o.rate)} a page)` : ""],
      ["Format", "PDF and a text copy with page and line numbers"]
    ].filter(r => r[1]);
    return `<p>${esc(today)}</p>
      <p>${esc(o.reporter || "Court reporter")}${o.contact ? `<br>${esc(o.contact)}` : ""}</p>
      <p><strong>Transcript order</strong></p>
      <p>Please prepare and deliver the transcript described below. Please tell me the cost before you begin if it will be more than the estimate, and whether you need a deposit.</p>
      <table style="border-collapse: collapse;">${rows.map(([k, v]) => `<tr><td style="padding: 2px 12px 2px 0; vertical-align: top;"><strong>${esc(k)}</strong></td><td style="padding: 2px 0;">${esc(v)}</td></tr>`).join("")}</table>
      ${o.notes ? `<p>${esc(o.notes)}</p>` : ""}
      <p>Thank you,</p>
      <p>${esc(requester)}${address ? `<br>${esc(address).replace(/\n/g, "<br>")}` : ""}${email ? `<br>${esc(email)}` : ""}${phone ? `<br>${esc(phone)}` : ""}</p>`;
  }

  return { SPEEDS, DEFAULT_RATE, APPEAL, list, find, add, update, remove, estimate, money, expected, status, suggestions, appealNeeds, syncCalendar, markReceived, depositionMark, orderHtml };
});
