// Tax preparer errors or fraud (#1033): paid preparers sometimes file wrong or inflated returns, take fees out of the
// refund, send the refund to an account that isn't the taxpayer's, don't sign the return ("ghost" preparers), or
// disappear when the IRS writes. Keeps the preparer (name, business, PTIN, whether they signed), each return R1.. (year,
// fee, refund promised and received, where the refund went, a refund-transfer product, what was filed that the person
// didn't say), each IRS or state notice N1.. with its respond-by date, and documents (exhibits). Flags a diverted
// refund, fees taken without agreement, an unsigned return, a short refund, false items and a notice deadline. Drafts
// a demand to the preparer, a cover note for IRS Forms 14157 and 14157-A, and a state consumer complaint.
//
//   caseData.taxPreparer = { name, business, ptin, signed, returns: [{ id, year, fee, promised, received, account, transfer,
//     agreed, falseItems }], notices: [{ id, from, form, date, respondBy, done }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.TaxPreparer) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TaxPreparer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const yes = v => v === true || v === "true" || v === "yes";
  const year = v => (/^\d{4}$/.test(str(v)) ? str(v) : "");

  const ACCOUNTS = { own: "My account", other: "Not my account", card: "Prepaid card from the preparer", unknown: "Don't know" };
  const FROM = { irs: "IRS", state: "State tax agency" };
  const TAG = "tax-preparer";
  const NEAR = 10;

  function read(caseData) {
    const t = caseData && caseData.taxPreparer && typeof caseData.taxPreparer === "object" ? caseData.taxPreparer : {};
    return { name: str(t.name), business: str(t.business), ptin: str(t.ptin), signed: t.signed === true,
      returns: (Array.isArray(t.returns) ? t.returns : []).filter(x => x && x.id).map(x => ({ id: str(x.id), year: year(x.year), fee: stored(x.fee), promised: stored(x.promised), received: stored(x.received),
        account: ACCOUNTS[x.account] ? x.account : "unknown", transfer: x.transfer === true, agreed: x.agreed === true, falseItems: str(x.falseItems) })),
      notices: (Array.isArray(t.notices) ? t.notices : []).filter(x => x && x.id).map(x => ({ id: str(x.id), from: FROM[x.from] ? x.from : "irs", form: str(x.form), date: date(x.date), respondBy: date(x.respondBy), done: x.done === true })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.taxPreparer = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["name", "business", "ptin"]) if (k in f) t[k] = str(f[k]);
    if ("signed" in f) t.signed = yes(f.signed);
    return { record: save(caseData, t) };
  }
  function checkReturn(f) {
    if ("year" in f && str(f.year) && !year(f.year)) return "year should be four digits.";
    if ("account" in f && str(f.account) && !ACCOUNTS[f.account]) return `account is one of ${Object.keys(ACCOUNTS).join(", ")}.`;
    return "";
  }
  function applyReturn(x, f) {
    if ("year" in f) x.year = year(f.year);
    for (const k of ["fee", "promised", "received"]) if (k in f) x[k] = dollars(f[k]);
    if ("account" in f) x.account = str(f.account) || "unknown";
    for (const k of ["transfer", "agreed"]) if (k in f) x[k] = yes(f[k]);
    if ("falseItems" in f) x.falseItems = str(f.falseItems);
    return x;
  }
  function addReturn(caseData, f = {}) {
    if (!year(f.year)) return { error: "Enter the tax year (four digits)." };
    const bad = checkReturn(f); if (bad) return { error: bad };
    const t = read(caseData), x = applyReturn({ id: nextId(t.returns, "R"), year: "", fee: 0, promised: 0, received: 0, account: "unknown", transfer: false, agreed: false, falseItems: "" }, f);
    t.returns.push(x); save(caseData, t); return { item: x };
  }
  function updateReturn(caseData, id, f = {}) {
    const t = read(caseData), x = t.returns.find(y => y.id === id);
    if (!x) return { error: `No return ${id}.` };
    const bad = checkReturn(f); if (bad) return { error: bad };
    applyReturn(x, f); save(caseData, t); return { item: x };
  }
  function addNotice(caseData, f = {}) {
    for (const k of ["date", "respondBy"]) if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (!str(f.form) && !str(f.date)) return { error: "Enter the notice number (like CP2000) or its date." };
    if (str(f.from) && !FROM[f.from]) return { error: "from is irs or state." };
    const t = read(caseData), x = { id: nextId(t.notices, "N"), from: str(f.from) || "irs", form: str(f.form), date: str(f.date), respondBy: str(f.respondBy), done: yes(f.done) };
    t.notices.push(x); save(caseData, t); return { item: x };
  }
  function updateNotice(caseData, id, f = {}) {
    const t = read(caseData), x = t.notices.find(y => y.id === id);
    if (!x) return { error: `No notice ${id}.` };
    for (const k of ["date", "respondBy"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["form", "date", "respondBy"]) if (k in f) x[k] = str(f[k]);
    if ("done" in f) x.done = yes(f.done);
    save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.returns.length + t.notices.length;
    t.returns = t.returns.filter(y => y.id !== id); t.notices = t.notices.filter(y => y.id !== id);
    if (t.returns.length + t.notices.length === n) return { error: `No return or notice ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.returns.map(x => ({ id: x.id, diverted: x.account === "other", feesTaken: x.transfer && !x.agreed && x.fee > 0, short: x.promised > 0 && x.received < x.promised ? x.promised - x.received : 0, falseItems: !!x.falseItems }));
    const notices = t.notices.map(x => { const left = x.respondBy ? days(today, x.respondBy) : null; return { id: x.id, left, near: !x.done && left != null && left >= 0 && left <= NEAR, missed: !x.done && left != null && left < 0 }; });
    return { rows, notices, ghost: t.returns.length > 0 && (!t.signed || !t.ptin), fees: t.returns.reduce((s, x) => s + x.fee, 0), short: rows.reduce((s, r) => s + r.short, 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [], ids = f => A.rows.filter(f).map(r => r.id).join(", ");
    if (!t.name || !t.returns.length) out.push("Enter the preparer and each return they filed: the year, the fee, the refund you were told and the refund you got, and where it went.");
    if (A.rows.some(r => r.diverted)) out.push(`${ids(r => r.diverted)}: the refund went to an account that isn't yours. Ask the IRS for an account transcript (it shows where the refund was sent) and report it on Form 14157-A.`);
    if (A.rows.some(r => r.feesTaken)) out.push(`${ids(r => r.feesTaken)}: fees taken out of the refund through a refund-transfer product you didn't agree to. Ask the preparer for the signed agreement.`);
    if (A.short) out.push(`You got ${money(A.short)} less than the refund you were told. Compare the return filed with what you gave the preparer.`);
    if (A.rows.some(r => r.falseItems)) out.push(`${ids(r => r.falseItems)}: things on the return you didn't tell the preparer. You're responsible for what the return says, so ask for a copy of what was filed and consider an amended return (Form 1040-X) and Form 14157-A.`);
    if (A.ghost) out.push("Paid preparers must sign the return and include their PTIN. One who didn't can be reported to the IRS on Form 14157.");
    for (const n of A.notices) { const x = t.notices.find(y => y.id === n.id); if (n.near) out.push(`${n.id} (${x.form || FROM[x.from]}): respond by ${longDate(x.respondBy)}.`); else if (n.missed) out.push(`${n.id} (${x.form || FROM[x.from]}): the respond-by date ${longDate(x.respondBy)} has passed. Call the number on the notice and respond as soon as you can.`); }
    out.push("The IRS Taxpayer Advocate Service and Low Income Taxpayer Clinics help for free.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone]")}`);
  const who = t => `${esc(t.name) || "[preparer]"}${t.business ? `, ${esc(t.business)}` : ""}${t.ptin ? ` (PTIN ${esc(t.ptin)})` : ""}`;
  const line = x => `Tax year ${esc(x.year)}: fee ${money(x.fee)}${x.promised ? `, refund told ${money(x.promised)}` : ""}${x.received || x.promised ? `, received ${money(x.received)}` : ""}${x.account !== "unknown" ? `, refund sent to: ${esc(ACCOUNTS[x.account].toLowerCase())}` : ""}${x.falseItems ? `; on the return but not from me: ${esc(x.falseItems)}` : ""}`;

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${who(t)}`) + p("Re: Tax returns you prepared for me")
      + p("You prepared these returns:") + ul(t.returns.length ? t.returns.map(line) : ["[tax year, fee, refund]"])
      + p("Within 14 days, please send me a complete copy of each return as filed, every form I signed, any refund-transfer or bank product agreement, and a record of where each refund was deposited.")
      + (A.fees ? p(`I ask you to refund the ${money(A.fees)} in fees${A.rows.some(r => r.feesTaken) ? ", including fees taken from my refund without my agreement" : ""}.`) : "")
      + p("If I don't hear from you, I will report this to the IRS and the state.") + sign(name);
  }
  function irsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), issues = [];
    if (A.ghost) issues.push("The preparer did not sign the return or include a PTIN.");
    if (A.rows.some(r => r.diverted)) issues.push(`The refund for ${A.rows.filter(r => r.diverted).map(r => t.returns.find(x => x.id === r.id).year).join(", ")} was deposited to an account that is not mine.`);
    if (A.rows.some(r => r.falseItems)) issues.push("The return included items I did not provide.");
    if (A.rows.some(r => r.feesTaken)) issues.push("Fees were taken from my refund without my agreement.");
    return p(longDate(today)) + p("To: Internal Revenue Service, Return Preparer Office (Form 14157) and, for a refund or return I didn't agree to, Form 14157-A")
      + p(`Re: Complaint about ${who(t)}`) + p("The returns:") + ul(t.returns.length ? t.returns.map(line) : ["[tax year]"])
      + p("What went wrong:") + ul(issues.length ? issues : ["[what went wrong]"])
      + p("The forms are attached with copies of what I have.") + sign(name);
  }
  function stateHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p("To: State Attorney General, consumer protection (and the state tax agency, if the state licenses preparers)")
      + p(`Re: Complaint about ${who(t)}`) + ul(t.returns.length ? t.returns.map(line) : ["[tax year, fee, refund]"])
      + p("I ask your office to look into this preparer and help me get my fees and refund back.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    return t.notices.filter(x => x.respondBy && !x.done).map(x => ({ id: `tpr-${x.id}-respond`, type: "deadline", kind: "tax-preparer", title: `Respond to ${FROM[x.from]} notice ${x.form || x.id}`, due: x.respondBy,
      rule: "Respond-by date on the notice", steps: ["Respond in writing with copies, or call the number on the notice.", "Keep proof of when you sent it."], servedOn: x.date, method: "", count: 1, done: false }));
  }

  return { ACCOUNTS, FROM, TAG, read, set, addReturn, updateReturn, addNotice, updateNotice, remove, attachDocs, analysis, warnings, demandHtml, irsHtml, stateHtml, deadlineEntries, money };
});
