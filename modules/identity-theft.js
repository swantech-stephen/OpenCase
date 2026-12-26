// Identity theft (#812): each fraudulent account or charge, the recovery steps with dates (FTC report, police report,
// fraud alerts and freezes), blocks at the credit bureaus, disputes to the companies and requests for the records the
// thief used, with deadlines. Statute cites are starting points to check. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IdentityTheft = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const BUREAUS = {
    equifax: { name: "Equifax", address: "Equifax Information Services LLC, P.O. Box 740256, Atlanta, GA 30374" },
    experian: { name: "Experian", address: "Experian, P.O. Box 9554, Allen, TX 75013" },
    transunion: { name: "TransUnion", address: "TransUnion Fraud Victim Assistance Department, P.O. Box 2000, Chester, PA 19016" }
  };
  const KINDS = { "new-account": "New account opened in my name", "existing-account": "Charges on my real account", loan: "Loan", utility: "Phone or utility", benefits: "Benefits or tax", other: "Other" };
  const STATUS = { found: "Found", disputed: "Disputed", closed: "Closed by the company", removed: "Removed from my reports" };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
  const arr = v => (Array.isArray(v) ? v : []);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);
  function addBusinessDays(d, n) {
    let t = ms(d), left = n;
    while (left > 0) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; }
    return iso(t);
  }
  function cents(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return Math.round(v * 100);
    const n = Number(String(v).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
  }
  const money = c => (c == null ? "" : `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

  const TEXT = ["name", "address", "ftcReportNumber", "policeReportNumber", "policeAgency"];
  const DATES = ["discoveredOn", "ftcReportOn", "policeReportOn"];
  const BUREAU_DATES = ["alertOn", "freezeOn", "reportRequestedOn", "blockSentOn"];
  function read(caseData) {
    const t = caseData && caseData.identityTheft && typeof caseData.identityTheft === "object" ? caseData.identityTheft : {};
    const out = { accounts: arr(t.accounts), bureaus: {} };
    TEXT.concat(DATES).forEach(k => { out[k] = t[k] || ""; });
    Object.keys(BUREAUS).forEach(b => { const x = (t.bureaus && t.bureaus[b]) || {}; out.bureaus[b] = {}; BUREAU_DATES.forEach(k => { out.bureaus[b][k] = x[k] || ""; }); });
    return out;
  }
  function store(caseData) {
    if (!caseData.identityTheft || typeof caseData.identityTheft !== "object") caseData.identityTheft = {};
    return caseData.identityTheft;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function set(caseData, fields = {}) {
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    TEXT.concat(DATES).forEach(k => { if (fields[k] !== undefined) t[k] = str(fields[k]); });
    return { theft: read(caseData) };
  }
  function setBureau(caseData, bureau, fields = {}) {
    if (!BUREAUS[bureau]) return { error: `Bureau is one of: ${Object.keys(BUREAUS).join(", ")}.` };
    for (const k of BUREAU_DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    t.bureaus = t.bureaus && typeof t.bureaus === "object" ? t.bureaus : {};
    t.bureaus[bureau] = t.bureaus[bureau] || {};
    BUREAU_DATES.forEach(k => { if (fields[k] !== undefined) t.bureaus[bureau][k] = str(fields[k]); });
    return { bureau: read(caseData).bureaus[bureau] };
  }
  const ACCOUNT_TEXT = ["company", "companyAddress", "account", "note"];
  const ACCOUNT_DATES = ["foundOn", "disputedOn", "recordsRequestedOn", "answeredOn"];
  function checkAccount(f) {
    if (f.kind && !KINDS[f.kind]) return `Kind is one of: ${Object.keys(KINDS).join(", ")}.`;
    if (f.status && !STATUS[f.status]) return `Status is one of: ${Object.keys(STATUS).join(", ")}.`;
    for (const k of ACCOUNT_DATES) if (f[k] && !isDate(f[k])) return `${k} should be YYYY-MM-DD.`;
    if (f.amount !== undefined && Number.isNaN(cents(f.amount))) return "The amount should be a number.";
    return "";
  }
  function addAccount(caseData, fields = {}) {
    if (!str(fields.company)) return { error: "Which company?" };
    const bad = checkAccount(fields);
    if (bad) return { error: bad };
    const t = store(caseData); t.accounts = arr(t.accounts);
    const a = { id: nextId(t.accounts, "F"), kind: fields.kind || "new-account", status: fields.status || "found", amount: cents(fields.amount) };
    ACCOUNT_TEXT.concat(ACCOUNT_DATES).forEach(k => { a[k] = str(fields[k]); });
    if (a.disputedOn && a.status === "found") a.status = "disputed";
    t.accounts.push(a);
    return { account: a };
  }
  function updateAccount(caseData, id, fields = {}) {
    const a = arr(store(caseData).accounts).find(x => x.id === id);
    if (!a) return { error: `No account ${id}.` };
    const bad = checkAccount(fields);
    if (bad) return { error: bad };
    ACCOUNT_TEXT.concat(ACCOUNT_DATES, ["kind", "status"]).forEach(k => { if (fields[k] !== undefined) a[k] = str(fields[k]); });
    if (fields.amount !== undefined) a.amount = cents(fields.amount);
    if (fields.disputedOn && a.status === "found") a.status = "disputed";
    return { account: a };
  }
  function remove(caseData, id) {
    const t = store(caseData), before = arr(t.accounts).length;
    t.accounts = arr(t.accounts).filter(x => x.id !== id);
    return t.accounts.length !== before;
  }

  /** The recovery checklist, in order, with the date each step was done */
  function steps(caseData) {
    const t = read(caseData), b = t.bureaus, any = k => Object.values(b).map(x => x[k]).filter(Boolean).sort()[0] || "";
    const all = k => Object.values(b).every(x => x[k]);
    return [
      { key: "alert", label: "Fraud alert at one bureau (it tells the other two)", done: !!any("alertOn"), on: any("alertOn") },
      { key: "reports", label: "Free credit reports from all three bureaus", done: all("reportRequestedOn"), on: any("reportRequestedOn") },
      { key: "ftc", label: "FTC identity theft report (IdentityTheft.gov)", done: !!t.ftcReportOn, on: t.ftcReportOn },
      { key: "police", label: "Police report (some companies ask for one)", done: !!t.policeReportOn, on: t.policeReportOn },
      { key: "freeze", label: "Credit freeze at each bureau", done: all("freezeOn"), on: any("freezeOn") },
      { key: "block", label: "Block request to each bureau that shows a fraudulent account", done: t.accounts.length > 0 && all("blockSentOn"), on: any("blockSentOn") },
      { key: "dispute", label: "Dispute to each company", done: t.accounts.length > 0 && t.accounts.every(a => a.disputedOn || a.status !== "found"), on: t.accounts.map(a => a.disputedOn).filter(Boolean).sort()[0] || "" }
    ];
  }

  function totals(caseData) {
    const t = read(caseData);
    const open = t.accounts.filter(a => a.status !== "removed");
    return { accounts: t.accounts.length, open: open.length, amount: t.accounts.reduce((s, a) => s + (a.amount || 0), 0), openAmount: open.reduce((s, a) => s + (a.amount || 0), 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.ftcReportOn) out.push("File the FTC identity theft report first; with your ID it is the identity theft report bureaus and companies accept for blocks and disputes.");
    if (!Object.values(t.bureaus).some(x => x.alertOn)) out.push("Place a fraud alert with one bureau; it must tell the other two.");
    if (Object.values(t.bureaus).some(x => !x.freezeOn)) out.push("A freeze at each bureau stops new credit in your name; it's free and you can lift it when you apply.");
    t.accounts.filter(a => a.status === "found").forEach(a => out.push(`${a.company}: not disputed yet.`));
    t.accounts.filter(a => a.disputedOn && !a.answeredOn && addDays(a.disputedOn, 30) < today).forEach(a => out.push(`${a.company}: no answer 30 days after the dispute of ${a.disputedOn}.`));
    Object.entries(t.bureaus).filter(([, x]) => x.blockSentOn && addBusinessDays(x.blockSentOn, 4) < today).forEach(([k]) => { if (t.accounts.some(a => a.status !== "removed")) out.push(`${BUREAUS[k].name}: the block should be in place within 4 business days of receiving the request; pull the report again to check.`); });
    if (t.accounts.some(a => a.kind === "benefits")) out.push("For tax identity theft, the IRS uses Form 14039; for benefits, contact the agency that pays them.");
    out.push("Keep copies of every letter and send by certified mail with return receipt.");
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const me = t => `${esc(t.name || "[Your name]")}<br>${esc(t.address || "[Your address]")}`;
  const reports = t => [t.ftcReportOn ? `FTC identity theft report${t.ftcReportNumber ? ` no. ${esc(t.ftcReportNumber)}` : ""} dated ${esc(fmt(t.ftcReportOn))}` : "", t.policeReportOn ? `police report${t.policeReportNumber ? ` no. ${esc(t.policeReportNumber)}` : ""}${t.policeAgency ? ` with ${esc(t.policeAgency)}` : ""} dated ${esc(fmt(t.policeReportOn))}` : ""].filter(Boolean);
  const acctLine = a => `${esc(a.company)}${a.account ? `, account ending ${esc(String(a.account).slice(-4))}` : ""}${a.amount != null ? `, ${esc(money(a.amount))}` : ""}`;

  function blockHtml(caseData, bureau, { today = todayIso() } = {}) {
    const t = read(caseData), b = BUREAUS[bureau] || { name: "[Credit bureau]", address: "[Address]" };
    const list = t.accounts.filter(a => a.status !== "removed");
    const r = reports(t);
    return `<p>${esc(fmt(today))}</p><p>${me(t)}</p><p>${esc(b.address)}</p>
<p><strong>Re: Request to block information resulting from identity theft (15 U.S.C. § 1681c-2)</strong></p>
<p>I am a victim of identity theft. I did not open, use or authorize the following accounts or charges, which appear on my credit report:</p>
<ol>${list.map(a => `<li>${acctLine(a)}</li>`).join("") || "<li>[company and account]</li>"}</ol>
<p>Please block this information from my file within four business days and notify each company that furnished it. Enclosed are proof of my identity, a copy of my ${r.length ? r.join(" and ") : "identity theft report"}, and a copy of my report with these items marked.</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}</p>
<p><em>Check the bureau's current mailing address before sending.</em></p>`;
  }

  function companyDisputeHtml(caseData, id, { today = todayIso() } = {}) {
    const t = read(caseData), a = t.accounts.find(x => x.id === id);
    if (!a) return "";
    const r = reports(t);
    return `<p>${esc(fmt(today))}</p><p>${me(t)}</p><p>${esc(a.company)}<br>${esc(a.companyAddress || "[Fraud department address]")}</p>
<p><strong>Re: Fraudulent ${a.kind === "existing-account" ? "charges on" : "account"} ${a.account ? `ending ${esc(String(a.account).slice(-4))}` : ""}</strong></p>
<p>I am a victim of identity theft. I did not open or authorize ${a.kind === "existing-account" ? "these charges" : "this account"}${a.amount != null ? ` (${esc(money(a.amount))})` : ""}. Please close it, remove any balance I am said to owe, stop reporting it to the credit bureaus, and confirm in writing that I am not responsible for it.</p>
${r.length ? `<p>Enclosed is a copy of my ${r.join(" and ")}, and proof of my identity.</p>` : "<p>Enclosed is my identity theft report and proof of my identity.</p>"}
<p>Under 15 U.S.C. § 1681s-2(a)(6), a company may not furnish information to a credit bureau that it knows results from identity theft once it receives an identity theft report. Please also stop any collection and, if the debt was sold or placed for collection, tell the buyer or collector that it results from identity theft (§ 1681m(g)).</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}</p>`;
  }

  function recordsRequestHtml(caseData, id, { today = todayIso() } = {}) {
    const t = read(caseData), a = t.accounts.find(x => x.id === id);
    if (!a) return "";
    return `<p>${esc(fmt(today))}</p><p>${me(t)}</p><p>${esc(a.company)}<br>${esc(a.companyAddress || "[Address]")}</p>
<p><strong>Re: Request for application and transaction records (15 U.S.C. § 1681g(e))</strong></p>
<p>I am a victim of identity theft. ${a.kind === "existing-account" ? "Unauthorized charges were made on my account" : "An account was opened in my name without my permission"}${a.account ? ` (ending ${esc(String(a.account).slice(-4))})` : ""}. Please send me, free of charge and within 30 days, copies of the application and business transaction records for it, including the application, any identification or contact information given, and records of where goods were delivered.</p>
<p>Enclosed are proof of my identity and a copy of my ${reports(t).join(" and ") || "identity theft report"}. You may also send these records to ${t.policeAgency ? esc(t.policeAgency) : "the investigating police agency"} at my request.</p>
<p>Sincerely,<br><br>${esc(t.name || "[Your name]")}</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    const add = (id, title, due, rule, servedOn) => { if (due >= today) out.push({ id, type: "watch", kind: "identity-theft", title, due, rule, steps: ["Pull the report or follow up in writing if nothing has changed."], servedOn, method: "", count: 1, done: false }); };
    Object.entries(t.bureaus).forEach(([k, x]) => { if (x.blockSentOn) add(`idt-block-${k}`, `${BUREAUS[k].name}: block in place`, addBusinessDays(x.blockSentOn, 4), "15 U.S.C. § 1681c-2(a): 4 business days after receiving the request (allow for mail)", x.blockSentOn); });
    t.accounts.forEach(a => {
      if (a.disputedOn && !a.answeredOn) add(`idt-dispute-${a.id}`, `${a.company}: answer to the identity theft dispute`, addDays(a.disputedOn, 30), "About 30 days to investigate a dispute", a.disputedOn);
      if (a.recordsRequestedOn) add(`idt-records-${a.id}`, `${a.company}: application records due`, addDays(a.recordsRequestedOn, 30), "15 U.S.C. § 1681g(e): within 30 days of the request", a.recordsRequestedOn);
    });
    return out;
  }

  return { BUREAUS, KINDS, STATUS, money, addBusinessDays, read, set, setBureau, addAccount, updateAccount, remove, steps, totals, warnings, blockHtml, companyDisputeHtml, recordsRequestHtml, deadlineEntries };
});
