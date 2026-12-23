// Employee hours and pay records (#1100). A small business or farm keeps each worker's hours and pay; those records
// decide a wage claim or an audit. Keeps workers (role, pay rate, start, whether the I-9 and W-4 are on file), time
// entries, and pay periods (gross, deductions the user copies from their payroll provider, paid date, stub). Flags
// weeks over 40 hours, pay under hours × rate, hours not in any pay period, periods without a stub, and missing
// forms; prints one worker's record. Records only: no tax or overtime calculations or advice.
//
//   caseData.payrollRecords = { employer, workers: [{ id: W1, name, role, payType, rate (cents), startOn, endOn, i9, w4 }],
//     time: [{ id: T1, workerId, on, hours, notes }], periods: [{ id: PP1, workerId, from, to, gross (cents),
//     deductions (cents), paidOn, stub }] }
//
// Pure logic with no DOM code, shared by the browser (window.PayrollRecords) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PayrollRecords = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const dollars = v => { if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : 0; const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const hrs = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 && n <= 24 ? Math.round(n * 100) / 100 : 0; };
  const yes = v => v === true || v === "true" || v === "yes";
  const seqOf = (ids, p) => `${p}${ids.reduce((m, id) => Math.max(m, Number(String(id).slice(p.length)) || 0), 0) + 1}`;
  /** The Sunday that starts the week containing d */
  const weekOf = d => addDays(d, -new Date(`${d}T12:00:00Z`).getUTCDay());

  const PAY = { hourly: "Hourly", salary: "Salary", piece: "Piece rate", other: "Other" };
  const TAG = "payroll";
  const readW = x => ({ id: str(x.id), name: str(x.name), role: str(x.role), payType: PAY[x.payType] ? x.payType : "hourly", rate: stored(x.rate), startOn: date(x.startOn), endOn: date(x.endOn), i9: x.i9 === true, w4: x.w4 === true });
  const readT = x => ({ id: str(x.id), workerId: str(x.workerId), on: date(x.on), hours: hrs(x.hours), notes: str(x.notes) });
  const readP = x => ({ id: str(x.id), workerId: str(x.workerId), from: date(x.from), to: date(x.to), gross: stored(x.gross), deductions: stored(x.deductions), paidOn: date(x.paidOn), stub: x.stub === true });
  const list = (v, f) => (Array.isArray(v) ? v : []).filter(x => x && x.id).map(f);
  function read(caseData) {
    const t = caseData && caseData.payrollRecords && typeof caseData.payrollRecords === "object" ? caseData.payrollRecords : {};
    return { employer: str(t.employer), workers: list(t.workers, readW), time: list(t.time, readT), periods: list(t.periods, readP) };
  }
  const save = (caseData, t) => { caseData.payrollRecords = t; return t; };
  const check = f => {
    const bd = ["startOn", "endOn", "on", "from", "to", "paidOn"].find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    if ("payType" in f && !PAY[f.payType]) return `payType is one of ${Object.keys(PAY).join(", ")}.`;
    if ("hours" in f && !hrs(f.hours)) return "hours is a number from 0 to 24 for one day.";
    if (date(f.from) && date(f.to) && f.from > f.to) return "The pay period ends before it starts.";
    return "";
  };
  const WK = ["name", "role", "payType", "rate", "startOn", "endOn", "i9", "w4"], PK = ["from", "to", "gross", "deductions", "paidOn", "stub"];
  const merge = (x, f, keys, reader) => { const o = { ...x }; for (const k of keys) if (k in f) o[k] = ["rate", "gross", "deductions"].includes(k) ? dollars(f[k]) : ["i9", "w4", "stub"].includes(k) ? yes(f[k]) : f[k]; return reader(o); };

  function set(caseData, f = {}) { const t = read(caseData); if ("employer" in f) t.employer = str(f.employer); return { record: save(caseData, t) }; }
  function addWorker(caseData, f = {}) {
    if (!str(f.name)) return { error: "Enter the worker's name." };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), worker = merge({ id: seqOf(t.workers.map(x => x.id), "W") }, f, WK, readW); t.workers.push(worker); save(caseData, t); return { worker };
  }
  function updateWorker(caseData, id, f = {}) {
    const t = read(caseData), i = t.workers.findIndex(x => x.id === id); if (i < 0) return { error: `No worker ${id}.` };
    const bad = check(f); if (bad) return { error: bad };
    if ("name" in f && !str(f.name)) return { error: "The worker needs a name." };
    t.workers[i] = merge(t.workers[i], f, WK, readW); save(caseData, t); return { worker: t.workers[i] };
  }
  function addTime(caseData, workerId, f = {}) {
    const t = read(caseData); if (!t.workers.some(x => x.id === workerId)) return { error: `No worker ${workerId}.` };
    if (!date(f.on)) return { error: "Enter the day worked (YYYY-MM-DD)." };
    const bad = check({ hours: f.hours, ...f }); if (bad) return { error: bad };
    const entry = readT({ id: seqOf(t.time.map(x => x.id), "T"), workerId, on: f.on, hours: f.hours, notes: f.notes }); t.time.push(entry); save(caseData, t); return { time: entry };
  }
  function addPeriod(caseData, workerId, f = {}) {
    const t = read(caseData); if (!t.workers.some(x => x.id === workerId)) return { error: `No worker ${workerId}.` };
    if (!date(f.from) || !date(f.to)) return { error: "Enter the pay period's first and last day (YYYY-MM-DD)." };
    const bad = check(f); if (bad) return { error: bad };
    const period = merge({ id: seqOf(t.periods.map(x => x.id), "PP"), workerId }, f, PK, readP); t.periods.push(period); save(caseData, t); return { period };
  }
  function updatePeriod(caseData, id, f = {}) {
    const t = read(caseData), i = t.periods.findIndex(x => x.id === id); if (i < 0) return { error: `No pay period ${id}.` };
    const bad = check({ from: t.periods[i].from, to: t.periods[i].to, ...f }); if (bad) return { error: bad };
    t.periods[i] = merge(t.periods[i], f, PK, readP); save(caseData, t); return { period: t.periods[i] };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = JSON.stringify(t), gone = t.workers.some(x => x.id === id);
    t.workers = t.workers.filter(x => x.id !== id);
    for (const k of ["time", "periods"]) t[k] = t[k].filter(x => x.id !== id && !(gone && x.workerId === id));
    if (JSON.stringify(t) === n) return { error: `Nothing called ${id}.` };
    save(caseData, t); return { removed: id };
  }

  const r2 = n => Math.round(n * 100) / 100;
  function analysis(caseData) {
    const t = read(caseData), out = {};
    for (const w of t.workers) {
      const time = t.time.filter(x => x.workerId === w.id), periods = t.periods.filter(x => x.workerId === w.id), weeks = {};
      for (const x of time) weeks[weekOf(x.on)] = r2((weeks[weekOf(x.on)] || 0) + x.hours);
      const per = periods.map(p => { const h = r2(time.filter(x => x.on >= p.from && x.on <= p.to).reduce((s, x) => s + x.hours, 0)), straight = w.payType === "hourly" ? Math.round(h * w.rate) : 0; return { id: p.id, hours: h, straight, short: straight && p.gross < straight ? straight - p.gross : 0, net: p.gross - p.deductions }; });
      out[w.id] = { hours: r2(time.reduce((s, x) => s + x.hours, 0)), overWeeks: Object.entries(weeks).filter(([, h]) => h > 40).map(([week, h]) => ({ week, hours: h })).sort((a, b) => a.week.localeCompare(b.week)),
        periods: per, unpaidDays: time.filter(x => !periods.some(p => x.on >= p.from && x.on <= p.to)).map(x => x.on).sort(), noStub: periods.filter(p => !p.stub).map(p => p.id), gross: periods.reduce((s, p) => s + p.gross, 0) };
    }
    return out;
  }
  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    for (const w of t.workers) {
      const a = A[w.id];
      if (!w.i9 || !w.w4) out.push(`${w.name}: note where the ${[!w.i9 && "I-9", !w.w4 && "W-4"].filter(Boolean).join(" and ")} ${!w.i9 && !w.w4 ? "are" : "is"} kept.`);
      if (w.payType === "hourly" && !w.rate) out.push(`${w.name}: enter the hourly rate.`);
      for (const o of a.overWeeks) out.push(`${w.name}: ${o.hours} hours in the week of ${o.week}. Check whether overtime rules apply and how it was paid.`);
      for (const p of a.periods) if (p.short) { const pp = t.periods.find(x => x.id === p.id); out.push(`${w.name}: ${pp.from} to ${pp.to} shows ${money(pp.gross)} gross for ${p.hours} hours at ${money(w.rate)}, ${money(p.short)} less than hours × rate.`); }
      const old = a.unpaidDays.filter(d => d < addDays(today, -14));
      if (old.length) out.push(`${w.name}: ${old.length} day${old.length === 1 ? "" : "s"} worked (${old.slice(0, 3).join(", ")}${old.length > 3 ? "…" : ""}) aren't in any pay period yet.`);
      if (a.noStub.length) out.push(`${w.name}: ${a.noStub.length} pay period${a.noStub.length === 1 ? " has" : "s have"} no pay stub on file.`);
    }
    return out;
  }
  function recordHtml(caseData, workerId, { from = "", to = "" } = {}) {
    const t = read(caseData), w = t.workers.find(x => x.id === workerId); if (!w) return "";
    const inR = d => (!from || d >= from) && (!to || d <= to), A = analysis(caseData)[w.id];
    const cell = v => `<td style="border:1px solid #000;padding:3px 6px">${v}</td>`, th = v => `<th style="border:1px solid #000;padding:3px 6px;text-align:left">${v}</th>`;
    const time = t.time.filter(x => x.workerId === w.id && inR(x.on)).sort((a, b) => a.on.localeCompare(b.on)), per = t.periods.filter(x => x.workerId === w.id && inR(x.to)).sort((a, b) => a.from.localeCompare(b.from));
    return `<p><strong>Hours and pay record: ${esc(w.name)}</strong>${t.employer ? `<br>Employer: ${esc(t.employer)}` : ""}<br>${esc(w.role) || "[role]"} · ${esc(PAY[w.payType])}${w.rate ? ` ${money(w.rate)}${w.payType === "hourly" ? " an hour" : ""}` : ""}${w.startOn ? ` · started ${esc(w.startOn)}` : ""}${w.endOn ? ` · ended ${esc(w.endOn)}` : ""}${from || to ? `<br>Period: ${esc(from) || "start"} to ${esc(to) || "today"}` : ""}</p>`
      + `<table style="border-collapse:collapse;font-size:10pt"><tr>${["Day", "Hours", "Notes"].map(th).join("")}</tr>${time.map(x => `<tr>${[esc(x.on), x.hours, esc(x.notes)].map(cell).join("")}</tr>`).join("")}<tr>${[`<strong>Total</strong>`, `<strong>${r2(time.reduce((s, x) => s + x.hours, 0))}</strong>`, ""].map(cell).join("")}</tr></table>`
      + `<p></p><table style="border-collapse:collapse;font-size:10pt"><tr>${["Pay period", "Hours", "Gross", "Deductions", "Net", "Paid", "Stub"].map(th).join("")}</tr>${per.map(p => { const a = A.periods.find(y => y.id === p.id); return `<tr>${[`${esc(p.from)} to ${esc(p.to)}`, a.hours, money(p.gross), money(p.deductions), money(a.net), esc(p.paidOn), p.stub ? "yes" : "no"].map(cell).join("")}</tr>`; }).join("")}</table>`;
  }

  return { PAY, TAG, read, set, addWorker, updateWorker, addTime, addPeriod, updatePeriod, remove, weekOf, analysis, warnings, recordHtml, money };
});
