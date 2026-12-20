// Pay stubs (#1182). Reads the numbers on a pay stub (the pay period, regular and overtime hours, the rate, gross and
// net pay) from its text or with a model, keeps them for the person to check against the image and confirm, splits each
// confirmed stub over the workweeks it covers, and lines those weeks up next to the hours in the Work hours clock. It
// reads what the stubs say; it doesn't say what is owed. Kept as:
//
//   caseData.payStubs = { stubs: [{ id: "S1", exhibitUid, periodStart, periodEnd, payDate, hoursRegular, hoursOvertime,
//                                   rate, overtimeRate, gross, net, employer, status: "read"|"confirmed",
//                                   readBy: "text"|"model"|"person" }] }      money in cents, hours as numbers
//
// Pure logic with no DOM code, shared by the browser (window.PayStubs) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PayStubs = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const money = c => (c == null ? "" : `$${(Math.round(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const round2 = n => Math.round(n * 100) / 100;

  /** "$1,234.50", "1234.5", 1234.5 -> cents, or null */
  function cents(v) {
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
    const m = /\d[\d,]*(?:\.\d+)?|\.\d+/.exec(str(v).replace(/\s/g, ""));
    if (!m) return null;
    const n = Number(m[0].replace(/,/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  function hours(v) {
    if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? round2(v) : null;
    const m = /\d+(?:\.\d+)?|\.\d+/.exec(str(v));
    return m ? round2(Number(m[0])) : null;
  }

  /** "03/01/2026", "3/1/26", "2026-03-01", "Mar 1, 2026", "1 March 2026" -> "2026-03-01", or "" */
  function isoDate(v) {
    const t = str(v);
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
    let y, mo, d;
    if (m) [y, mo, d] = [m[1], m[2], m[3]].map(Number);
    else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t))) { [mo, d, y] = [m[1], m[2], m[3]].map(Number); if (y < 100) y += 2000; }
    else if ((m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(t))) { mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; d = Number(m[2]); y = Number(m[3]); }
    else if ((m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i.exec(t))) { mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; d = Number(m[1]); y = Number(m[3]); }
    else return "";
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 1970 && y <= 2100)) return "";
    const out = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return new Date(`${out}T12:00:00Z`).toISOString().slice(0, 10) === out ? out : "";
  }
  const DATE = String.raw`(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?,?\s+\d{4})`;
  const NUM = String.raw`(\d[\d,]*(?:\.\d+)?|\.\d+)`;
  const AMT = String.raw`\$?\s*(\d[\d,]*\.\d{2})`;

  /** The text of an exhibit's pages */
  function textOf(exhibit) {
    return (exhibit && Array.isArray(exhibit.pages) ? exhibit.pages : [])
      .map(pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text))).filter(Boolean).join("\n\n");
  }

  /** Whether text reads like a pay stub (earnings statement) */
  function looksLikeStub(text) {
    const t = str(text).toLowerCase();
    if (!t) return false;
    let score = 0;
    for (const re of [/pay\s*(period|date)|period\s*(beginning|ending|start|end)/, /gross\s*(pay|earnings|wages)?/, /net\s*pay|take[- ]home/, /\bregular\b|\breg\b/, /overtime|\bo\/?t\b/, /earnings\s*statement|pay\s*stub|paystub|statement\s*of\s*earnings/, /federal\s*(income\s*)?tax|fica|social\s*security|medicare|withholding/, /\bytd\b|year[- ]to[- ]date/]) if (re.test(t)) score++;
    return score >= 3;
  }

  /** Earnings line "Regular 40.00 15.00 600.00": hours, rate, amount in the order most stubs print them */
  function earningsLine(text, label) {
    const re = new RegExp(String.raw`(?:^|\n)[ \t]*(?:${label})[^\n\d$]*?${NUM}\s+\$?\s*${NUM}\s+\$?\s*${NUM}`, "i");
    const m = re.exec(text);
    if (!m) return null;
    const a = Number(m[1].replace(/,/g, "")), b = Number(m[2].replace(/,/g, "")), c = Number(m[3].replace(/,/g, ""));
    // hours x rate should come out near the amount; if not, it's probably current and year-to-date amounts instead
    if (Math.abs(a * b - c) > Math.max(1, c * 0.02)) return null;
    return { hours: round2(a), rate: Math.round(b * 100), amount: Math.round(c * 100) };
  }
  function labelled(text, label, pattern) {
    const m = new RegExp(String.raw`(?:${label})\s*[:#]?\s*${pattern}`, "i").exec(text);
    return m || null;
  }

  /** Reads what it can from a stub's text; fields it can't find are left out */
  function readText(text) {
    const t = str(text).replace(/\r/g, "");
    const out = {};
    let m = new RegExp(String.raw`(?:pay\s*period|period)\s*(?:dates?)?\s*[:#]?\s*(?:from\s*)?${DATE}\s*(?:-|–|—|to|through|thru)\s*${DATE}`, "i").exec(t);
    if (m) { out.periodStart = isoDate(m[1]); out.periodEnd = isoDate(m[2]); }
    if (!out.periodStart) { m = labelled(t, String.raw`period\s*(?:beginning|begin|start(?:ing)?|from)(?:\s*date)?`, DATE); if (m) out.periodStart = isoDate(m[1]); }
    if (!out.periodEnd) { m = labelled(t, String.raw`period\s*(?:ending|end(?:ed)?|to)(?:\s*date)?|week\s*ending`, DATE); if (m) out.periodEnd = isoDate(m[1]); }
    m = labelled(t, String.raw`(?:pay|check|advice|deposit)\s*date`, DATE); if (m) out.payDate = isoDate(m[1]);
    const reg = earningsLine(t, String.raw`regular(?:\s*(?:pay|hours|earnings|wages))?|reg(?:ular)?\.?\s*(?:pay|hrs|hours)?|hourly`);
    if (reg) { out.hoursRegular = reg.hours; out.rate = reg.rate; }
    const ot = earningsLine(t, String.raw`overtime(?:\s*(?:pay|hours|1\.5x?))?|o\/?t(?:\s*(?:pay|hrs|hours|1\.5x?))?`);
    if (ot) { out.hoursOvertime = ot.hours; out.overtimeRate = ot.rate; }
    else if (/overtime|\bo\/?t\b/i.test(t)) { m = labelled(t, String.raw`overtime\s*hours|o\/?t\s*hours`, NUM); if (m) out.hoursOvertime = hours(m[1]); }
    if (out.hoursRegular == null) { m = labelled(t, String.raw`(?:regular|total)\s*hours(?:\s*worked)?|hours\s*worked`, NUM); if (m) out.hoursRegular = hours(m[1]); }
    if (out.rate == null) { m = labelled(t, String.raw`(?:hourly|pay)\s*rate|rate\s*of\s*pay|\brate\b`, String.raw`\$?\s*${NUM}`); if (m) out.rate = cents(m[1]); }
    m = labelled(t, String.raw`(?:total\s*)?gross(?:\s*(?:pay|earnings|wages))?(?:\s*(?:this\s*period|current))?`, AMT); if (m) out.gross = cents(m[1]);
    m = labelled(t, String.raw`net\s*(?:pay|amount|check)?(?:\s*(?:this\s*period|current))?|take[- ]home(?:\s*pay)?`, AMT); if (m) out.net = cents(m[1]);
    m = /(?:^|\n)\s*(?:employer|company|paid\s*by)\s*[:#]\s*([^\n]{2,80})/i.exec(t); if (m) out.employer = str(m[1]);
    for (const k of Object.keys(out)) if (out[k] === "" || out[k] == null) delete out[k];
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: { name: "pay_stub", strict: false, schema: { type: "object", properties: {
      periodStart: { type: "string", description: "First day of the pay period, YYYY-MM-DD" },
      periodEnd: { type: "string", description: "Last day of the pay period, YYYY-MM-DD" },
      payDate: { type: "string", description: "Pay or check date, YYYY-MM-DD" },
      hoursRegular: { type: "number" }, hoursOvertime: { type: "number" },
      rate: { type: "number", description: "Regular hourly rate in dollars" }, overtimeRate: { type: "number", description: "Overtime hourly rate in dollars" },
      gross: { type: "number", description: "Gross pay this period in dollars (not year to date)" }, net: { type: "number", description: "Net pay this period in dollars" },
      employer: { type: "string" } } } }
  };
  function messages(text) {
    return [
      { role: "system", content: "You read pay stubs. Copy the numbers printed on the stub for this pay period only (not year-to-date totals). Dates as YYYY-MM-DD, money and rates in dollars as plain numbers. Leave out anything the stub doesn't show; never work out or guess a number. Reply with JSON only." },
      { role: "user", content: `Pay stub text:\n\n${str(text).slice(0, 12000)}` }
    ];
  }
  /** A model's reply (object) -> the same shape readText gives */
  function fromModel(reply) {
    const r = reply && typeof reply === "object" ? reply : {}, out = {};
    for (const k of ["periodStart", "periodEnd", "payDate"]) { const d = isoDate(r[k]); if (d) out[k] = d; }
    for (const k of ["hoursRegular", "hoursOvertime"]) { const h = hours(r[k]); if (h != null && str(r[k]) !== "") out[k] = h; }
    for (const k of ["rate", "overtimeRate", "gross", "net"]) { const c = cents(r[k]); if (c != null && str(r[k]) !== "") out[k] = c; }
    if (str(r.employer)) out.employer = str(r.employer).slice(0, 200);
    return out;
  }

  function state(caseData) {
    const s = caseData.payStubs && typeof caseData.payStubs === "object" && !Array.isArray(caseData.payStubs) ? caseData.payStubs : {};
    if (!Array.isArray(s.stubs)) s.stubs = [];
    caseData.payStubs = s;
    return s;
  }
  const list = caseData => ((caseData && caseData.payStubs && Array.isArray(caseData.payStubs.stubs)) ? caseData.payStubs.stubs : []);

  /** Checks and normalizes typed or read fields; returns { fields } or { error } */
  function clean(fields = {}) {
    const f = {};
    for (const k of ["periodStart", "periodEnd", "payDate"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (!v) { f[k] = ""; continue; }
      const d = isoDate(v);
      if (!d) return { error: `${{ periodStart: "The period start", periodEnd: "The period end", payDate: "The pay date" }[k]} should be a date (YYYY-MM-DD).` };
      f[k] = d;
    }
    for (const k of ["hoursRegular", "hoursOvertime"]) {
      if (!(k in fields)) continue;
      if (str(fields[k]) === "") { f[k] = null; continue; }
      const h = hours(fields[k]);
      if (h == null || h > 400) return { error: "Hours should be a number like 40 or 7.5." };
      f[k] = h;
    }
    for (const k of ["rate", "overtimeRate", "gross", "net"]) {
      if (!(k in fields)) continue;
      if (str(fields[k]) === "") { f[k] = null; continue; }
      const c = typeof fields[k] === "number" && Number.isInteger(fields[k]) && fields.inCents ? fields[k] : cents(fields[k]);
      if (c == null || c < 0) return { error: "Amounts should look like 15.50 or 1,200.00." };
      f[k] = c;
    }
    if ("employer" in fields) f.employer = str(fields.employer).slice(0, 200);
    if (f.periodStart && f.periodEnd && f.periodEnd < f.periodStart) return { error: "The period ends before it starts." };
    return { fields: f };
  }

  /** Adds what was read from a stub; a stub already read from the same exhibit is updated instead (unless confirmed) */
  function add(caseData, { exhibitUid = "", readBy = "text", ...fields } = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const c = clean({ ...fields, inCents: true });
    if (c.error) return c;
    const s = state(caseData), uid = str(exhibitUid);
    const same = uid && s.stubs.find(x => x.exhibitUid === uid);
    if (same) {
      if (same.status === "confirmed") return { stub: same, kept: true };
      Object.assign(same, c.fields, { readBy: ["text", "model", "person"].includes(readBy) ? readBy : "text" });
      return { stub: same, updated: true };
    }
    const stub = { id: `S${s.stubs.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`, exhibitUid: uid,
      periodStart: "", periodEnd: "", payDate: "", hoursRegular: null, hoursOvertime: null, rate: null, overtimeRate: null, gross: null, net: null, employer: "",
      ...c.fields, status: "read", readBy: ["text", "model", "person"].includes(readBy) ? readBy : "text" };
    s.stubs.push(stub);
    return { stub };
  }
  /** Fixes fields a person checked against the stub (amounts as typed, like "612.50") */
  function update(caseData, id, fields = {}) {
    const stub = list(caseData).find(x => x.id === id);
    if (!stub) return { error: `No pay stub ${id}.` };
    const c = clean(fields);
    if (c.error) return c;
    Object.assign(stub, c.fields);
    if (Object.keys(c.fields).length) stub.readBy = "person";
    if (stub.periodStart && stub.periodEnd && stub.periodEnd < stub.periodStart) return { error: "The period ends before it starts." };
    return { stub };
  }
  function confirm(caseData, id, yes = true) {
    const stub = list(caseData).find(x => x.id === id);
    if (!stub) return { error: `No pay stub ${id}.` };
    if (yes && (!stub.periodStart || !stub.periodEnd)) return { error: "Fill in the pay period's first and last day before confirming." };
    stub.status = yes ? "confirmed" : "read";
    return { stub };
  }
  function remove(caseData, id) {
    const s = state(caseData), n = s.stubs.length;
    s.stubs = s.stubs.filter(x => x.id !== id);
    return s.stubs.length < n;
  }

  const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const weekOf = (day, weekStart = 0) => { const d = new Date(`${day}T12:00:00Z`); return addDays(day, -((d.getUTCDay() - weekStart + 7) % 7)); };

  /** A stub's period split into the workweeks it covers, hours and gross shared by the days in each */
  function weeksOf(stub, weekStart = 0) {
    if (!stub || !ISO.test(str(stub.periodStart)) || !ISO.test(str(stub.periodEnd)) || stub.periodEnd < stub.periodStart) return [];
    const days = [];
    for (let d = stub.periodStart; d <= stub.periodEnd && days.length < 62; d = addDays(d, 1)) days.push(d);
    const out = [];
    for (const d of days) {
      const w = weekOf(d, weekStart);
      let row = out.find(x => x.weekOf === w);
      if (!row) out.push(row = { weekOf: w, days: 0 });
      row.days++;
    }
    const total = days.length, paidHours = (Number(stub.hoursRegular) || 0) + (Number(stub.hoursOvertime) || 0);
    let gLeft = stub.gross == null ? null : Number(stub.gross);
    return out.map((row, i) => {
      const share = row.days / total, last = i === out.length - 1;
      const gross = gLeft == null ? null : (last ? gLeft : Math.round(Number(stub.gross) * share));
      if (gLeft != null) gLeft -= gross;
      return { weekOf: row.weekOf, days: row.days, of: total, paidHours: round2(paidHours * share), overtimeHours: round2((Number(stub.hoursOvertime) || 0) * share), gross, rate: stub.rate, stubId: stub.id, split: out.length > 1 };
    });
  }

  /** Confirmed stubs by week next to the hours worked: [{ weekOf, worked, paidHours, paid, rate, gap, stubs, split }] */
  function compare(caseData, { weekStart = 0, worked = [], includeRead = false } = {}) {
    const rows = [];
    for (const stub of list(caseData).filter(x => includeRead || x.status === "confirmed")) {
      for (const w of weeksOf(stub, weekStart)) {
        let r = rows.find(x => x.weekOf === w.weekOf);
        if (!r) rows.push(r = { weekOf: w.weekOf, paidHours: 0, paid: 0, rate: null, stubs: [], split: false });
        r.paidHours = round2(r.paidHours + w.paidHours);
        if (w.gross != null) r.paid += w.gross;
        if (w.rate) r.rate = w.rate;
        r.stubs.push(stub.id);
        r.split = r.split || w.split;
      }
    }
    for (const w of Array.isArray(worked) ? worked : []) if (w && ISO.test(str(w.weekOf)) && !rows.find(r => r.weekOf === w.weekOf)) rows.push({ weekOf: w.weekOf, paidHours: null, paid: null, rate: null, stubs: [], split: false });
    for (const r of rows) {
      const w = (Array.isArray(worked) ? worked : []).find(x => x && x.weekOf === r.weekOf);
      r.worked = w && Number.isFinite(Number(w.hours)) ? round2(Number(w.hours)) : null;
      r.gap = r.worked != null && r.paidHours != null ? round2(r.worked - r.paidHours) : null;
    }
    return rows.sort((a, b) => a.weekOf.localeCompare(b.weekOf));
  }
  /** Weeks where the hours worked are more than the hours the stubs show paid */
  const shortWeeks = (caseData, opts) => compare(caseData, opts).filter(r => r.gap != null && r.gap > 0.01);

  /** Fills each week's paid amount and rate in Unpaid wages from confirmed stubs; hours come from the work log, the
   *  week already there, or (if neither) the hours the stub shows */
  function apply(caseData, WageClaim, { weekStart = 0, worked = [] } = {}) {
    const have = (caseData.wageClaim && Array.isArray(caseData.wageClaim.weeks)) ? caseData.wageClaim.weeks : [];
    const done = [], errors = [];
    for (const r of compare(caseData, { weekStart, worked })) {
      if (!r.stubs.length) continue;
      const old = have.find(x => x.weekOf === r.weekOf);
      const hrs = r.worked != null ? r.worked : old ? old.hours : r.paidHours;
      const res = WageClaim.addWeek(caseData, { weekOf: r.weekOf, hours: hrs, paid: (r.paid / 100).toFixed(2), rate: r.rate ? (r.rate / 100).toFixed(2) : (old && old.rate ? (old.rate / 100).toFixed(2) : "") });
      if (res.error) errors.push(`${r.weekOf}: ${res.error}`);
      else done.push({ weekOf: r.weekOf, hours: hrs, paid: r.paid, hoursFrom: r.worked != null ? "work log" : old ? "unpaid wages" : "stub", replaced: res.replaced });
    }
    return { weeks: done, errors };
  }

  /** One line for lists and the agent */
  function line(stub) {
    if (!stub) return "";
    const parts = [stub.periodStart && stub.periodEnd ? `${stub.periodStart} to ${stub.periodEnd}` : "period not read"];
    if (stub.hoursRegular != null) parts.push(`${stub.hoursRegular} regular hours`);
    if (stub.hoursOvertime) parts.push(`${stub.hoursOvertime} overtime hours`);
    if (stub.rate != null) parts.push(`${money(stub.rate)}/hr`);
    if (stub.gross != null) parts.push(`gross ${money(stub.gross)}`);
    return `${stub.id}: ${parts.join(", ")} (${stub.status === "confirmed" ? "confirmed" : "not checked yet"})`;
  }

  return { cents, hours, isoDate, textOf, looksLikeStub, readText, SCHEMA, messages, fromModel, add, update, confirm, remove, weeksOf, weekOf, compare, shortWeeks, apply, line, money, list };
});
