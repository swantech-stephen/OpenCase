// Chargebacks against your business (#1088). When a customer disputes a card or app payment, the processor (Stripe,
// Square, PayPal, a bank's merchant services) gives the business a short window, set in the dispute notice, to send
// evidence. Keeps each dispute (customer, amount, reason, respond-by date, delivery and refund facts, the exhibits
// chosen as evidence), suggests which kinds of evidence answer each reason and which case exhibits look like them,
// and drafts a rebuttal laid out the way processors read them: summary, timeline, evidence list.
//
//   caseData.merchantChargebacks = { business, processor, disputes: [{ id: D1, customer, amount (cents), chargedOn,
//     notifiedOn, respondBy, reason, product, deliveredOn, tracking, refundPolicy, contacted, status, outcome, evidence: [uid] }] }
//
// Pure logic with no DOM code, shared by the browser (window.MerchantChargeback) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MerchantChargeback = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const nextId = list => `D${list.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;

  // What each reason is really asking, and the evidence that answers it (with words that find matching exhibits)
  const REASONS = {
    "not-received": { label: "Not received", claim: "the customer says they never got what they paid for",
      evidence: [["Proof of delivery: tracking with the delivery address, a signature or a delivery photo", ["tracking", "delivery", "delivered", "shipping", "ups", "fedex", "usps", "signature"]], ["The order or invoice with the shipping address", ["invoice", "order", "receipt"]], ["Messages where the customer mentions having it or using it", ["message", "email", "text", "chat"]]] },
    "not-as-described": { label: "Not as described or defective", claim: "the customer says what they got was different from what was described, or broken",
      evidence: [["The listing, quote or description they saw when they bought", ["listing", "description", "quote", "estimate", "ad", "screenshot", "website"]], ["Photos of what was delivered or the finished work", ["photo", "picture", "image", "jpg", "png"]], ["Your return or refund policy and that they agreed to it", ["policy", "terms", "agreement", "contract"]], ["Messages showing whether they asked for a return or fix", ["message", "email", "text", "chat"]]] },
    fraud: { label: "Fraud or not authorized", claim: "the cardholder says they didn't make or allow the purchase",
      evidence: [["The order with the billing and shipping address matching the cardholder", ["invoice", "order", "receipt"]], ["Address and security-code check results (AVS, CVV) from the processor", ["avs", "cvv", "processor", "stripe", "square", "paypal", "payment"]], ["Past orders from the same customer that weren't disputed", ["order", "history", "invoice"]], ["Messages, sign-ins or a signed contract showing the cardholder dealt with you", ["message", "email", "contract", "signed", "login"]]] },
    cancelled: { label: "Cancelled subscription or order", claim: "the customer says they cancelled before being charged",
      evidence: [["Your cancellation policy and that they agreed to it", ["policy", "terms", "agreement", "contract"]], ["Records showing whether and when they cancelled", ["cancel", "account", "log"]], ["Proof they used the service after the date they say they cancelled", ["usage", "log", "login", "delivery"]]] },
    duplicate: { label: "Duplicate charge", claim: "the customer says they were charged twice for the same thing",
      evidence: [["Both charges and what each one was for (separate orders or invoices)", ["invoice", "order", "receipt", "statement"]], ["Proof a duplicate was already refunded, if it was", ["refund", "credit"]]] },
    "credit-not-processed": { label: "Refund not given", claim: "the customer says they were promised a refund that never came",
      evidence: [["Your refund policy and that they agreed to it", ["policy", "terms", "agreement", "contract"]], ["Proof the refund was issued, or why none is owed (item not returned, outside the window)", ["refund", "return", "credit"]], ["Messages about the return or refund", ["message", "email", "text", "chat"]]] },
    other: { label: "Other", claim: "the customer disputes the charge",
      evidence: [["The invoice or receipt", ["invoice", "receipt", "order"]], ["Proof you delivered the goods or did the work", ["delivery", "photo", "tracking", "completed"]], ["Messages with the customer", ["message", "email", "text", "chat"]]] }
  };
  const STATUS = { open: "Open", responded: "Evidence sent", won: "Won", lost: "Lost", accepted: "Accepted (refunded)" };
  const TAG = "chargeback";

  function readDispute(x) {
    return { id: str(x.id), customer: str(x.customer), amount: stored(x.amount), chargedOn: date(x.chargedOn), notifiedOn: date(x.notifiedOn), respondBy: date(x.respondBy),
      reason: REASONS[x.reason] ? x.reason : "other", product: str(x.product), deliveredOn: date(x.deliveredOn), tracking: str(x.tracking), refundPolicy: str(x.refundPolicy),
      contacted: str(x.contacted), status: STATUS[x.status] ? x.status : "open", outcome: str(x.outcome), evidence: uids(x.evidence) };
  }
  function read(caseData) {
    const t = caseData && caseData.merchantChargebacks && typeof caseData.merchantChargebacks === "object" ? caseData.merchantChargebacks : {};
    return { business: str(t.business), processor: str(t.processor), disputes: (Array.isArray(t.disputes) ? t.disputes : []).filter(x => x && x.id).map(readDispute) };
  }
  const save = (caseData, t) => { caseData.merchantChargebacks = t; return t; };
  const DATES = ["chargedOn", "notifiedOn", "respondBy", "deliveredOn"];
  const TEXT = ["customer", "product", "tracking", "refundPolicy", "contacted", "outcome"];
  const check = f => {
    const bd = DATES.find(k => k in f && str(f[k]) && !ISO.test(str(f[k]))); if (bd) return `${bd} should be YYYY-MM-DD.`;
    if ("reason" in f && !REASONS[f.reason]) return `reason is one of ${Object.keys(REASONS).join(", ")}.`;
    if ("status" in f && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    return "";
  };

  function set(caseData, f = {}) { const t = read(caseData); for (const k of ["business", "processor"]) if (k in f) t[k] = str(f[k]); return { record: save(caseData, t) }; }
  function addDispute(caseData, f = {}) {
    const e = check(f); if (e) return { error: e };
    if (!str(f.customer) && !f.amount) return { error: "Enter the customer or the amount disputed." };
    const t = read(caseData), x = readDispute({ ...f, id: nextId(t.disputes), amount: dollars(f.amount) });
    t.disputes.push(x); save(caseData, t); return { dispute: x };
  }
  function updateDispute(caseData, id, f = {}) {
    const t = read(caseData), x = t.disputes.find(y => y.id === id); if (!x) return { error: `No dispute ${id}.` };
    const e = check(f); if (e) return { error: e };
    for (const k of [...DATES, ...TEXT, "reason", "status"]) if (k in f) x[k] = str(f[k]);
    if ("amount" in f) x.amount = dollars(f.amount);
    if ("evidence" in f) x.evidence = uids(f.evidence);
    save(caseData, t); return { dispute: x };
  }
  function toggleEvidence(caseData, id, uid, on) {
    const t = read(caseData), x = t.disputes.find(y => y.id === id); if (!x) return { error: `No dispute ${id}.` };
    x.evidence = on ? uids([...x.evidence, uid]) : x.evidence.filter(u => u !== str(uid)); save(caseData, t); return { dispute: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.disputes.length; t.disputes = t.disputes.filter(x => x.id !== id);
    if (n === t.disputes.length) return { error: `No dispute ${id}.` }; save(caseData, t); return { removed: id };
  }

  /** For a dispute, the evidence its reason calls for and, for each, case exhibits ({uid, title}) whose title or tags match */
  function suggestEvidence(caseData, id, exhibits = []) {
    const x = read(caseData).disputes.find(y => y.id === id); if (!x) return { error: `No dispute ${id}.` };
    const hay = e => `${str(e.title)} ${(e.tags || []).join(" ")}`.toLowerCase();
    return { reason: x.reason, needs: REASONS[x.reason].evidence.map(([what, words]) => ({ what, have: exhibits.filter(e => words.some(w => new RegExp(`\\b${w}`).test(hay(e)))).map(e => e.uid) })) };
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), open = t.disputes.filter(x => x.status === "open");
    return { open: open.length, atStake: open.reduce((s, x) => s + x.amount, 0), overdue: open.filter(x => x.respondBy && x.respondBy < today).map(x => x.id),
      soon: open.filter(x => x.respondBy && x.respondBy >= today && daysBetween(today, x.respondBy) <= 3).map(x => x.id),
      won: t.disputes.filter(x => x.status === "won").reduce((s, x) => s + x.amount, 0), lost: t.disputes.filter(x => x.status === "lost").reduce((s, x) => s + x.amount, 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.disputes.length) out.push("Add the dispute from the processor's notice: the customer, the amount, the reason and the respond-by date.");
    for (const x of t.disputes.filter(y => y.status === "open")) {
      const who = x.customer || x.id;
      if (!x.respondBy) out.push(`${who}: enter the respond-by date from the processor's notice. Processors don't accept late evidence, and many give only 7 to 21 days.`);
      else if (x.respondBy < today) out.push(`${who}: the respond-by date (${x.respondBy}) has passed. Check the processor's dashboard; the dispute may already be decided.`);
      else if (daysBetween(today, x.respondBy) <= 3) out.push(`${who}: evidence is due ${x.respondBy}. Submit through the processor's dashboard, not by email to the customer.`);
      if (!x.evidence.length) out.push(`${who}: no evidence picked yet. Pick exhibits that answer "${REASONS[x.reason].label.toLowerCase()}".`);
      if (x.reason === "not-received" && !x.tracking && !x.deliveredOn) out.push(`${who}: for "not received", proof of delivery decides most disputes. Add the tracking number or the delivery date.`);
      if (x.reason === "fraud") out.push(`${who}: for fraud disputes, matching billing address and security-code results and past undisputed orders from the same customer carry the most weight.`);
    }
    if (t.disputes.some(x => x.status === "open")) out.push("Keep the response short and factual. Label every exhibit and say what each one shows. Don't add new charges or contact the customer's bank yourself.");
    out.push("If the customer was right, accepting the dispute (or refunding) can cost less than the dispute fee and a loss on your record.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  function rebuttalHtml(caseData, id, { today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), x = t.disputes.find(y => y.id === id); if (!x) return "";
    const R = REASONS[x.reason], timeline = [[x.chargedOn, `Customer charged ${x.amount ? money(x.amount) : ""}${x.product ? ` for ${esc(x.product)}` : ""}`], [x.deliveredOn, `Delivered${x.tracking ? ` (tracking ${esc(x.tracking)})` : ""}`], [x.notifiedOn, "Dispute opened"]].filter(r => r[0]).sort((a, b) => a[0].localeCompare(b[0]));
    return `<h3>Response to dispute${x.customer ? `: ${esc(x.customer)}` : ""}</h3>`
      + p(`${longDate(today)}. Merchant: ${esc(t.business) || "[business name]"}${t.processor ? `. Processor: ${esc(t.processor)}` : ""}. Amount: ${x.amount ? money(x.amount) : "[amount]"}. Reason given: ${esc(R.label)}.`)
      + `<h4>Summary</h4>` + p(`The dispute says ${R.claim}. ${x.reason === "not-received" ? `The order was delivered${x.deliveredOn ? ` on ${longDate(x.deliveredOn)}` : ""}${x.tracking ? `, tracking ${esc(x.tracking)}` : ""}.` : x.reason === "fraud" ? "The purchase was made by the cardholder, as the records below show." : x.reason === "cancelled" ? "The charge was made under the terms the customer agreed to, before any cancellation took effect." : x.reason === "duplicate" ? "Each charge was for a separate order." : x.reason === "credit-not-processed" ? "No refund is owed under the policy the customer agreed to, or it was already issued." : x.reason === "not-as-described" ? "What was delivered matches what was described." : "The charge was valid."} [Add one or two sentences in your own words.]`)
      + (x.refundPolicy ? p(`Refund policy: ${esc(x.refundPolicy)}`) : "")
      + (x.contacted ? p(`Contact with the customer: ${esc(x.contacted)}`) : "")
      + (timeline.length ? `<h4>Timeline</h4><ul>${timeline.map(([d, s]) => `<li>${longDate(d)}: ${s}</li>`).join("")}</ul>` : "")
      + `<h4>Evidence</h4>` + (x.evidence.length ? `<ol>${x.evidence.map(u => `<li>${esc(label(u))}: [what it shows]</li>`).join("")}</ol>` : p("[List each exhibit and what it shows.]"))
      + p("We ask that the dispute be decided in the merchant's favor.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return read(caseData).disputes.filter(x => x.status === "open" && x.respondBy && x.respondBy >= today).map(x => ({ type: "deadline", kind: "chargeback", servedOn: x.notifiedOn, method: "", count: 1, done: false,
      id: `cb-respond-${x.id}`, title: `Chargeback evidence due${x.customer ? ` (${x.customer})` : ""}`, due: x.respondBy, rule: "Respond-by date in the processor's dispute notice", steps: ["Pick the exhibits, draft the response, and submit it in the processor's dashboard."] }));
  }

  return { REASONS, STATUS, TAG, read, set, addDispute, updateDispute, toggleEvidence, remove, suggestEvidence, analysis, warnings, rebuttalHtml, deadlineEntries, money };
});
