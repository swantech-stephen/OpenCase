// Contractor dispute (#798): a contractor who took money and didn't finish, or did work that has to be redone. The
// contract and change orders, payments, how much of the work was done, defects with photos and repair estimates,
// lien waivers, the amount to claim, and a demand letter. Amounts in cents. Pure: shared with Node tests.
//
// The claim follows the usual measure: what it costs to finish and fix the work, less what was still unpaid on the
// contract. Without an estimate to finish, it uses what was paid beyond the value of the work done.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ContractorDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const METHODS = { check: "Check", card: "Card", transfer: "Bank transfer", app: "Payment app", cash: "Cash", financing: "Financing" };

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
  const money = c => `$${((c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const TEXT = ["contractor", "license", "contact", "address", "scope", "estimator"];
  const DATES = ["contractOn", "startOn", "finishBy", "stoppedOn", "demandSentOn"];
  const MONEY = ["price", "completeCost"];

  function read(caseData) {
    const c = caseData && caseData.contractorDispute && typeof caseData.contractorDispute === "object" ? caseData.contractorDispute : {};
    const out = { changeOrders: arr(c.changeOrders), payments: arr(c.payments), defects: arr(c.defects), liens: arr(c.liens), percentDone: c.percentDone == null ? null : c.percentDone, demandDays: c.demandDays || 14, damagesLineId: c.damagesLineId || "" };
    TEXT.concat(DATES).forEach(k => { out[k] = c[k] || ""; });
    MONEY.forEach(k => { out[k] = c[k] == null ? null : c[k]; });
    return out;
  }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function store(caseData) {
    if (!caseData.contractorDispute || typeof caseData.contractorDispute !== "object") caseData.contractorDispute = {};
    return caseData.contractorDispute;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;
  function push(caseData, key, prefix, item) {
    const c = store(caseData);
    c[key] = arr(c[key]);
    const out = { id: nextId(c[key], prefix), ...item };
    c[key].push(out);
    return out;
  }
  function remove(caseData, key, id) {
    const c = store(caseData), before = arr(c[key]).length;
    c[key] = arr(c[key]).filter(x => x.id !== id);
    return c[key].length !== before;
  }

  function set(caseData, fields = {}) {
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    if (fields.percentDone != null && fields.percentDone !== "") { const p = Number(fields.percentDone); if (!(p >= 0 && p <= 100)) return { error: "Percent done is 0 to 100." }; }
    const c = store(caseData);
    TEXT.concat(DATES).forEach(k => { if (fields[k] !== undefined) c[k] = str(fields[k]); });
    MONEY.forEach(k => { if (fields[k] !== undefined) c[k] = cents(fields[k]); });
    if (fields.percentDone !== undefined) c.percentDone = fields.percentDone === "" || fields.percentDone == null ? null : Math.round(Number(fields.percentDone));
    if (fields.demandDays !== undefined) c.demandDays = Math.max(1, Math.min(90, Number(fields.demandDays) || 14));
    return { dispute: read(caseData) };
  }

  function addPayment(caseData, { on, amount, method = "check", note } = {}) {
    if (!isDate(on)) return { error: "When was it paid? (YYYY-MM-DD)" };
    const a = cents(amount);
    if (!a || a < 0) return { error: "Enter the amount paid." };
    if (!METHODS[method]) return { error: `Method is one of: ${Object.keys(METHODS).join(", ")}.` };
    return { payment: push(caseData, "payments", "P", { on, amount: a, method, note: str(note) }) };
  }
  function addChangeOrder(caseData, { on, what, amount, signed = false } = {}) {
    if (!str(what)) return { error: "What changed?" };
    if (on && !isDate(on)) return { error: "The date should be YYYY-MM-DD." };
    const a = cents(amount);
    if (a == null) return { error: "Enter the amount it added (or a negative amount it took off)." };
    return { changeOrder: push(caseData, "changeOrders", "C", { on: on || "", what: str(what), amount: a, signed: Boolean(signed) }) };
  }
  function addDefect(caseData, { where, what, estimate, exhibitIds } = {}) {
    if (!str(what)) return { error: "Describe the defect." };
    return { defect: push(caseData, "defects", "D", { where: str(where), what: str(what), estimate: cents(estimate), exhibitIds: arr(exhibitIds).map(String) }) };
  }
  function updateDefect(caseData, id, fields = {}) {
    const d = arr(store(caseData).defects).find(x => x.id === id);
    if (!d) return { error: `No defect ${id}.` };
    if (fields.estimate !== undefined) d.estimate = cents(fields.estimate);
    if (fields.exhibitIds !== undefined) d.exhibitIds = arr(fields.exhibitIds).map(String);
    ["where", "what"].forEach(k => { if (fields[k] !== undefined) d[k] = str(fields[k]); });
    return { defect: d };
  }
  /** A subcontractor or supplier who worked on the job, and whether a lien waiver was received */
  function addLienParty(caseData, { name, role = "supplier", waiverOn } = {}) {
    if (!str(name)) return { error: "Who supplied labor or materials?" };
    if (waiverOn && !isDate(waiverOn)) return { error: "The waiver date should be YYYY-MM-DD." };
    return { party: push(caseData, "liens", "W", { name: str(name), role: str(role), waiverOn: waiverOn || "" }) };
  }

  function totals(caseData) {
    const c = read(caseData);
    const contract = (c.price || 0) + c.changeOrders.reduce((s, x) => s + x.amount, 0);
    const paid = c.payments.reduce((s, x) => s + x.amount, 0);
    const unpaid = contract - paid;
    const repairs = c.defects.reduce((s, x) => s + (x.estimate || 0), 0);
    const valueDone = c.percentDone != null ? Math.round(contract * c.percentDone / 100) : null;
    const overpaid = valueDone != null ? paid - valueDone : null;
    let claim = 0, basis = "";
    if (c.completeCost != null) { claim = Math.max(0, c.completeCost + repairs - Math.max(0, unpaid)); basis = "the cost to finish and fix, less what was unpaid on the contract"; }
    else if (overpaid != null) { claim = Math.max(0, overpaid) + repairs; basis = "what was paid beyond the value of the work done, plus repairs"; }
    else if (repairs) { claim = repairs; basis = "the repair estimates"; }
    return { contract, paid, unpaid, repairs, valueDone, overpaid, claim, basis };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const c = read(caseData), t = totals(caseData), out = [];
    if (c.contractor && !c.license) out.push("Look the contractor up with your state's licensing board and write down the license number. Some states have a recovery fund or require a bond that may pay when a licensed contractor doesn't finish.");
    if (c.finishBy && c.finishBy < today && (c.percentDone == null || c.percentDone < 100)) out.push(`The job was to be finished by ${c.finishBy}.`);
    if (c.payments.some(p => p.method === "cash" && !p.note)) out.push("A cash payment has no note. Write down who took it and any receipt or text that shows it.");
    if (c.defects.some(d => d.estimate == null)) out.push("Get a written estimate from another contractor for each defect. The estimate is usually the proof of what it costs to fix.");
    if (c.defects.some(d => !d.exhibitIds.length)) out.push("Link photos to each defect, taken before anything is repaired.");
    if (c.changeOrders.some(x => !x.signed)) out.push("A change order isn't marked signed. Keep the texts or emails that show both of you agreed to it.");
    const noWaiver = c.liens.filter(l => !l.waiverOn);
    if (noWaiver.length) out.push(`No lien waiver from ${noWaiver.map(l => l.name).join(", ")}. A supplier or subcontractor the contractor didn't pay may be able to file a lien on the property; deadlines are short and set by state law.`);
    if (t.overpaid != null && t.overpaid > 0 && c.completeCost == null) out.push(`By the percent done, you have paid ${money(t.overpaid)} more than the work is worth. An estimate to finish the job gives a fuller number.`);
    return out;
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  function demandHtml(caseData, { me = "", today = todayIso() } = {}) {
    const c = read(caseData), t = totals(caseData);
    const due = iso(ms(today) + c.demandDays * 86400000);
    const pays = c.payments.map(p => `<li>${esc(fmt(p.on))}: ${esc(money(p.amount))} by ${esc(METHODS[p.method].toLowerCase())}${p.note ? ` (${esc(p.note)})` : ""}</li>`).join("");
    const defects = c.defects.map(d => `<li>${d.where ? `${esc(d.where)}: ` : ""}${esc(d.what)}${d.estimate != null ? `; estimate to repair ${esc(money(d.estimate))}` : ""}</li>`).join("");
    return `<p>${esc(fmt(today))}</p>
<p>${esc(c.contractor || "[Contractor]")}${c.license ? `<br>License ${esc(c.license)}` : ""}<br>${esc(c.address) || "[Address]"}</p>
<p><strong>Re: Demand for payment; ${esc(c.scope || "work at my home")}${c.contractOn ? `, contract of ${esc(fmt(c.contractOn))}` : ""}</strong></p>
<p>On ${esc(fmt(c.contractOn) || "[date]")} we agreed that you would ${esc(c.scope || "[the work]")} for ${esc(money(t.contract))}${c.changeOrders.length ? ", including change orders" : ""}${c.finishBy ? `, to be finished by ${esc(fmt(c.finishBy))}` : ""}. I paid you ${esc(money(t.paid))}:</p>
<ul>${pays || "<li>[payments]</li>"}</ul>
<p>${c.stoppedOn ? `You stopped work on ${esc(fmt(c.stoppedOn))}` : "The work was not completed as agreed"}${c.percentDone != null ? `, with about ${c.percentDone}% of the work done` : ""}.${defects ? " The work that was done has these defects:" : ""}</p>
${defects ? `<ul>${defects}</ul>` : ""}
<p>${c.completeCost != null ? `Another contractor${c.estimator ? `, ${esc(c.estimator)},` : ""} estimates ${esc(money(c.completeCost))} to finish the job. ` : ""}Based on ${esc(t.basis || "the above")}, I demand ${esc(money(t.claim))}. Please pay by ${esc(fmt(due))}. If I don't hear from you by then, I intend to pursue the matter${c.license ? ", including with the licensing board," : ""} without further notice.</p>
<p>Photos and estimates are available on request.</p>
<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]</p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const c = read(caseData);
    if (!c.demandSentOn) return [];
    const due = iso(ms(c.demandSentOn) + c.demandDays * 86400000);
    if (due < today) return [];
    return [{ id: "contractor-demand", type: "watch", kind: "contractor-demand", title: `${c.contractor || "Contractor"}'s time to answer the demand`, due, rule: `${c.demandDays} days stated in the demand letter`, steps: ["If there's no answer, the next step is usually a small claims or civil filing."], servedOn: c.demandSentOn, method: "", count: 1, done: false }];
  }

  return { METHODS, cents, money, read, set, addPayment, addChangeOrder, addDefect, updateDefect, addLienParty, remove, totals, warnings, demandHtml, deadlineEntries };
});
