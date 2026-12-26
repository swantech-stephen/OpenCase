// Card billing errors and chargebacks (#806). A charge that never arrived, wasn't as described or wasn't
// authorized: the merchant contacts, the written billing-error notice and its 60-day window, and the issuer's time
// to answer. Credit cards follow the Fair Credit Billing Act (15 U.S.C. § 1666, Regulation Z § 1026.13); debit cards
// and bank transfers follow the Electronic Fund Transfer Act (Regulation E § 1005.6 and § 1005.11). Pure: shared
// with Node tests. Amounts in cents.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BillingDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ACCOUNTS = { credit: "Credit card", debit: "Debit card or bank transfer" };
  const REASONS = {
    unauthorized: "I didn't make or authorize it",
    "not-received": "Paid for but never received",
    "not-as-described": "Not as agreed or described",
    "wrong-amount": "Wrong amount",
    duplicate: "Charged twice",
    cancelled: "Cancelled, but still charged",
    other: "Another billing error"
  };

  const str = v => (v == null ? "" : String(v)).trim();
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const todayIso = () => { const d = new Date(); return iso(d.getTime() - d.getTimezoneOffset() * 60000); };   // the day where the person is, not UTC's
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
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  const money = c => `$${((c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const arr = v => (Array.isArray(v) ? v : []);
  function list(caseData) { return arr(caseData && caseData.billingDisputes); }
  function find(caseData, id) { return list(caseData).find(x => x.id === id) || null; }
  const DATES = ["chargedOn", "statementOn", "noticeSentOn", "lostOn", "resolvedOn", "provisionalCreditOn"];
  const TEXT = ["merchant", "issuer", "issuerAddress", "last4", "what", "outcome"];

  function add(caseData, fields = {}) {
    if (!str(fields.merchant)) return { error: "Which merchant or payee?" };
    const amount = cents(fields.amount);
    if (!amount || amount < 0) return { error: "Enter the amount charged." };
    if (!caseData.billingDisputes) caseData.billingDisputes = [];
    const id = `C${caseData.billingDisputes.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`;
    const item = { id, account: "credit", reason: "not-received", amount, contacts: [] };
    caseData.billingDisputes.push(item);
    const r = update(caseData, id, { ...fields, amount: undefined });
    if (r.error) { caseData.billingDisputes.pop(); return r; }
    return { charge: item };
  }
  function update(caseData, id, fields = {}) {
    const c = find(caseData, id);
    if (!c) return { error: `No charge ${id}.` };
    for (const k of DATES) if (fields[k] && !isDate(fields[k])) return { error: `${k} should be YYYY-MM-DD.` };
    if (fields.account && !ACCOUNTS[fields.account]) return { error: "Account is credit or debit." };
    if (fields.reason && !REASONS[fields.reason]) return { error: `Reason is one of: ${Object.keys(REASONS).join(", ")}.` };
    DATES.concat(TEXT).forEach(k => { if (fields[k] !== undefined) c[k] = str(fields[k]); });
    ["account", "reason"].forEach(k => { if (fields[k]) c[k] = fields[k]; });
    if (fields.amount !== undefined) { const a = cents(fields.amount); if (!a || a < 0) return { error: "Enter the amount charged." }; c.amount = a; }
    if (c.last4) c.last4 = c.last4.replace(/\D/g, "").slice(-4);
    return { charge: c };
  }
  function remove(caseData, id) {
    const before = list(caseData).length;
    caseData.billingDisputes = list(caseData).filter(x => x.id !== id);
    return caseData.billingDisputes.length !== before;
  }
  function addContact(caseData, id, { on, how = "phone", who, result } = {}) {
    const c = find(caseData, id);
    if (!c) return { error: `No charge ${id}.` };
    if (!isDate(on)) return { error: "When did you contact the merchant? (YYYY-MM-DD)" };
    c.contacts = arr(c.contacts);
    const contact = { on, how: str(how) || "phone", who: str(who), result: str(result) };
    c.contacts.push(contact);
    return { contact };
  }

  /** The dates that matter for one charge */
  function status(c) {
    const out = { noticeDue: c.statementOn ? addDays(c.statementOn, 60) : "", rule: "" };
    if (c.account === "credit") {
      out.rule = "Fair Credit Billing Act, 15 U.S.C. § 1666; Reg. Z § 1026.13";
      if (c.noticeSentOn) { out.ackBy = addDays(c.noticeSentOn, 30); out.resolveBy = addDays(c.noticeSentOn, 90); }
    } else {
      out.rule = "Electronic Fund Transfer Act; Reg. E §§ 1005.6, 1005.11";
      if (c.noticeSentOn) {
        out.investigateBy = addBusinessDays(c.noticeSentOn, 10);
        out.resolveBy = addDays(c.noticeSentOn, 45);
      }
      if (c.reason === "unauthorized" && c.lostOn && c.noticeSentOn) {
        const fast = c.noticeSentOn <= addBusinessDays(c.lostOn, 2);
        out.liability = fast ? "Reported within 2 business days of learning the card was lost or stolen: liability is usually capped at $50." : "Reported after 2 business days: liability can be up to $500, and more for transfers after the 60 days.";
      }
    }
    out.late = Boolean(c.noticeSentOn && out.noticeDue && c.noticeSentOn > out.noticeDue);
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const out = [];
    list(caseData).forEach(c => {
      const s = status(c), name = `${c.merchant} ${money(c.amount)}`;
      if (c.resolvedOn) return;
      if (!c.statementOn) out.push(`${name}: enter the date of the statement that first showed it. The 60 days run from that statement.`);
      else if (!c.noticeSentOn) {
        const left = Math.round((ms(s.noticeDue) - ms(today)) / 86400000);
        out.push(left >= 0 ? `${name}: send the written notice by ${s.noticeDue} (${left} day${left === 1 ? "" : "s"} left).` : `${name}: the 60 days ended ${s.noticeDue}. A late notice loses the billing-error protections, but the issuer may still help, and other rights (such as against the merchant) may remain.`);
      }
      if (c.account === "credit" && c.noticeSentOn) out.push(`${name}: send the notice to the billing-error address on the statement, not the payment address. While it's disputed, you can hold back the disputed amount, but pay the rest of the bill.`);
      if (["not-received", "not-as-described", "cancelled"].includes(c.reason) && !arr(c.contacts).length) out.push(`${name}: try the merchant first and write down when, how and what they said. Issuers often ask.`);
      if (s.resolveBy && s.resolveBy < today) out.push(`${name}: the issuer's time to resolve it (${s.resolveBy}) has passed. Ask in writing for the result and the documents it relied on.`);
      if (c.account === "debit" && c.noticeSentOn && !c.provisionalCreditOn && s.investigateBy && s.investigateBy < today) out.push(`${name}: if the bank needs more than 10 business days, it usually must give provisional credit while it investigates.`);
    });
    return out;
  }

  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const fmt = d => (isDate(d) ? new Date(ms(d)).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const sign = me => `<p>Sincerely,<br><br>${esc(me || "[Your name]")}<br>[Address, phone and email]</p>`;

  function merchantHtml(c, { me = "", today = todayIso() } = {}) {
    return `<p>${esc(fmt(today))}</p><p>${esc(c.merchant)}<br>[Address or email]</p>
<p><strong>Re: Charge of ${esc(money(c.amount))}${c.chargedOn ? ` on ${esc(fmt(c.chargedOn))}` : ""}</strong></p>
<p>${esc(REASONS[c.reason])}. ${esc(c.what) || "[What was ordered and what happened.]"}</p>
<p>Please refund ${esc(money(c.amount))} to the card charged within 10 days. If I don't hear from you, I will dispute the charge with my card issuer.</p>
${sign(me)}`;
  }

  function noticeHtml(c, { me = "", today = todayIso() } = {}) {
    const contacts = arr(c.contacts).map(x => `<li>${esc(fmt(x.on))}, by ${esc(x.how)}${x.who ? ` with ${esc(x.who)}` : ""}${x.result ? `: ${esc(x.result)}` : ""}</li>`).join("");
    return `<p>${esc(fmt(today))}</p><p>${esc(c.issuer || "[Card issuer]")}<br>${esc(c.issuerAddress) || "[Billing-error address from the statement]"}</p>
<p><strong>Re: ${c.account === "credit" ? "Billing error notice" : "Notice of error"}; account ending ${esc(c.last4 || "[last 4]")}</strong></p>
<p>I dispute a charge on my ${c.account === "credit" ? "statement" : "account statement"}${c.statementOn ? ` dated ${esc(fmt(c.statementOn))}` : ""}:</p>
<ul><li>Merchant: ${esc(c.merchant)}</li><li>Date: ${esc(fmt(c.chargedOn) || "[date]")}</li><li>Amount: ${esc(money(c.amount))}</li><li>Reason: ${esc(REASONS[c.reason])}</li></ul>
<p>${esc(c.what) || "[What happened, in a few sentences.]"}</p>
${contacts ? `<p>I tried to resolve this with the merchant:</p><ul>${contacts}</ul>` : ""}
<p>Please correct this error, credit ${esc(money(c.amount))} and any related fees or interest, and send me written confirmation. ${c.account === "credit" ? "This notice is sent under the Fair Credit Billing Act." : "This notice is sent under the Electronic Fund Transfer Act and Regulation E."}</p>
<p>Copies of receipts and messages are enclosed.</p>
${sign(me)}`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    list(caseData).filter(c => !c.resolvedOn).forEach(c => {
      const s = status(c), label = `${c.merchant} ${money(c.amount)}`;
      if (!c.noticeSentOn && s.noticeDue && s.noticeDue >= today) out.push({ id: `billing-notice-${c.id}`, type: "filing", kind: "billing-notice", title: `Billing dispute notice: ${label}`, due: s.noticeDue, rule: `60 days from the statement of ${c.statementOn} (${s.rule})`, steps: ["Send it in writing to the billing-error address, and keep proof of sending."], servedOn: c.statementOn, method: "mail", count: 1, done: false });
      if (s.resolveBy && s.resolveBy >= today) out.push({ id: `billing-resolve-${c.id}`, type: "watch", kind: "billing-resolve", title: `Issuer's answer due: ${label}`, due: s.resolveBy, rule: c.account === "credit" ? "Two billing cycles, no more than 90 days (Reg. Z § 1026.13)" : "45 days, longer for some transfers (Reg. E § 1005.11)", steps: ["If there's no answer, write again and ask for the documents it relied on."], servedOn: c.noticeSentOn, method: "", count: 1, done: false });
    });
    return out;
  }

  return { ACCOUNTS, REASONS, cents, money, list, find, add, update, remove, addContact, status, warnings, merchantHtml, noticeHtml, deadlineEntries };
});
