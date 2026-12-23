// Home warranty claim denied (#991): home warranty (home service) contracts cover repair or replacement of systems and
// appliances, for a service fee per claim. Companies often deny for "pre-existing conditions", "lack of maintenance",
// code upgrades or claim limits, or offer a low cash-out. Many states regulate these companies (often the insurance
// department or real estate commission) and take complaints. Keeps the contract, each claim C1.. with its status,
// reason, fees and costs, the appeal and its answer, documents (exhibits), and drafts an appeal, a reimbursement
// demand and a regulator complaint.
//
//   caseData.homeWarranty = { company, contractNo, startedOn, endsOn, premium, fee, regulator, appealSentOn, answerOn,
//     answer, responseDays, claims: [{ id: C1, item, filedOn, status, reason, fee, cost, paid, note }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.HomeWarranty) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HomeWarranty = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const STATUS = { open: "Open or waiting", denied: "Denied", partial: "Partly paid", cashout: "Cash offer instead of repair", paid: "Repaired or paid" };
  const REASONS = { "": "None given", preexisting: "Pre-existing condition", maintenance: "Lack of maintenance", code: "Code upgrade or permit", notCovered: "Part or item not covered", limit: "Over the coverage limit", other: "Other" };
  const DEFAULT_DAYS = 30;
  const DATES = ["startedOn", "endsOn", "appealSentOn", "answerOn"];
  const TEXT = ["company", "contractNo", "regulator", "answer"];
  const MONEY = ["premium", "fee"];
  const TAG = "home-warranty";
  const OPEN = new Set(["denied", "partial", "cashout"]);

  function claim(x) {
    return { id: str(x.id), item: str(x.item), filedOn: date(x.filedOn), status: STATUS[x.status] ? x.status : "open", reason: x.reason in REASONS ? x.reason : "",
      fee: stored(x.fee), cost: stored(x.cost), paid: stored(x.paid), note: str(x.note) };
  }
  function read(caseData) {
    const t = caseData && caseData.homeWarranty && typeof caseData.homeWarranty === "object" ? caseData.homeWarranty : {};
    const out = { responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_DAYS,
      claims: (Array.isArray(t.claims) ? t.claims : []).filter(x => x && x.id).map(claim), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.homeWarranty = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("responseDays" in f) { const n = Number(f.responseDays); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: "responseDays is a whole number of days." }; t.responseDays = n; }
    for (const k of [...TEXT, ...DATES]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function checkClaim(f) {
    if ("status" in f && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    if ("reason" in f && !(f.reason in REASONS)) return `reason is one of ${Object.keys(REASONS).filter(Boolean).join(", ")} or empty.`;
    if ("filedOn" in f && str(f.filedOn) && !ISO.test(str(f.filedOn))) return "filedOn should be YYYY-MM-DD.";
    return "";
  }
  function addClaim(caseData, f = {}) {
    if (!str(f.item)) return { error: "Name the item or system (for example: air conditioner)." };
    const bad = checkClaim(f); if (bad) return { error: bad };
    const t = read(caseData), id = `C${t.claims.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;
    const x = claim({ id, item: f.item, filedOn: f.filedOn, status: f.status, reason: f.reason, fee: dollars(f.fee), cost: dollars(f.cost), paid: dollars(f.paid), note: f.note });
    t.claims.push(x); t.claims.sort((a, b) => (a.filedOn || "9999").localeCompare(b.filedOn || "9999")); save(caseData, t); return { item: x };
  }
  function updateClaim(caseData, id, f = {}) {
    const t = read(caseData), x = t.claims.find(y => y.id === id);
    if (!x) return { error: `No claim ${id}.` };
    const bad = checkClaim(f); if (bad) return { error: bad };
    for (const k of ["item", "filedOn", "status", "reason", "note"]) if (k in f) x[k] = str(f[k]);
    for (const k of ["fee", "cost", "paid"]) if (k in f) x[k] = dollars(f[k]);
    save(caseData, t); return { item: x };
  }
  function removeClaim(caseData, id) { const t = read(caseData), n = t.claims.length; t.claims = t.claims.filter(x => x.id !== id); if (n === t.claims.length) return { error: `No claim ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData), disputed = t.claims.filter(x => OPEN.has(x.status));
    const owed = disputed.reduce((s, x) => s + Math.max(0, x.cost - x.paid), 0);
    const fees = t.claims.reduce((s, x) => s + x.fee, 0);
    return { disputed: disputed.length, owed, fees, answerDue: t.appealSentOn && !t.answerOn ? addDays(t.appealSentOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), reasons = new Set(t.claims.filter(x => OPEN.has(x.status)).map(x => x.reason)), out = [];
    if (!t.claims.length) out.push("Add each claim: the item, when you filed it, what they decided and what the repair costs.");
    if (reasons.has("preexisting")) out.push("For a pre-existing condition denial, ask in writing what evidence they relied on (the technician's report and photos). Many contracts cover conditions that couldn't be detected by a visual inspection, and a home inspection report from the purchase can help.");
    if (reasons.has("maintenance")) out.push("For a lack of maintenance denial, gather receipts, filter purchases, service records and photos, and ask which maintenance step they say was missed.");
    if (reasons.has("code")) out.push("For a code or permit denial, check the contract's code-upgrade coverage; some plans pay a set amount toward it.");
    if (reasons.has("limit")) out.push("Check the per-item and total limits in the contract and whether they count the service fee or diagnosis toward the limit.");
    if (reasons.has("notCovered")) out.push("Quote the contract's coverage and exclusions sections word for word; exclusions are often read narrowly.");
    if (t.claims.some(x => x.status === "cashout")) out.push("A cash offer instead of repair is often based on the company's own discounted cost. Get a written quote from an independent licensed contractor to compare.");
    if (t.claims.some(x => x.status === "open")) out.push("Write down every call, technician visit and promised date; long delays for essential items (heat, cooling, water) are worth noting in a complaint.");
    if (A.disputed && !t.appealSentOn) out.push("Appeal in writing (keep a copy) before filing a complaint or a claim, and attach the contract, the technician's report and an independent quote.");
    if (A.answerDue && today > A.answerDue) out.push(`No answer by ${A.answerDue}: file a complaint with the state regulator${t.regulator ? ` (${t.regulator})` : ""} and your attorney general's consumer office.`);
    out.push("Many states regulate home warranty or service contract companies, often through the insurance department or real estate commission. If the contract came with a home purchase, the real estate agent's broker may also help.");
    if (t.endsOn && today <= t.endsOn && addDays(today, 30) >= t.endsOn) out.push(`The contract ends ${t.endsOn}. File any new claims before then.`);
    if (A.owed) out.push(`About ${money(A.owed)} is in dispute; small claims court may fit if the appeal fails. Check the contract for an arbitration clause first.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (name) => p(`${esc(name) || "[your name]"}<br>[address of the covered home]<br>[phone, email]`);
  const head = (t, today, to) => p(longDate(today)) + p(`To: ${to}`) + p(`Re: Home warranty contract ${esc(t.contractNo) || "[number]"}${t.startedOn ? `, effective ${longDate(t.startedOn)}` : ""}`);
  const table = list => `<table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>Claim</th><th>Item</th><th>Filed</th><th>Decision</th><th>Repair cost</th><th>Paid</th></tr>${list.map(x =>
    `<tr><td>${esc(x.id)}</td><td>${esc(x.item)}</td><td>${x.filedOn ? longDate(x.filedOn) : ""}</td><td>${esc(STATUS[x.status])}${x.reason ? ` (${esc(REASONS[x.reason].toLowerCase())})` : ""}</td><td>${x.cost ? money(x.cost) : ""}</td><td>${x.paid ? money(x.paid) : ""}</td></tr>`).join("")}</table>`;
  function appealHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = t.claims.filter(x => OPEN.has(x.status));
    return head(t, today, `${esc(t.company) || "[home warranty company]"}, claims appeals`)
      + p("I appeal the decision on the claim(s) below and ask you to cover the repair or replacement under my contract.")
      + (list.length ? table(list) : p("[claim number, item, date filed and decision]"))
      + list.filter(x => x.note).map(x => p(`${esc(x.id)}: ${esc(x.note)}`)).join("")
      + (list.some(x => x.reason === "preexisting") ? p("You said the problem was pre-existing. Please send the technician's report, photos and any other evidence you relied on, and identify the contract language that excludes it.") : "")
      + (list.some(x => x.reason === "maintenance") ? p("You said the item wasn't maintained. Please tell me which maintenance step you say was missed; my maintenance records are attached.") : "")
      + p(`Please send your written decision within ${t.responseDays} days.`) + sign(name);
  }
  function reimburseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), list = t.claims.filter(x => OPEN.has(x.status));
    return head(t, today, esc(t.company) || "[home warranty company]")
      + p(`Under my contract, please reimburse ${A.owed ? money(A.owed) : "[amount]"} for the covered repairs below, which I paid for after you denied or underpaid the claims.`)
      + (list.length ? table(list) : "")
      + p(`Please pay by ${longDate(addDays(today, 14))}. If you don't, I plan to file a complaint with the state regulator and a claim in small claims court or arbitration as the contract requires.`) + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.regulator) || "[state insurance department, real estate commission or attorney general]"}`)
      + p(`Complaint against ${esc(t.company) || "[company]"}, home warranty contract ${esc(t.contractNo) || "[number]"}${t.premium ? `, premium ${money(t.premium)}` : ""}${t.fee ? `, service fee ${money(t.fee)} per claim` : ""}.`)
      + p(`The company denied or underpaid ${A.disputed} claim${A.disputed === 1 ? "" : "s"}${A.owed ? ` totaling about ${money(A.owed)}` : ""}${A.fees ? `, after I paid ${money(A.fees)} in service fees` : ""}:`)
      + (t.claims.length ? table(t.claims) : "")
      + (t.appealSentOn ? p(`I appealed in writing on ${longDate(t.appealSentOn)}.${t.answerOn ? ` They answered on ${longDate(t.answerOn)}${t.answer ? `: “${esc(t.answer)}”` : ""}.` : " I have had no answer."}`) : "")
      + p("I ask you to review the company's handling of my claims. Copies of the contract, denials and my records are attached.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.answerDue) out.push({ id: "hwc-answer", type: "deadline", kind: "home-warranty", title: `${t.company || "Home warranty company"}: answer to the appeal`, due: A.answerDue, rule: `${t.responseDays} days after the appeal`, steps: ["If no answer, file a regulator complaint."], servedOn: t.appealSentOn, method: "", count: 1, done: false });
    if (t.endsOn) out.push({ id: "hwc-ends", type: "deadline", kind: "home-warranty", title: "Home warranty contract ends: file claims before then", due: t.endsOn, rule: "End of the contract term", steps: ["File any new claims before the contract ends."], servedOn: t.startedOn, method: "", count: 1, done: false });
    return out;
  }

  return { STATUS, REASONS, TAG, read, set, addClaim, updateClaim, removeClaim, attachDocs, analysis, warnings, appealHtml, reimburseHtml, complaintHtml, deadlineEntries, money };
});
