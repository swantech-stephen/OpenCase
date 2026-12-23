// Pesticide application records (#1097). Farms that apply restricted-use pesticides usually have to keep a record of
// each application, and the same record answers a neighbor's drift complaint or a buyer's question. Keeps the applicator
// and certification, and each application (date and time, field, crop, product, EPA registration number, rate, total,
// area, weather, re-entry interval, pre-harvest interval); flags missing pieces, a re-entry period still running, the
// earliest harvest, and a certification about to lapse; prints a record sheet. The user enters what their own label and
// state require; nothing here says what to apply or how.
//
//   caseData.pesticideRecords = { applicator, certNumber, certExpires, applications: [{ id: PA1, on, time, fieldId, crop,
//     product, epaReg, rate, total, acres, wind, temp, weather, restricted, applicator, certNumber, reiHours, phiDays, notes }] }
//
// Pure logic with no DOM code, shared by the browser (window.PesticideRecords) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PesticideRecords = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const farmLogs = () => (isNode ? require("./farm-logs") : self.FarmLogs);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const whole = (v, max) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n <= max ? n : 0; };
  const num = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
  const seqOf = (ids, p) => `${p}${ids.reduce((m, id) => Math.max(m, Number(String(id).slice(p.length)) || 0), 0) + 1}`;
  const TAG = "pesticide";
  /** What a restricted-use record usually has to show; the user's state may ask for more */
  const REQUIRED = { on: "date", product: "product name", epaReg: "EPA registration number", total: "total amount applied", where: "field or location", acres: "area treated", applicator: "applicator's name", certNumber: "certification number" };

  const readApp = x => ({ id: str(x.id), on: date(x.on), time: HM.test(str(x.time)) ? str(x.time) : "", fieldId: str(x.fieldId), crop: str(x.crop), product: str(x.product), epaReg: str(x.epaReg),
    rate: str(x.rate), total: str(x.total), acres: num(x.acres), wind: str(x.wind), temp: str(x.temp), weather: str(x.weather), restricted: x.restricted === true,
    applicator: str(x.applicator), certNumber: str(x.certNumber), reiHours: whole(x.reiHours, 24 * 30), phiDays: whole(x.phiDays, 730), notes: str(x.notes) });
  function read(caseData) {
    const t = caseData && caseData.pesticideRecords && typeof caseData.pesticideRecords === "object" ? caseData.pesticideRecords : {};
    return { applicator: str(t.applicator), certNumber: str(t.certNumber), certExpires: date(t.certExpires), applications: (Array.isArray(t.applications) ? t.applications : []).filter(x => x && x.id).map(readApp) };
  }
  const save = (caseData, t) => { caseData.pesticideRecords = t; return t; };
  const FIELDS = ["on", "time", "fieldId", "crop", "product", "epaReg", "rate", "total", "acres", "wind", "temp", "weather", "restricted", "applicator", "certNumber", "reiHours", "phiDays", "notes"];
  const check = f => {
    const bd = ["on", "certExpires"].find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    if ("time" in f && str(f.time) && !HM.test(str(f.time))) return "time is HH:MM, 24-hour (for example 07:30).";
    if ("reiHours" in f && str(f.reiHours) && !whole(f.reiHours, 720)) return "reiHours is a whole number of hours from the label.";
    if ("phiDays" in f && str(f.phiDays) && !whole(f.phiDays, 730)) return "phiDays is a whole number of days from the label.";
    if ("epaReg" in f && str(f.epaReg) && !/^\d{1,7}-\d{1,6}(-\d{1,7})?$/.test(str(f.epaReg))) return "epaReg looks like 524-475 or 100-1070-5481 (from the label).";
    return "";
  };
  const apply = (x, f) => { const o = { ...x }; for (const k of FIELDS) if (k in f) o[k] = k === "restricted" ? f.restricted === true || f.restricted === "true" || f.restricted === "yes" : f[k]; return readApp(o); };

  function set(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData); for (const k of ["applicator", "certNumber", "certExpires"]) if (k in f) t[k] = k === "certExpires" ? date(f[k]) : str(f[k]);
    return { record: save(caseData, t) };
  }
  function addApplication(caseData, f = {}) {
    if (!str(f.product)) return { error: "Enter the product name from the label." };
    if (!date(f.on)) return { error: "Enter the date it was applied (YYYY-MM-DD)." };
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), application = apply({ id: seqOf(t.applications.map(x => x.id), "PA") }, f);
    t.applications.push(application); save(caseData, t); return { application };
  }
  function updateApplication(caseData, id, f = {}) {
    const t = read(caseData), i = t.applications.findIndex(x => x.id === id); if (i < 0) return { error: `No application ${id}.` };
    const bad = check(f); if (bad) return { error: bad };
    if ("product" in f && !str(f.product)) return { error: "The application needs the product name." };
    if ("on" in f && !date(f.on)) return { error: "The application needs its date." };
    t.applications[i] = apply(t.applications[i], f); save(caseData, t); return { application: t.applications[i] };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.applications.length; t.applications = t.applications.filter(x => x.id !== id);
    if (t.applications.length === n) return { error: `No application ${id}.` };
    save(caseData, t); return { removed: id };
  }

  const fieldOf = (caseData, id) => { const F = farmLogs(); return id && F && caseData.farm ? F.state(caseData).fields.find(f => f.id === id) || null : null; };
  /** The application with the applicator and certification filled in from the defaults */
  const full = (t, x) => ({ ...x, applicator: x.applicator || t.applicator, certNumber: x.certNumber || t.certNumber });
  function missing(caseData, id) {
    const t = read(caseData), x = t.applications.find(y => y.id === id); if (!x) return [];
    const a = full(t, x), have = { ...a, where: a.fieldId || a.crop, acres: a.acres || (fieldOf(caseData, a.fieldId) || {}).acres };
    return Object.entries(REQUIRED).filter(([k]) => (a.restricted || ["on", "product", "where"].includes(k)) && !have[k]).map(([, l]) => l);
  }
  /** When people can go back in (re-entry interval ends) and the earliest harvest (pre-harvest interval) */
  function intervals(x) {
    const out = {};
    if (x.reiHours) { const start = Date.parse(`${x.on}T${x.time || "00:00"}:00Z`); out.reentry = new Date(start + x.reiHours * 3600000).toISOString().slice(0, 16).replace("T", " "); }
    if (x.phiDays) out.harvest = addDays(x.on, x.phiDays);
    return out;
  }
  function analysis(caseData, { today = todayIso(), now = new Date().toISOString().slice(0, 16).replace("T", " ") } = {}) {
    const t = read(caseData), out = { missing: {}, reentryOpen: [], harvestWait: {}, certExpiring: false };
    for (const x of t.applications) {
      const m = missing(caseData, x.id); if (m.length) out.missing[x.id] = m;
      const i = intervals(x);
      if (i.reentry && i.reentry > now) out.reentryOpen.push(x.id);
      if (i.harvest && i.harvest > today) out.harvestWait[x.id] = i.harvest;
    }
    out.certExpiring = !!t.certExpires && t.certExpires <= addDays(today, 90);
    return out;
  }
  function warnings(caseData, opts = {}) {
    const t = read(caseData), A = analysis(caseData, opts), out = [], today = opts.today || todayIso(), label = x => `${x.on} ${x.product}`;
    if (t.applications.some(x => x.restricted) && !t.certNumber) out.push("Add the certified applicator's name and certification number; restricted-use records need them.");
    if (A.certExpiring) out.push(t.certExpires < today ? `The applicator certification expired ${t.certExpires}. Don't apply restricted-use products until it's renewed.` : `The applicator certification expires ${t.certExpires}. Sign up for recertification or the training credits now.`);
    for (const x of t.applications) {
      if (A.missing[x.id]) out.push(`${label(x)}: the record is missing ${A.missing[x.id].join(", ")}. Fill it in from the label and your notes while you remember; many states want it within days.`);
      if (A.reentryOpen.includes(x.id)) out.push(`${label(x)}: the re-entry interval runs until ${intervals(x).reentry}. Keep workers out of the treated area unless the label allows otherwise.`);
      if (A.harvestWait[x.id]) out.push(`${label(x)}: the pre-harvest interval you entered means no harvest before ${A.harvestWait[x.id]}.`);
      if (x.restricted && !x.wind) out.push(`${label(x)}: note the wind speed and direction; it's the first question in a drift complaint.`);
    }
    return out;
  }
  /** A record sheet for a date range and, if given, one field */
  function sheetHtml(caseData, { from = "", to = "", fieldId = "", name = "" } = {}) {
    const t = read(caseData), rows = t.applications.filter(x => (!from || x.on >= from) && (!to || x.on <= to) && (!fieldId || x.fieldId === fieldId)).sort((a, b) => (a.on + a.time).localeCompare(b.on + b.time));
    const cell = v => `<td style="border:1px solid #000;padding:3px 5px;vertical-align:top">${v}</td>`, th = v => `<th style="border:1px solid #000;padding:3px 5px;text-align:left">${v}</th>`;
    return `<p><strong>Pesticide application records</strong>${from || to ? ` · ${esc(from) || "start"} to ${esc(to) || "today"}` : ""}${fieldId && fieldOf(caseData, fieldId) ? ` · ${esc(fieldOf(caseData, fieldId).name)}` : ""}</p>`
      + `<p>Kept by ${esc(name) || "[name]"}. Applicator ${esc(t.applicator) || "[name]"}, certification ${esc(t.certNumber) || "[number]"}${t.certExpires ? ` (expires ${esc(t.certExpires)})` : ""}.</p>`
      + `<table style="border-collapse:collapse;font-size:9pt;width:100%"><tr>${["Date and time", "Where", "Crop", "Product and EPA reg.", "Rate and total", "Area", "Weather", "Applicator", "REI / PHI"].map(th).join("")}</tr>`
      + rows.map(x0 => { const x = full(t, x0), f = fieldOf(caseData, x.fieldId); return `<tr>${[`${esc(x.on)}${x.time ? ` ${esc(x.time)}` : ""}`, f ? `${esc(f.name)}${f.fsa ? ` (${esc(f.fsa)})` : ""}` : "", esc(x.crop), `${esc(x.product)}${x.restricted ? " (RUP)" : ""}<br>${esc(x.epaReg)}`, `${esc(x.rate)}${x.total ? `<br>${esc(x.total)}` : ""}`, x.acres || (f && f.acres) ? `${x.acres || f.acres} ac` : "", [x.wind && `wind ${esc(x.wind)}`, x.temp && esc(x.temp), esc(x.weather)].filter(Boolean).join(", "), `${esc(x.applicator)}${x.certNumber ? `<br>${esc(x.certNumber)}` : ""}`, `${x.reiHours ? `${x.reiHours} h` : ""}${x.phiDays ? ` / ${x.phiDays} d` : ""}`].map(cell).join("")}</tr>`; }).join("")
      + `</table>${rows.length ? "" : "<p>No applications in this range.</p>"}`;
  }
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    if (!t.certExpires || t.certExpires < today) return [];
    return [{ type: "deadline", kind: "pesticide", id: "pest-cert", title: "Pesticide applicator certification expires", due: t.certExpires, servedOn: "", method: "", count: 1, done: false, rule: "The expiration date on the certification", steps: ["Finish recertification training or the exam before this date."] }];
  }

  return { REQUIRED, TAG, read, set, addApplication, updateApplication, remove, missing, intervals, analysis, warnings, sheetHtml, deadlineEntries };
});
