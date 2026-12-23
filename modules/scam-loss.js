// Scam or fraud loss (#845). Money lost to a scam or to someone taking over an account. Speed matters: card disputes,
// bank error notices for electronic transfers, wire recalls and gift card issuers all work better the sooner they're
// asked. This keeps each payment and how it was sent, the reports made, per-method steps and windows, and drafts a
// bank or card dispute, a wire recall request, a police report summary and a timeline. Kept as:
//
//   caseData.scamLoss = { kind, discoveredOn, ftcOn, ic3On, policeOn, policeNumber, platformOn, notes,
//     payments: [{ id, date, amount (cents), method, to, ref, unauthorized: yes|no, statementOn, disputedOn, recovered (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.ScamLoss) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ScamLoss = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addBusinessDays = (d, n) => { let x = d; while (n > 0) { x = addDays(x, 1); const w = new Date(ms(x)).getUTCDay(); if (w !== 0 && w !== 6) n--; } return x; };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

  const KINDS = { seller: "Fake seller or rental", romance: "Romance or friendship", impersonation: "Someone posing as a bank, agency or company", investment: "Investment or crypto", tech: "Tech support", job: "Job or task scam", takeover: "Account taken over", other: "Other" };
  // How the money was sent, with the first step and the window that matters most.
  const METHODS = {
    credit: { label: "Credit card", electronic: false, step: "Dispute it with the card issuer in writing within 60 days of the statement it appeared on (Fair Credit Billing Act). Card network dispute windows are often longer but don't count on it." },
    debit: { label: "Debit card", electronic: true, step: "Tell the bank right away. For an unauthorized debit, reporting within 2 business days of learning of it limits your loss; report within 60 days of the statement at the latest (Regulation E)." },
    ach: { label: "Bank transfer (ACH)", electronic: true, step: "Tell the bank right away and ask it to stop or reverse the transfer. Unauthorized transfers: report within 60 days of the statement (Regulation E)." },
    p2p: { label: "Zelle, Venmo, Cash App or PayPal", electronic: true, step: "Report it in the app and to your bank today. If someone else sent it from your account, it's an unauthorized transfer (Regulation E). If you sent it yourself because you were tricked, ask anyway; banks and apps differ." },
    wire: { label: "Wire transfer", electronic: false, step: "Call your bank now and ask it to send a recall request to the receiving bank. Recalls work best within hours or a day; there's no guaranteed right to get a wire back." },
    crypto: { label: "Cryptocurrency", electronic: false, step: "Report the wallet address and transaction ID to the exchange you used and to IC3. Crypto transfers usually can't be reversed; exchanges sometimes freeze funds that land with them." },
    giftcard: { label: "Gift cards", electronic: false, step: "Call the company that issued the cards right away with the card numbers and receipts; unspent balances can sometimes be frozen." },
    check: { label: "Check or money order", electronic: false, step: "Ask the bank to stop payment if it hasn't cleared; for a money order, ask the issuer about a stop or refund." },
    cash: { label: "Cash or mailed cash", electronic: false, step: "Report to the police and, if mailed, to the Postal Inspection Service." }
  };
  const DATES = ["discoveredOn", "ftcOn", "ic3On", "policeOn", "platformOn"];
  const TEXT = ["policeNumber", "notes"];

  const id = () => Math.random().toString(36).slice(2, 10);
  const readPay = p => ({ id: str(p.id), date: ISO.test(str(p.date)) ? str(p.date) : "", amount: Number(p.amount) || 0, method: METHODS[p.method] ? p.method : "", to: str(p.to), ref: str(p.ref),
    unauthorized: ["yes", "no"].includes(p.unauthorized) ? p.unauthorized : "", statementOn: ISO.test(str(p.statementOn)) ? str(p.statementOn) : "", disputedOn: ISO.test(str(p.disputedOn)) ? str(p.disputedOn) : "", recovered: Number(p.recovered) || 0 });
  function read(caseData) {
    const t = caseData && caseData.scamLoss && typeof caseData.scamLoss === "object" ? caseData.scamLoss : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "", payments: Array.isArray(t.payments) ? t.payments.filter(p => p && typeof p === "object").map(readPay).sort((a, b) => a.date.localeCompare(b.date)) : [] };
    DATES.concat(TEXT).forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const store = c => { if (!c.scamLoss || typeof c.scamLoss !== "object") c.scamLoss = {}; return c.scamLoss; };
  function set(caseData, f = {}) {
    if (f.kind && !KINDS[f.kind]) return { error: `Kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = store(caseData);
    for (const k of DATES.concat(TEXT, ["kind"])) if (f[k] !== undefined) t[k] = str(f[k]);
    return { scam: read(caseData) };
  }
  function checkPay(f, adding) {
    if (adding && !ISO.test(str(f.date))) return "Payment date should be YYYY-MM-DD.";
    if (f.method && !METHODS[f.method]) return `Method is one of: ${Object.keys(METHODS).join(", ")}.`;
    if (adding && !f.method) return "Say how the money was sent.";
    if (f.unauthorized && !["yes", "no"].includes(f.unauthorized)) return "unauthorized: yes or no.";
    for (const k of ["statementOn", "disputedOn"]) if (f[k] && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    for (const k of ["amount", "recovered"]) if (f[k] !== undefined && (Number.isNaN(cents(f[k])) || cents(f[k]) < 0)) return `${k} should be an amount in dollars.`;
    return "";
  }
  function addPayment(caseData, f = {}) {
    const err = checkPay(f, true); if (err) return { error: err };
    const t = store(caseData); if (!Array.isArray(t.payments)) t.payments = [];
    const p = readPay({ ...f, id: id(), amount: cents(f.amount), recovered: cents(f.recovered) });
    t.payments.push(p);
    return { payment: p };
  }
  function updatePayment(caseData, payId, f = {}) {
    const err = checkPay(f, false); if (err) return { error: err };
    const p = (store(caseData).payments || []).find(x => x && x.id === payId);
    if (!p) return { error: "No such payment." };
    for (const k of ["date", "method", "to", "ref", "unauthorized", "statementOn", "disputedOn"]) if (f[k] !== undefined) p[k] = str(f[k]);
    for (const k of ["amount", "recovered"]) if (f[k] !== undefined) p[k] = cents(f[k]);
    return { payment: readPay(p) };
  }
  function removePayment(caseData, payId) {
    const t = store(caseData), n = (t.payments || []).length;
    t.payments = (t.payments || []).filter(x => x && x.id !== payId);
    return t.payments.length < n ? { ok: true } : { error: "No such payment." };
  }

  function totals(caseData) {
    const t = read(caseData), lost = t.payments.reduce((a, p) => a + p.amount, 0), recovered = t.payments.reduce((a, p) => a + p.recovered, 0);
    return { lost, recovered, outstanding: Math.max(0, lost - recovered), count: t.payments.length };
  }
  /** The window that matters for each payment */
  function windows(caseData) {
    const t = read(caseData);
    return t.payments.map(p => {
      const m = METHODS[p.method] || {};
      const fastBy = m.electronic && p.unauthorized === "yes" && t.discoveredOn ? addBusinessDays(t.discoveredOn, 2) : "";
      const disputeBy = (m.electronic || p.method === "credit") && p.statementOn ? addDays(p.statementOn, 60) : "";
      return { id: p.id, method: p.method, fastBy, disputeBy, disputed: !!p.disputedOn };
    });
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData), out = [];
    if (!t.payments.length) out.push("List each payment: the date, amount, how it was sent and the transaction or confirmation number.");
    const methods = [...new Set(t.payments.map(p => p.method).filter(Boolean))];
    for (const m of methods) out.push(`${METHODS[m].label}: ${METHODS[m].step}`);
    for (const w of windows(caseData)) {
      if (w.disputed) continue;
      const p = t.payments.find(x => x.id === w.id);
      if (w.fastBy) out.push(`${money(p.amount)} on ${longDate(p.date)}: report by ${longDate(w.fastBy)} (2 business days from learning of it) to limit your loss.${w.fastBy < today ? " That's passed; report anyway, today." : ""}`);
      if (w.disputeBy) out.push(`${money(p.amount)} on ${longDate(p.date)}: dispute in writing by ${longDate(w.disputeBy)} (60 days from the statement).${w.disputeBy < today ? " That's passed; ask anyway." : ""}`);
      else if (METHODS[p.method] && (METHODS[p.method].electronic || p.method === "credit") && !p.statementOn) out.push(`${money(p.amount)} on ${longDate(p.date)}: enter the statement date it showed up on to see the dispute deadline.`);
    }
    if (t.payments.some(p => METHODS[p.method] && METHODS[p.method].electronic && p.unauthorized === "no")) out.push("Payments you sent yourself (even because you were tricked) are often treated as authorized, so the Regulation E protections for unauthorized transfers may not apply. Ask in writing anyway and keep the answer.");
    if (!t.ftcOn) out.push("Report to the FTC at ReportFraud.ftc.gov; it gives you a report and next steps.");
    if (!t.ic3On && (t.kind === "investment" || t.kind === "romance" || t.payments.some(p => p.method === "crypto" || p.method === "wire"))) out.push("Report to the FBI's Internet Crime Complaint Center (ic3.gov), especially for wires and crypto; include wallet addresses and transaction IDs.");
    if (!t.policeOn) out.push("File a police report and keep the report number; banks and card issuers often ask for it.");
    if (t.kind === "takeover") out.push("Account taken over: change passwords, turn on two-step sign-in, check forwarding rules in email, and freeze your credit. Use Identity theft for the cleanup.");
    out.push("Beware of recovery scams: people who contact you promising to get the money back for a fee are often the same scammers.");
    if (tot.recovered) out.push(`Recovered so far: ${money(tot.recovered)} of ${money(tot.lost)}.`);
    return out;
  }

  const sign = name => `<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]<br>[Account number, last four]<br>[Phone]</p>`;
  const payRows = ps => ps.map(p => `<tr><td>${esc(p.date)}</td><td>${esc(money(p.amount))}</td><td>${esc((METHODS[p.method] || {}).label || "")}</td><td>${esc(p.to)}</td><td>${esc(p.ref)}</td></tr>`).join("");
  const table = ps => `<table border="1" cellpadding="4" style="border-collapse: collapse;"><tr><th>Date</th><th>Amount</th><th>How sent</th><th>To</th><th>Reference</th></tr>${payRows(ps) || '<tr><td colspan="5">[Add payments]</td></tr>'}</table>`;
  function disputeHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), ps = t.payments.filter(p => ["credit", "debit", "ach", "p2p"].includes(p.method));
    const unauth = ps.some(p => p.unauthorized === "yes");
    return `<p>${esc(longDate(date))}</p><p>[Bank or card issuer]<br>[Address for billing errors or disputes]</p>
<p><strong>Re: ${unauth ? "Notice of unauthorized transactions" : "Dispute of transactions made through fraud"}</strong></p>
<p>I dispute the following transactions${t.discoveredOn ? `, which I learned about on ${esc(longDate(t.discoveredOn))}` : ""}:</p>
${table(ps.length ? ps : t.payments)}
<p>${unauth ? "I did not make or authorize these transactions. Under Regulation E (electronic transfers) and the Fair Credit Billing Act (credit cards), I ask you to investigate, credit my account, and send me the results in writing." : "I was induced to make these payments by fraud. I ask you to investigate, try to recover the funds from the receiving account, and credit my account."}</p>
${t.policeNumber ? `<p>Police report number: ${esc(t.policeNumber)}.${t.ftcOn ? " I also reported this to the FTC." : ""}</p>` : ""}
<p>Please send me copies of the documents you rely on in your investigation.</p>
${sign(name)}`;
  }
  function wireRecallHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), ws = t.payments.filter(p => p.method === "wire");
    return `<p>${esc(longDate(date))}</p><p>[Your bank], wire department</p>
<p><strong>URGENT: Request to recall wire transfer${ws.length > 1 ? "s" : ""} sent because of fraud</strong></p>
${table(ws.length ? ws : t.payments)}
<p>I ask you to send a recall request to the receiving bank immediately and ask it to freeze the funds. This was fraud${t.policeNumber ? `; police report number ${esc(t.policeNumber)}` : ""}.</p>
${sign(name)}`;
  }
  function reportSummaryHtml(caseData) {
    const t = read(caseData), tot = totals(caseData);
    return `<h2>Scam report summary</h2>
<p><strong>Type:</strong> ${esc(KINDS[t.kind] || "[type]")}. <strong>Learned of it:</strong> ${esc(longDate(t.discoveredOn) || "[date]")}. <strong>Total lost:</strong> ${esc(money(tot.lost))}${tot.recovered ? ` (recovered ${esc(money(tot.recovered))})` : ""}.</p>
<p><strong>What happened:</strong> ${esc(t.notes || "[How it started, who contacted whom, what they said, names, phone numbers, emails, websites, usernames.]")}</p>
${table(t.payments)}
<p><strong>Reports:</strong> FTC ${esc(t.ftcOn || "not yet")}; IC3 ${esc(t.ic3On || "not yet")}; police ${esc(t.policeOn || "not yet")}${t.policeNumber ? ` (#${esc(t.policeNumber)})` : ""}; platform ${esc(t.platformOn || "not yet")}.</p>
<p><em>Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    for (const w of windows(caseData)) {
      if (w.disputed) continue;
      const p = t.payments.find(x => x.id === w.id);
      const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "scam", title, due, rule, steps: [], servedOn: "", method: "", count: 1, done: false }); };
      push(`scam-fast-${w.id}`, `Report unauthorized ${METHODS[p.method].label.toLowerCase()} (${money(p.amount)})`, w.fastBy, "Regulation E: 2 business days from learning of it");
      push(`scam-dispute-${w.id}`, `Dispute ${METHODS[p.method].label.toLowerCase()} payment (${money(p.amount)})`, w.disputeBy, "60 days from the statement");
    }
    return out;
  }

  return { KINDS, METHODS, read, set, addPayment, updatePayment, removePayment, totals, windows, warnings, disputeHtml, wireRecallHtml, reportSummaryHtml, deadlineEntries, money };
});
