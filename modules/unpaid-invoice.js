// Unpaid invoices (#893). A freelancer, contractor or small business owed money for work done: the client, the
// agreement, each invoice and payment, proof of the work, late fees the agreement allows, a state freelance law
// where it applies, the time limit to sue on the contract (limitations.js), and drafts: a statement of account, a
// final demand, and a small claims worksheet. Kept as:
//
//   caseData.unpaidInvoice = { state, client, clientContact, agreement: written|email|verbal, agreedOn, work,
//     lateFeePct (percent a month, from the agreement), freelancer (true when you're an individual freelancer),
//     demandSentOn, demandDays, notes, invoices: [{ id, number, date, dueOn, amount (cents), note }],
//     payments: [{ id, on, amount (cents), invoiceId, note }], proof: [{ id, what, on }] }
//
// Pure logic with no DOM code, shared by the browser (window.UnpaidInvoice) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UnpaidInvoice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const lim = () => (typeof module === "object" && module.exports ? require("./limitations") : self.Limitations);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const AGREEMENT = { written: "A signed contract", email: "Emails or messages", verbal: "Spoken only" };
  // State freelance-protection laws: a written contract is required over the threshold, payment is due by the date
  // agreed or within 30 days of finishing the work if none, and late or short payment can bring extra damages.
  const FREELANCE = {
    NY: { name: "Freelance Isn't Free Act", cite: "N.Y. Gen. Bus. Law art. 44-A; in New York City also N.Y.C. Admin. Code § 20-927 et seq.", over: 80000, extra: "double damages for late or short payment and attorney's fees" },
    IL: { name: "Freelance Worker Protection Act", cite: "820 ILCS 193", over: 50000, extra: "extra damages for late or short payment and attorney's fees" },
    CA: { name: "Freelance Worker Protection Act", cite: "Cal. Bus. & Prof. Code § 18100 et seq.", over: 25000, extra: "penalties and attorney's fees" }
  };
  const TEXT = ["state", "client", "clientContact", "work", "notes"];

  function read(caseData) {
    const t = caseData && caseData.unpaidInvoice && typeof caseData.unpaidInvoice === "object" ? caseData.unpaidInvoice : {};
    const out = { agreement: AGREEMENT[t.agreement] ? t.agreement : "", agreedOn: ISO.test(str(t.agreedOn)) ? str(t.agreedOn) : "", demandSentOn: ISO.test(str(t.demandSentOn)) ? str(t.demandSentOn) : "",
      demandDays: Number(t.demandDays) > 0 ? Math.min(90, Math.round(Number(t.demandDays))) : 14, lateFeePct: Number(t.lateFeePct) > 0 ? Math.min(10, Number(t.lateFeePct)) : 0, freelancer: t.freelancer === true,
      invoices: (Array.isArray(t.invoices) ? t.invoices : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), number: str(x.number), date: ISO.test(str(x.date)) ? str(x.date) : "", dueOn: ISO.test(str(x.dueOn)) ? str(x.dueOn) : "", amount: amount(x.amount), note: str(x.note) })),
      payments: (Array.isArray(t.payments) ? t.payments : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), on: ISO.test(str(x.on)) ? str(x.on) : "", amount: amount(x.amount), invoiceId: str(x.invoiceId), note: str(x.note) })),
      proof: (Array.isArray(t.proof) ? t.proof : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), what: str(x.what), on: ISO.test(str(x.on)) ? str(x.on) : "" })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    out.state = out.state.toUpperCase();
    return out;
  }
  const save = (caseData, t) => { caseData.unpaidInvoice = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["agreedOn", "demandSentOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("agreement" in f && str(f.agreement) && !AGREEMENT[f.agreement]) return { error: `agreement is one of: ${Object.keys(AGREEMENT).join(", ")}.` };
    if ("lateFeePct" in f && str(f.lateFeePct) && !(Number(f.lateFeePct) >= 0 && Number(f.lateFeePct) <= 10)) return { error: "lateFeePct is a percent a month from 0 to 10." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 2000); });
    if ("state" in f) t.state = str(f.state).toUpperCase().slice(0, 4);
    ["agreement", "agreedOn", "demandSentOn"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("lateFeePct" in f) t.lateFeePct = Number(f.lateFeePct) || 0;
    if ("demandDays" in f) t.demandDays = Number(f.demandDays) > 0 ? Math.min(90, Math.round(Number(f.demandDays))) : 14;
    if ("freelancer" in f) t.freelancer = f.freelancer === true || f.freelancer === "true" || f.freelancer === "on";
    return { record: save(caseData, t) };
  }

  function addInvoice(caseData, f = {}) {
    const a = dollars(f.amount);
    if (!a) return { error: "Give the invoice amount in dollars." };
    for (const k of ["date", "dueOn"]) if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = read(caseData), x = { id: id(), number: str(f.number).slice(0, 60), date: str(f.date), dueOn: str(f.dueOn), amount: a, note: str(f.note).slice(0, 500) };
    t.invoices.push(x); save(caseData, t);
    return { invoice: x };
  }
  function addPayment(caseData, f = {}) {
    const a = dollars(f.amount);
    if (!a) return { error: "Give the payment amount in dollars." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData);
    if (str(f.invoiceId) && !t.invoices.some(i => i.id === str(f.invoiceId))) return { error: `No invoice ${f.invoiceId}.` };
    const x = { id: id(), on: str(f.on), amount: a, invoiceId: str(f.invoiceId), note: str(f.note).slice(0, 500) };
    t.payments.push(x); save(caseData, t);
    return { payment: x };
  }
  function addProof(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the proof is (a delivered file, a signed-off email, photos)." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: id(), what: str(f.what).slice(0, 500), on: str(f.on) };
    t.proof.push(x); save(caseData, t);
    return { proof: x };
  }
  function remove(caseData, list, rid) {
    if (!["invoices", "payments", "proof"].includes(list)) return { error: "List is invoices, payments or proof." };
    const t = read(caseData), n = t[list].length;
    t[list] = t[list].filter(x => x.id !== rid);
    if (t[list].length === n) return { error: `No item ${rid}.` };
    if (list === "invoices") t.payments.forEach(p => { if (p.invoiceId === rid) p.invoiceId = ""; });
    save(caseData, t);
    return { removed: rid };
  }

  /** Each invoice's balance: payments named for an invoice go to it, the rest to the oldest open invoices first */
  function account(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.invoices.slice().sort((a, b) => (a.date || a.dueOn || "9").localeCompare(b.date || b.dueOn || "9"))
      .map(i => ({ ...i, due: i.dueOn || (i.date ? addDays(i.date, 30) : ""), paid: 0 }));
    t.payments.filter(p => p.invoiceId).forEach(p => { const r = rows.find(x => x.id === p.invoiceId); if (r) r.paid += p.amount; });
    let pool = t.payments.filter(p => !p.invoiceId).reduce((n, p) => n + p.amount, 0);
    for (const r of rows) { const take = Math.min(pool, Math.max(0, r.amount - r.paid)); r.paid += take; pool -= take; }
    let fees = 0;
    rows.forEach(r => {
      r.balance = Math.max(0, r.amount - r.paid);
      r.daysLate = r.balance && r.due && r.due < today ? daysBetween(r.due, today) : 0;
      r.lateFee = t.lateFeePct && r.daysLate ? Math.round(r.balance * (t.lateFeePct / 100) * Math.floor(r.daysLate / 30)) : 0;
      fees += r.lateFee;
    });
    const billed = rows.reduce((n, r) => n + r.amount, 0), paid = t.payments.reduce((n, p) => n + p.amount, 0);
    const balance = rows.reduce((n, r) => n + r.balance, 0);
    return { rows, billed, paid, balance, fees, overpaid: Math.max(0, paid - billed), total: balance + fees };
  }

  function freelanceLaw(caseData) {
    const t = read(caseData), st = t.state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase(), L = FREELANCE[st];
    if (!L || !t.freelancer) return null;
    const billed = account(caseData).billed;
    return { state: st, ...L, applies: billed >= L.over };
  }

  function dates(caseData) {
    const t = read(caseData), a = account(caseData), out = { limitBy: "", cite: "", years: null, demandAnswerBy: "", kind: "" };
    const firstLate = a.rows.filter(r => r.balance && r.due).map(r => r.due).sort()[0];
    if (firstLate) {
      const L = lim(), st = t.state || str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase();
      out.kind = t.agreement === "verbal" ? "oral-contract" : "written-contract";
      const p = L && (L.periodFor(st, out.kind) || L.periodFor(st, "written-contract"));
      if (p) { out.years = p.years; out.cite = p.cite; out.limitBy = L.addYears(firstLate, p.years); }
    }
    if (t.demandSentOn) out.demandAnswerBy = addDays(t.demandSentOn, t.demandDays);
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), a = account(caseData, { today }), d = dates(caseData), out = [];
    if (!t.invoices.length) out.push("Add each invoice with its date, amount and due date. With no due date, this counts 30 days after the invoice.");
    if (d.limitBy) {
      const left = daysBetween(today, d.limitBy);
      if (left < 0) out.push(`The usual time limit to sue on this ${d.kind === "oral-contract" ? "spoken" : "written"} agreement (${d.years} years, ${d.cite}) may have ended ${d.limitBy}, counted from the oldest unpaid due date. A later payment or written promise to pay can restart it in some states; check.`);
      else if (left <= 180) out.push(`Only ${left} days left before the usual time limit (${d.limitBy}, ${d.cite}).`);
    } else if (a.balance && a.rows.some(r => r.balance && r.due)) out.push("Pick your state to see the time limit to sue on a contract. Check it in the state's statute; it is often 3 to 6 years for a written contract and less for a spoken one.");
    if (t.agreement === "email") out.push("Emails and messages that show the price and the work can count as a written agreement in many states; save them as PDFs with their dates.");
    if (t.agreement === "verbal") out.push("With only a spoken agreement, proof is everything: messages about the work, delivered files, partial payments, and anyone who heard the deal.");
    const fl = freelanceLaw(caseData);
    if (fl) out.push(fl.applies ? `As a freelancer in ${fl.state}, the ${fl.name} (${fl.cite}) may apply: payment is due by the agreed date or within 30 days of finishing the work, and it allows ${fl.extra}. Check its current text and any filing with the state agency.` : `The ${fl.name} in ${fl.state} covers work over ${money(fl.over)}; what you've billed is below that.`);
    if (t.lateFeePct) out.push(`Late fees (${t.lateFeePct}% a month) are counted only on full 30-day periods past due. Charge them only if the agreement allows, and below your state's usury limit.`);
    else out.push("Late fees and interest: charge them only if the agreement allows. Most states also allow interest on a debt at a legal rate once it's due; check yours.");
    if (!t.proof.length) out.push("Add proof the work was done and accepted: delivered files, an approval email, photos, the client using the work.");
    if (a.total && d.demandAnswerBy) out.push(d.demandAnswerBy < today ? `The date in your demand (${d.demandAnswerBy}) has passed. Small claims is the next step if the amount fits the court's limit.` : `You asked for payment by ${d.demandAnswerBy}.`);
    if (/work on|construction|remodel|roof|paint|plumb|electric/i.test(t.work)) out.push("For work on a building, a mechanic's lien may protect you, with short deadlines after the last day of work. See Contractor dispute.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name or business]")}<br>[Address]<br>[Phone and email]`);
  function tableHtml(caseData, { today = todayIso() } = {}) {
    const a = account(caseData, { today });
    const td = (s, right) => `<td style="padding: 2pt 8pt; border-bottom: 1px solid #999;${right ? " text-align: right;" : ""}">${s}</td>`;
    return `<table style="border-collapse: collapse; margin: 0 0 12pt 0; font-size: 11pt;"><tr>${["Invoice", "Date", "Due", "Amount", "Paid", "Balance"].map(h => `<th style="text-align: left; padding: 2pt 8pt; border-bottom: 1px solid #000;">${h}</th>`).join("")}</tr>` +
      a.rows.map(r => `<tr>${td(esc(r.number || "—"))}${td(esc(r.date))}${td(esc(r.due))}${td(money(r.amount), 1)}${td(money(r.paid), 1)}${td(money(r.balance), 1)}</tr>`).join("") +
      (a.fees ? `<tr>${td("Late fees under the agreement")}${td("")}${td("")}${td("")}${td("")}${td(money(a.fees), 1)}</tr>` : "") +
      `<tr>${td("<strong>Total due</strong>")}${td("")}${td("")}${td(money(a.billed), 1)}${td(money(a.paid), 1)}${td(`<strong>${money(a.total)}</strong>`, 1)}</tr></table>`;
  }
  function statementHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.client || "[Client]")}${t.clientContact ? `<br>${esc(t.clientContact)}` : ""}`) +
      p(`<strong>Statement of account${t.work ? `: ${esc(t.work)}` : ""}</strong>`) + tableHtml(caseData, { today }) +
      p("Please pay the total due, or tell me in writing if you believe any amount is wrong.") + sign(name);
  }
  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), a = account(caseData, { today }), by = addDays(today, t.demandDays), fl = freelanceLaw(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.client || "[Client]")}${t.clientContact ? `<br>${esc(t.clientContact)}` : ""}`) +
      p("<strong>Re: Final demand for payment</strong>") +
      p(`${t.agreedOn ? `On ${esc(longDate(t.agreedOn))}` : "Earlier"} you agreed${t.agreement === "written" ? " in a signed contract" : t.agreement === "email" ? " in writing by email" : ""} to pay me for ${esc(t.work || "[the work]")}. I did the work${t.proof.length ? `, as shown by ${esc(t.proof.map(x => x.what).slice(0, 3).join("; "))}` : ""}, and these amounts are unpaid:`) +
      tableHtml(caseData, { today }) +
      p(`Please pay ${money(a.total)} by ${esc(longDate(by))}.${fl && fl.applies ? ` I am a freelance worker under the ${esc(fl.name)} (${esc(fl.cite)}), which may allow ${esc(fl.extra)}.` : ""} If I don't receive payment by then, I plan to file suit without further notice and to ask for court costs${t.lateFeePct ? " and the late fees the agreement allows" : ""}.`) + sign(name);
  }
  function worksheetHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), a = account(caseData, { today }), d = dates(caseData);
    const row = (k, v) => `<tr><td style="padding: 2pt 12pt 2pt 0; vertical-align: top;"><strong>${k}</strong></td><td style="padding: 2pt 0;">${v}</td></tr>`;
    return `<p style="text-align: center; font-weight: bold; margin: 0 0 12pt 0;">SMALL CLAIMS WORKSHEET: UNPAID INVOICES</p><table style="border-collapse: collapse; margin: 0 0 12pt 0;">` +
      row("Plaintiff", esc(name || "[Your name or business]")) + row("Defendant", `${esc(t.client || "[Client's legal name]")} <em>(use the exact legal name; for a company, check the state business registry)</em>`) +
      row("Agreement", `${esc(AGREEMENT[t.agreement] || "[Kind]")}${t.agreedOn ? `, ${esc(longDate(t.agreedOn))}` : ""}`) + row("Work", esc(t.work || "[What you did]")) +
      row("Amount claimed", `${money(a.total)}${a.fees ? ` (${money(a.balance)} unpaid invoices plus ${money(a.fees)} late fees)` : ""}`) +
      row("Demand sent", esc(longDate(t.demandSentOn) || "[Date]")) + row("Time limit to sue", d.limitBy ? `${esc(d.limitBy)} (${esc(d.cite)})` : "[Check your state]") +
      row("Proof to bring", t.proof.length ? t.proof.map(x => esc(x.what)).join("<br>") : "[Contract or emails, invoices, delivered work, messages]") + `</table>` + tableHtml(caseData, { today }) +
      p("Before filing: check the court's dollar limit, where the client lives or does business (the right county), and how to serve the papers.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const d = dates(caseData), a = account(caseData, { today }), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today && a.total) out.push({ id: eid, type: "filing", kind: "unpaid-invoice", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    push("upi-limit", "Last day to sue on the unpaid invoices", d.limitBy, d.cite ? `${d.years} years on a contract (${d.cite})` : "Contract time limit", ["File in small claims or the right court before this date if still unpaid."]);
    push("upi-demand", "Payment due under your final demand", d.demandAnswerBy, "The date in your demand letter", ["If unpaid, fill in the small claims worksheet and file."]);
    return out;
  }

  return { AGREEMENT, FREELANCE, read, set, addInvoice, addPayment, addProof, remove, account, freelanceLaw, dates, warnings, statementHtml, demandHtml, worksheetHtml, deadlineEntries, money };
});
