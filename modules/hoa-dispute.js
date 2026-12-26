// HOA dispute (#800): violation notices and fines, the assessment ledger, sections of the governing documents,
// a records request and a request for a hearing, and warnings when a lien or collection letter shows up. Amounts in
// cents. Pure: shared with Node tests.
//
// State notes are starting points to check against the current statute and the association's own documents.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HoaDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STATES = {
    FL: { name: "Florida", law: "Florida Homeowners' Association Act, Fla. Stat. ch. 720", recordsDays: 10, records: "Fla. Stat. § 720.303(5)", fines: "Fla. Stat. § 720.305(2): at least 14 days' written notice and a chance for a hearing before a committee of members before a fine or suspension" },
    GA: { name: "Georgia", law: "Georgia Property Owners' Association Act, O.C.G.A. § 44-3-220 et seq. (if the association is under it), and the Nonprofit Corporation Code", recordsDays: 5, records: "O.C.G.A. § 14-3-1602 (written request at least 5 business days ahead)", fines: "the declaration and bylaws; check them for notice and hearing steps" },
    US: { name: "Another state", law: "the state's HOA or nonprofit law and the governing documents", recordsDays: null, records: "the state's nonprofit or HOA law and the bylaws", fines: "the declaration and bylaws" }
  };
  const NOTICE_KINDS = { violation: "Violation notice", fine: "Fine", lien: "Lien or notice of lien", collection: "Collection or attorney letter", other: "Other letter" };
  const LEDGER_KINDS = { assessment: "Assessment", special: "Special assessment", "late-fee": "Late fee", interest: "Interest", fine: "Fine", legal: "Legal or collection fee", payment: "Payment", credit: "Credit" };
  const CREDITS = new Set(["payment", "credit"]);

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  function cents(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return Math.round(v * 100);
    const n = Number(String(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  function addBusinessDays(d, n) {
    let t = ms(d), left = n;
    while (left > 0) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; }
    return iso(t);
  }

  const arr = v => (Array.isArray(v) ? v : []);
  const TEXT = ["association", "manager", "account", "property", "associationAddress"];
  function read(caseData) {
    const h = caseData && caseData.hoa && typeof caseData.hoa === "object" ? caseData.hoa : {};
    const out = { state: STATES[h.state] ? h.state : "", notices: arr(h.notices), ledger: arr(h.ledger), sections: arr(h.sections), recordsRequestedOn: h.recordsRequestedOn || "", recordsReceivedOn: h.recordsReceivedOn || "" };
    TEXT.forEach(k => { out[k] = h[k] || ""; });
    return out;
  }
  function store(caseData) {
    if (!caseData.hoa || typeof caseData.hoa !== "object") caseData.hoa = {};
    return caseData.hoa;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;
  function push(caseData, key, prefix, item) {
    const h = store(caseData); h[key] = arr(h[key]);
    const out = { id: nextId(h[key], prefix), ...item };
    h[key].push(out);
    return out;
  }

  function set(caseData, fields = {}) {
    if (fields.state && !STATES[fields.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    for (const k of ["recordsRequestedOn", "recordsReceivedOn"]) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const h = store(caseData);
    TEXT.concat(["state", "recordsRequestedOn", "recordsReceivedOn"]).forEach(k => { if (fields[k] !== undefined) h[k] = str(fields[k]); });
    return { hoa: read(caseData) };
  }

  function addNotice(caseData, { on, kind = "violation", rule, amount, cureBy, hearingOffered = false, what } = {}) {
    if (!isDate(on)) return { error: "Enter the date on the letter (YYYY-MM-DD)." };
    if (!NOTICE_KINDS[kind]) return { error: `Kind is one of: ${Object.keys(NOTICE_KINDS).join(", ")}.` };
    if (cureBy && !isDate(cureBy)) return { error: "The cure date should be YYYY-MM-DD." };
    return { notice: push(caseData, "notices", "N", { on, kind, rule: str(rule), what: str(what), amount: cents(amount), cureBy: cureBy || "", hearingOffered: Boolean(hearingOffered), respondedOn: "", response: "" }) };
  }
  function respond(caseData, id, { respondedOn, response } = {}) {
    const n = arr(store(caseData).notices).find(x => x.id === id);
    if (!n) return { error: `No notice ${id}.` };
    if (respondedOn && !isDate(respondedOn)) return { error: "The date should be YYYY-MM-DD." };
    if (respondedOn !== undefined) n.respondedOn = respondedOn || "";
    if (response !== undefined) n.response = str(response);
    return { notice: n };
  }
  function addEntry(caseData, { on, kind = "assessment", amount, note } = {}) {
    if (!isDate(on)) return { error: "Enter the date of the charge or payment (YYYY-MM-DD)." };
    if (!LEDGER_KINDS[kind]) return { error: `Kind is one of: ${Object.keys(LEDGER_KINDS).join(", ")}.` };
    const a = cents(amount);
    if (!a || a < 0) return { error: "Enter the amount." };
    return { entry: push(caseData, "ledger", "L", { on, kind, amount: a, note: str(note) }) };
  }
  /** A section of the declaration, bylaws or rules that matters, in the user's words or quoted */
  function addSection(caseData, { doc, section, says, exhibitId } = {}) {
    if (!str(section) && !str(says)) return { error: "Which section, and what does it say?" };
    return { section: push(caseData, "sections", "S", { doc: str(doc) || "Declaration", section: str(section), says: str(says), exhibitId: str(exhibitId) }) };
  }
  function remove(caseData, list, id) {
    if (!["notices", "ledger", "sections"].includes(list)) return false;
    const h = store(caseData), before = arr(h[list]).length;
    h[list] = arr(h[list]).filter(x => x.id !== id);
    return h[list].length !== before;
  }

  function totals(caseData) {
    const h = read(caseData), by = {};
    let charged = 0, paid = 0;
    h.ledger.forEach(e => { by[e.kind] = (by[e.kind] || 0) + e.amount; if (CREDITS.has(e.kind)) paid += e.amount; else charged += e.amount; });
    const extras = (by["late-fee"] || 0) + (by.interest || 0) + (by.fine || 0) + (by.legal || 0);
    return { charged, paid, balance: charged - paid, by, extras };
  }

  function recordsDue(caseData) {
    const h = read(caseData), s = STATES[h.state];
    if (!s || !s.recordsDays || !h.recordsRequestedOn) return null;
    return { due: addBusinessDays(h.recordsRequestedOn, s.recordsDays), days: s.recordsDays, rule: s.records };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const h = read(caseData), t = totals(caseData), out = [], s = STATES[h.state];
    const serious = h.notices.filter(n => n.kind === "lien" || n.kind === "collection");
    if (serious.length) out.push(`A ${serious.map(n => NOTICE_KINDS[n.kind].toLowerCase()).join(" and ")} is in the file. A lien for unpaid assessments can lead to foreclosure in many states. Read it for the amount claimed and the date to respond, and ask in writing for an itemized account.`);
    if (h.state === "FL" && h.notices.some(n => n.kind === "fine" && !n.hearingOffered)) out.push(`A fine has no hearing marked. ${STATES.FL.fines}.`);
    h.notices.filter(n => n.cureBy && !n.respondedOn).forEach(n => {
      const left = Math.round((ms(n.cureBy) - ms(today)) / 86400000);
      out.push(left >= 0 ? `${NOTICE_KINDS[n.kind]} of ${n.on}: cure or respond by ${n.cureBy} (${left} day${left === 1 ? "" : "s"}).` : `${NOTICE_KINDS[n.kind]} of ${n.on}: the cure date ${n.cureBy} has passed without a response noted.`);
    });
    if (h.notices.length && !h.sections.length) out.push("Add the sections of the declaration, bylaws or rules the notices rely on. They usually decide what's allowed, the fine amounts and the steps the board must follow.");
    if (t.extras && t.by.payment && t.extras > 0) out.push(`${money(t.extras)} of the charges are late fees, interest, fines or legal fees. Ask for the document section that allows each one.`);
    const r = recordsDue(caseData);
    if (r && !h.recordsReceivedOn && r.due < today) out.push(`The records were asked for on ${h.recordsRequestedOn}; the usual time (${r.rule}) ended ${r.due}.`);
    if (s && h.state !== "US") out.push(`State law to check: ${s.law}.`);
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const head = (h, today, re) => `<p>${esc(fmt(today))}</p>
<p>Board of Directors<br>${esc(h.association || "[Association]")}${h.manager ? `<br>c/o ${esc(h.manager)}` : ""}<br>${esc(h.associationAddress) || "[Address]"}</p>
<p><strong>Re: ${re}${h.property ? `; ${esc(h.property)}` : ""}${h.account ? `; account ${esc(h.account)}` : ""}</strong></p>`;
  const sign = me => `<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]</p>`;

  function recordsRequestHtml(caseData, { me = "", today = todayIso(), items } = {}) {
    const h = read(caseData), s = STATES[h.state] || STATES.US;
    const list = arr(items).length ? arr(items) : ["The declaration, bylaws, and rules and regulations in effect, with all amendments", "My account ledger with every charge, fee, fine, interest and payment", "The current budget and the most recent financial statements", "Board meeting minutes for the last 12 months", "Every violation notice, photo and committee or board decision about my property"];
    return `${head(h, today, "Request to inspect and copy records")}
<p>As an owner, I ask to inspect and copy the following records${s.recordsDays ? ` under ${esc(s.records)}` : ""}:</p>
<ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
<p>Please tell me in writing when and where I can inspect them, or send copies to the address below with the cost of copying, if any.</p>
${sign(me)}`;
  }

  function hearingRequestHtml(caseData, noticeId, { me = "", today = todayIso() } = {}) {
    const h = read(caseData), n = h.notices.find(x => x.id === noticeId);
    if (!n) return "";
    const secs = h.sections.map(x => `<li>${esc(x.doc)}${x.section ? ` § ${esc(x.section)}` : ""}${x.says ? `: ${esc(x.says)}` : ""}</li>`).join("");
    return `${head(h, today, `Request for a hearing on the ${esc(NOTICE_KINDS[n.kind].toLowerCase())} dated ${esc(fmt(n.on))}`)}
<p>I received your ${esc(NOTICE_KINDS[n.kind].toLowerCase())} dated ${esc(fmt(n.on))}${n.rule ? `, citing ${esc(n.rule)}` : ""}${n.amount ? `, for ${esc(money(n.amount))}` : ""}. I dispute it and ask for a hearing before the board or its committee before any fine is imposed or collected.</p>
<p>${esc(n.response) || "[Why the notice is wrong, or what has been done to fix it.]"}</p>
${secs ? `<p>The governing documents provide:</p><ul>${secs}</ul>` : ""}
<p>Please send the date, time and place of the hearing in writing, and copies of any photos or reports the notice relies on.</p>
${sign(me)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const h = read(caseData), out = [];
    h.notices.filter(n => n.cureBy && !n.respondedOn && n.cureBy >= today).forEach(n => out.push({ id: `hoa-cure-${n.id}`, type: "watch", kind: "hoa-cure", title: `${h.association || "HOA"}: cure or respond to the ${NOTICE_KINDS[n.kind].toLowerCase()}`, due: n.cureBy, rule: "Date stated in the notice", steps: ["Fix it, or ask in writing for a hearing, and keep proof of sending."], servedOn: n.on, method: "", count: 1, done: false }));
    const r = recordsDue(caseData);
    if (r && !h.recordsReceivedOn && r.due >= today) out.push({ id: "hoa-records", type: "watch", kind: "hoa-records", title: `${h.association || "HOA"}: records due`, due: r.due, rule: `${r.days} business days (${r.rule})`, steps: ["If the records don't come, follow up in writing."], servedOn: h.recordsRequestedOn, method: "", count: 1, done: false });
    return out;
  }

  return { STATES, NOTICE_KINDS, LEDGER_KINDS, cents, money, read, set, addNotice, respond, addEntry, addSection, remove, totals, recordsDue, warnings, recordsRequestHtml, hearingRequestHtml, deadlineEntries };
});
