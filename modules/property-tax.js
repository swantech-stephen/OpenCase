// Property tax appeal (#948). An assessment notice starts a short appeal window. Many appeals turn on errors in the
// county's record of the home and on comparable sales. This keeps the notice, the county's appeal period (entered by
// the user, since it differs by place), exemptions, record errors and comparable sales with value per square foot, and
// drafts the appeal letter with a comparables table and a one-page hearing summary.
//
//   caseData.propertyTax = { county, state, parcel, address, owner, taxYear, noticeOn, appealDays, appealBy (a deadline
//     printed on the notice; else noticeOn + appealDays), appealFiledOn, hearingOn,
//     noticeValue (cents), lastYear (cents), sqft, exemptions: { key: "claimed"|"missing" },
//     errors: [{ id, field, county, actual }],
//     comps: [{ id, address, saleOn, price (cents), sqft, beds, baths, notes }], notes,
//     notice: { exhibitUid, cite, readOn, readBy, values, quotes } (what was read from the notice, property-tax-notice.js) }
//
// Pure logic with no DOM code, shared by the browser (window.PropertyTax) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PropertyTax = factory();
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
  const count = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0; };
  const money = c => `$${Math.round(c / 100).toLocaleString("en-US")}`;
  const perSqft = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const STATES = /^[A-Z]{2}$/;

  const EXEMPTIONS = {
    homestead: "Homestead (your main home)",
    senior: "Senior or age-based",
    veteran: "Veteran or disabled veteran",
    disability: "Disability"
  };
  const EXEMPT_STATUS = { claimed: "Claimed (on the notice)", missing: "Qualify, but not on the notice" };
  const FIELDS = { sqft: "Living area (sq ft)", beds: "Bedrooms", baths: "Bathrooms", yearBuilt: "Year built", lot: "Lot size", condition: "Condition", garage: "Garage or outbuildings", pool: "Pool", basement: "Finished basement", other: "Other" };

  function read(caseData) {
    const t = caseData && caseData.propertyTax && typeof caseData.propertyTax === "object" ? caseData.propertyTax : {};
    const ex = t.exemptions && typeof t.exemptions === "object" ? t.exemptions : {};
    return {
      county: str(t.county), state: STATES.test(str(t.state).toUpperCase()) ? str(t.state).toUpperCase() : "", parcel: str(t.parcel), address: str(t.address),
      owner: str(t.owner), taxYear: /^\d{4}$/.test(str(t.taxYear)) ? str(t.taxYear) : "", appealBy: date(t.appealBy),
      notice: t.notice && typeof t.notice === "object" && !Array.isArray(t.notice) ? t.notice : null,
      noticeOn: date(t.noticeOn), appealDays: Number.isInteger(t.appealDays) && t.appealDays > 0 && t.appealDays <= 366 ? t.appealDays : 0,
      appealFiledOn: date(t.appealFiledOn), hearingOn: date(t.hearingOn),
      noticeValue: stored(t.noticeValue), lastYear: stored(t.lastYear), sqft: count(t.sqft),
      exemptions: Object.fromEntries(Object.keys(EXEMPTIONS).filter(k => EXEMPT_STATUS[ex[k]]).map(k => [k, ex[k]])),
      errors: (Array.isArray(t.errors) ? t.errors : []).filter(x => x && str(x.id) && FIELDS[x.field]).map(x => ({ id: str(x.id), field: x.field, county: str(x.county), actual: str(x.actual) })),
      comps: (Array.isArray(t.comps) ? t.comps : []).filter(x => x && str(x.id) && str(x.address)).map(x => ({ id: str(x.id), address: str(x.address), saleOn: date(x.saleOn), price: stored(x.price), sqft: count(x.sqft), beds: count(x.beds), baths: count(x.baths), notes: str(x.notes) })),
      notes: str(t.notes)
    };
  }
  const save = (caseData, t) => { caseData.propertyTax = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("state" in f && str(f.state) && !STATES.test(str(f.state).toUpperCase())) return { error: "state is a two-letter code, like GA." };
    for (const k of ["noticeOn", "appealBy", "appealFiledOn", "hearingOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("taxYear" in f && str(f.taxYear) && !/^\d{4}$/.test(str(f.taxYear))) return { error: "taxYear is a year, like 2026." };
    if ("appealDays" in f && str(f.appealDays) && !(Number.isInteger(Number(f.appealDays)) && Number(f.appealDays) > 0 && Number(f.appealDays) <= 366)) return { error: "appealDays is the number of days the notice gives to appeal, like 45." };
    for (const k of ["county", "parcel", "address", "owner", "taxYear", "notes", "noticeOn", "appealBy", "appealFiledOn", "hearingOn"]) if (k in f) t[k] = str(f[k]);
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("appealDays" in f) t.appealDays = str(f.appealDays) ? Number(f.appealDays) : 0;
    for (const k of ["noticeValue", "lastYear"]) if (k in f) t[k] = dollars(f[k]);
    if ("sqft" in f) t.sqft = count(f.sqft);
    if (f.exemptions && typeof f.exemptions === "object") {
      for (const [k, v] of Object.entries(f.exemptions)) {
        if (!EXEMPTIONS[k]) return { error: `exemption is one of ${Object.keys(EXEMPTIONS).join(", ")}.` };
        if (str(v) && !EXEMPT_STATUS[v]) return { error: "exemption status is claimed or missing (or empty to clear)." };
        if (str(v)) t.exemptions[k] = v; else delete t.exemptions[k];
      }
    }
    return { record: save(caseData, t) };
  }

  function addError(caseData, f = {}) {
    if (!FIELDS[f.field]) return { error: `field is one of ${Object.keys(FIELDS).join(", ")}.` };
    if (!str(f.county) && !str(f.actual)) return { error: "What does the county's record say, and what is actually true?" };
    const t = read(caseData), x = { id: nextId(t.errors, "E"), field: f.field, county: str(f.county), actual: str(f.actual) };
    t.errors.push(x); save(caseData, t);
    return { item: x };
  }
  function removeError(caseData, eid) {
    const t = read(caseData), n = t.errors.length;
    t.errors = t.errors.filter(x => x.id !== eid);
    if (t.errors.length === n) return { error: `No record error ${eid}.` };
    save(caseData, t); return { removed: eid };
  }
  function addComp(caseData, f = {}) {
    if (!str(f.address)) return { error: "Which property sold? (address)" };
    if (str(f.saleOn) && !ISO.test(str(f.saleOn))) return { error: "saleOn should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: nextId(t.comps, "C"), address: str(f.address), saleOn: str(f.saleOn), price: dollars(f.price), sqft: count(f.sqft), beds: count(f.beds), baths: count(f.baths), notes: str(f.notes) };
    t.comps.push(x); save(caseData, t);
    return { item: x };
  }
  function updateComp(caseData, cid, f = {}) {
    const t = read(caseData), x = t.comps.find(c => c.id === cid);
    if (!x) return { error: `No comparable ${cid}.` };
    if ("address" in f && !str(f.address)) return { error: "A comparable needs an address." };
    if ("saleOn" in f && str(f.saleOn) && !ISO.test(str(f.saleOn))) return { error: "saleOn should be YYYY-MM-DD." };
    for (const k of ["address", "notes", "saleOn"]) if (k in f) x[k] = str(f[k]);
    if ("price" in f) x.price = dollars(f.price);
    for (const k of ["sqft", "beds", "baths"]) if (k in f) x[k] = count(f[k]);
    save(caseData, t); return { item: x };
  }
  function removeComp(caseData, cid) {
    const t = read(caseData), n = t.comps.length;
    t.comps = t.comps.filter(x => x.id !== cid);
    if (t.comps.length === n) return { error: `No comparable ${cid}.` };
    save(caseData, t); return { removed: cid };
  }

  const median = a => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)) : 0; };
  /** The living area to use: the corrected one when the county's square footage is listed as an error */
  function subjectSqft(t) {
    const e = t.errors.find(x => x.field === "sqft" && count(x.actual));
    return e ? count(e.actual) : t.sqft;
  }
  /** Value per square foot for each sale, the median, the value it points to, and how that compares with the notice */
  function analysis(caseData) {
    const t = read(caseData), sq = subjectSqft(t);
    const rows = t.comps.map(c => ({ ...c, perSqft: c.price && c.sqft ? Math.round(c.price / c.sqft) : 0 }));
    const used = rows.filter(r => r.perSqft);
    const med = median(used.map(r => r.perSqft));
    const indicated = med && sq ? Math.round(med * sq) : 0;
    const subjectPerSqft = t.noticeValue && sq ? Math.round(t.noticeValue / sq) : 0;
    const change = t.lastYear && t.noticeValue ? Math.round(((t.noticeValue - t.lastYear) / t.lastYear) * 1000) / 10 : null;
    return { sqft: sq, rows, used: used.length, medianPerSqft: med, indicated, subjectPerSqft, over: indicated && t.noticeValue > indicated ? t.noticeValue - indicated : 0, change };
  }
  function appealDue(t) { return t.appealBy || (t.noticeOn && t.appealDays ? addDays(t.noticeOn, t.appealDays) : ""); }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [], due = appealDue(t);
    if (!t.noticeOn && !t.appealBy) out.push("Add the date on the assessment notice; the appeal period runs from it.");
    else if (!due) out.push("Enter the appeal period printed on the notice (often 30 to 45 days); it differs by state and county.");
    else if (!t.appealFiledOn) out.push(today > due ? `The appeal period on the notice ended ${due}. Ask the assessor's office whether a late appeal or an informal review is still possible.` : `File the appeal by ${due} (${daysBetween(today, due)} days left). Keep proof of when you filed.`);
    out.push("Use the market (appraised) value on the notice, not the taxable or assessed value, if the notice shows both; many places tax a percentage of market value.");
    if (A.change != null && A.change >= 10) out.push(`The value went up ${A.change}% from last year; ask the assessor for the property record card and the sales they used.`);
    Object.entries(t.exemptions).filter(([, v]) => v === "missing").forEach(([k]) => out.push(`Exemption not on the notice: ${EXEMPTIONS[k]}. Exemptions are usually applied for separately from an appeal, often by a fixed yearly date; ask the assessor's office.`));
    if (t.errors.length) out.push(`${t.errors.length} error${t.errors.length === 1 ? "" : "s"} in the county's record: send proof (a survey, appraisal, photos, building permit or listing) with the appeal.`);
    if (t.comps.length && t.comps.length < 3) out.push("Most boards expect at least three comparable sales; five is better.");
    const ref = t.noticeOn || today;
    const old = t.comps.filter(c => c.saleOn && (daysBetween(c.saleOn, ref) > 365 || c.saleOn > ref));
    if (old.length) out.push(`Sales more than a year before the notice, or after it, carry less weight: ${old.map(c => c.address).join(", ")}. Use the valuation date on the notice if it shows one.`);
    const far = A.sqft ? A.rows.filter(r => r.sqft && Math.abs(r.sqft - A.sqft) / A.sqft > 0.25) : [];
    if (far.length) out.push(`These differ in size from your home by more than 25%: ${far.map(r => r.address).join(", ")}. Closer matches make a stronger comparison.`);
    if (A.over) out.push(`The comparable sales point to about ${money(A.indicated)} (${perSqft(A.medianPerSqft)} per sq ft × ${A.sqft.toLocaleString("en-US")} sq ft), ${money(A.over)} below the notice.`);
    if (t.hearingOn && today <= t.hearingOn) out.push(`Hearing ${t.hearingOn}: bring copies for each board member and the assessor, and the hearing summary.`);
    out.push("Many places require you to pay the tax bill on time while the appeal is pending; ask the tax office.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const cell = s => `<td style="border:1px solid #000;padding:3px 6px;">${s}</td>`;
  const head = s => `<th style="border:1px solid #000;padding:3px 6px;text-align:left;">${s}</th>`;
  function compsTable(caseData) {
    const t = read(caseData), A = analysis(caseData);
    if (!A.rows.length) return "";
    const subject = `<tr>${cell(`<strong>${esc(t.address) || "Subject property"}</strong>`)}${cell("Notice")}${cell(t.noticeValue ? money(t.noticeValue) : "")}${cell(A.sqft ? A.sqft.toLocaleString("en-US") : "")}${cell("")}${cell("")}${cell(A.subjectPerSqft ? perSqft(A.subjectPerSqft) : "")}</tr>`;
    return `<table style="border-collapse:collapse;width:100%;font-size:11pt;"><thead><tr>${["Property", "Sale date", "Price", "Sq ft", "Beds", "Baths", "Per sq ft"].map(head).join("")}</tr></thead><tbody>${subject}${A.rows.map(r => `<tr>${cell(esc(r.address))}${cell(esc(r.saleOn))}${cell(r.price ? money(r.price) : "")}${cell(r.sqft ? r.sqft.toLocaleString("en-US") : "")}${cell(r.beds || "")}${cell(r.baths || "")}${cell(r.perSqft ? perSqft(r.perSqft) : "")}</tr>`).join("")}</tbody></table>`
      + (A.medianPerSqft ? p(`Median of the sales: ${perSqft(A.medianPerSqft)} per square foot.${A.indicated ? ` At ${A.sqft.toLocaleString("en-US")} square feet, that indicates a value of about ${money(A.indicated)}.` : ""}`) : "");
  }
  function errorsList(t) {
    return t.errors.length ? `<ul>${t.errors.map(e => `<li>${esc(FIELDS[e.field])}: the record says ${esc(e.county) || "[blank]"}; it is actually ${esc(e.actual) || "[blank]"}.</li>`).join("")}</ul>` : "";
  }
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${t.county ? `${esc(t.county)} County ` : ""}Board of Assessors / Board of Equalization`)
      + p(`Re: Appeal of ${(t.noticeOn || today).slice(0, 4)} assessment${t.parcel ? `, parcel ${esc(t.parcel)}` : ""}${t.address ? `, ${esc(t.address)}` : ""}`)
      + p(`I appeal the value on the assessment notice dated ${longDate(t.noticeOn) || "[date]"}${t.noticeValue ? ` of ${money(t.noticeValue)}` : ""}${t.lastYear ? ` (last year: ${money(t.lastYear)})` : ""}. The value is higher than the property's fair market value${t.errors.length ? " and the record has errors" : ""}.`)
      + (t.errors.length ? p("Errors in the property record:") + errorsList(t) : "")
      + (A.rows.length ? p("Comparable sales:") + compsTable(caseData) : "")
      + p(`I ask that the value be reduced to ${A.indicated && A.over ? money(A.indicated) : "[the value you think is right]"}. Copies of my evidence are attached. Please send me the property record card and the sales the assessor relied on.`)
      + sign(name);
  }
  function hearingSheetHtml(caseData) {
    const t = read(caseData), A = analysis(caseData);
    const facts = [
      t.parcel ? `Parcel: ${esc(t.parcel)}` : "", t.address ? `Address: ${esc(t.address)}` : "",
      t.noticeValue ? `Value on notice: ${money(t.noticeValue)}${A.change != null ? ` (${A.change > 0 ? "+" : ""}${A.change}% from ${money(t.lastYear)})` : ""}` : "",
      A.sqft ? `Living area: ${A.sqft.toLocaleString("en-US")} sq ft${A.subjectPerSqft ? `, ${perSqft(A.subjectPerSqft)} per sq ft on the notice` : ""}` : "",
      A.indicated ? `Comparable sales indicate: ${money(A.indicated)} (${A.used} sales, median ${perSqft(A.medianPerSqft)} per sq ft)` : "",
      A.indicated && A.over ? `Requested value: ${money(A.indicated)}` : ""
    ].filter(Boolean);
    return `<h3>Hearing summary${t.hearingOn ? `: ${esc(longDate(t.hearingOn))}` : ""}</h3><ul>${facts.map(f => `<li>${f}</li>`).join("")}</ul>`
      + (t.errors.length ? `<h4>Record errors</h4>${errorsList(t)}` : "") + (A.rows.length ? `<h4>Comparable sales</h4>${compsTable(caseData)}` : "")
      + `<h4>Points to make</h4><ul><li>The burden and standard differ by place; ask the clerk what the board needs to see.</li><li>Keep to the evidence: the record errors and the sales.</li><li>Ask for the assessor's comparables and why theirs are better matches.</li></ul>`;
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), out = [], due = appealDue(t);
    if (due && !t.appealFiledOn) out.push({ id: "ptx-appeal", type: "deadline", kind: "property-tax", title: `File the property tax appeal${t.parcel ? ` (parcel ${t.parcel})` : ""}`, due,
      rule: t.appealBy ? `Appeal deadline printed on the notice${t.noticeOn ? ` dated ${t.noticeOn}` : ""}` : `${t.appealDays} days from the notice dated ${t.noticeOn}, as printed on the notice`,
      steps: ["Draft the appeal from Property tax appeal and file it with the assessor or board."], servedOn: t.noticeOn, method: "", count: t.appealBy ? (t.noticeOn ? daysBetween(t.noticeOn, t.appealBy) : 0) : t.appealDays, done: false });
    if (t.hearingOn) out.push({ id: "ptx-hearing", type: "hearing", kind: "property-tax", title: "Property tax appeal hearing", due: t.hearingOn, rule: "Date set by the board", steps: ["Print the hearing summary and copies of your evidence."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { EXEMPTIONS, EXEMPT_STATUS, FIELDS, read, set, addError, removeError, addComp, updateComp, removeComp, analysis, appealDue, warnings, appealHtml, hearingSheetHtml, deadlineEntries, money, perSqft };
});
