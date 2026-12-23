// Event ticket refund (#1061). When a concert, game or show is cancelled, postponed or moved, primary sellers and
// resale sites have refund policies (and some states have ticket refund laws), and a card dispute is possible.
// Keeps the event and order, what changed, the refund policy and its window, each request and answer, what was
// refunded and the card dispute; flags a closing refund window, credit offered instead of cash, fees kept, and the
// card dispute time limit; drafts a refund request, a card dispute letter and an attorney general complaint.
//
//   caseData.eventRefund = { event, venue, eventOn, seller, sellerKind, orderNumber, price, fees (cents), paidBy, change,
//     changedOn, newDate, policy, windowEnds, offered, refunded (cents), refundOn, requests: [{ id: R1, on, how, said }],
//     statementOn, disputeOn, state, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.EventRefund) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EventRefund = factory();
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

  const SELLERS = { primary: "Primary seller (Ticketmaster, AXS, the team…)", resale: "Resale site (StubHub, SeatGeek, Vivid…)", venue: "Box office", other: "Other" };
  const CHANGES = { cancelled: "Cancelled", postponed: "Postponed", moved: "Moved to another venue", lineup: "Headliner or lineup changed", other: "Other" };
  const PAID = { credit: "Credit card", debit: "Debit card", wallet: "PayPal or app", other: "Cash or other" };
  const OFFERED = { none: "Nothing yet", cash: "A refund to my card or account", credit: "A credit or voucher only", partial: "A partial refund", denied: "Refused" };
  const HOW = { email: "Email", form: "Web form", chat: "Chat", phone: "Phone", letter: "Letter" };
  const DISPUTE_DAYS = 60;
  const DATES = ["eventOn", "changedOn", "newDate", "windowEnds", "refundOn", "statementOn", "disputeOn"];
  const TEXT = ["event", "venue", "seller", "orderNumber", "policy"];
  const TAG = "event-refund";

  function read(caseData) {
    const t = caseData && caseData.eventRefund && typeof caseData.eventRefund === "object" ? caseData.eventRefund : {};
    const out = { sellerKind: SELLERS[t.sellerKind] ? t.sellerKind : "primary", change: CHANGES[t.change] ? t.change : "cancelled", paidBy: PAID[t.paidBy] ? t.paidBy : "credit",
      offered: OFFERED[t.offered] ? t.offered : "none", price: stored(t.price), fees: stored(t.fees), refunded: stored(t.refunded), state: str(t.state).toUpperCase().slice(0, 2),
      requests: (Array.isArray(t.requests) ? t.requests : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), how: HOW[x.how] ? x.how : "email", said: str(x.said) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.eventRefund = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["sellerKind", SELLERS], ["change", CHANGES], ["paidBy", PAID], ["offered", OFFERED]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of [...TEXT, ...DATES, "sellerKind", "change", "paidBy", "offered"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["price", "fees", "refunded"]) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addRequest(caseData, f = {}) {
    if (!str(f.said)) return { error: "Say what you asked for and what they answered." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    if (f.how && !HOW[f.how]) return { error: `how is one of ${Object.keys(HOW).join(", ")}.` };
    const t = read(caseData), x = { id: `R${t.requests.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, on: date(f.on), how: f.how || "email", said: str(f.said) };
    t.requests.push(x); t.requests.sort((a, b) => (a.on || "9999").localeCompare(b.on || "9999")); save(caseData, t); return { request: x };
  }
  function removeRequest(caseData, id) { const t = read(caseData), n = t.requests.length; t.requests = t.requests.filter(x => x.id !== id); if (n === t.requests.length) return { error: `No request ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData), paid = t.price + t.fees;
    return { paid, owed: Math.max(0, paid - t.refunded), feesKept: t.refunded && t.refunded < paid && t.refunded >= t.price ? paid - t.refunded : 0,
      disputeBy: t.paidBy === "credit" && t.statementOn ? addDays(t.statementOn, DISPUTE_DAYS) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const open = A.owed > 0 && t.offered !== "cash";
    if (t.windowEnds && open && t.windowEnds >= today && t.windowEnds <= addDays(today, 14)) out.push(`The refund window you entered closes ${t.windowEnds}. Ask for the refund in writing before then and keep the confirmation.`);
    else if (t.windowEnds && open && t.windowEnds < today) out.push(`The refund window you entered (${t.windowEnds}) has passed. Ask anyway, and look at a card dispute or a complaint if the event was cancelled.`);
    if (!t.windowEnds && (t.change === "postponed" || t.change === "moved")) out.push("For a postponed or moved event, many sellers allow refunds only for a set time after the announcement. Find the window in the email or the seller's policy and enter it.");
    if (t.change === "cancelled") out.push("For a cancelled event, sellers' policies generally promise a refund to the original payment, and some states require it. You don't usually have to accept a credit instead.");
    if (t.offered === "credit") out.push("They offered a credit or voucher. Before you accept, check the policy: accepting may give up the cash refund. Note any expiration date on the credit.");
    if (A.feesKept) out.push(`Fees of ${money(A.feesKept)} weren't refunded. For a cancelled event many policies and some state laws cover the fees too; ask for them.`);
    if (t.sellerKind === "resale") out.push("For resale tickets the refund comes from the resale site's guarantee, not the event organizer. Check its policy; for a cancelled event it usually refunds, sometimes as a credit unless you ask.");
    if (t.paidBy === "credit") {
      if (!t.statementOn) out.push("Paid by credit card: enter the date of the statement that showed the charge. A billing error dispute is generally due within 60 days of it; the card's own chargeback rules may allow longer for an event that hasn't happened yet, so ask the card company.");
      else if (A.disputeBy && !t.disputeOn && open) out.push(today > A.disputeBy ? `The 60-day billing dispute period ended ${A.disputeBy}. Ask the card company anyway; its chargeback rules may still allow a dispute.` : `If the seller won't refund, dispute the charge with your card by ${A.disputeBy} (60 days after the statement).`);
    } else if (t.paidBy === "debit") out.push("Paid by debit card: the credit card billing-dispute rules don't apply, but many banks still take disputes. Ask the bank soon.");
    out.push("Keep the order email, the change notice, the policy as it read then, and every answer.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const ev = t => `${esc(t.event) || "[event]"}${t.venue ? ` at ${esc(t.venue)}` : ""}${t.eventOn ? ` on ${longDate(t.eventOn)}` : ""}`;
  const changed = t => `${CHANGES[t.change].toLowerCase()}${t.changedOn ? ` (announced ${longDate(t.changedOn)})` : ""}${t.newDate ? `, new date ${longDate(t.newDate)}` : ""}`;
  function refundHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.seller) || "[seller]"}`) + p(`Re: Refund request, order ${esc(t.orderNumber) || "[order number]"}`)
      + p(`I bought tickets to ${ev(t)} for ${A.paid ? money(A.paid) : "[amount]"}${t.fees ? ` (${money(t.price)} plus ${money(t.fees)} in fees)` : ""}. The event was ${changed(t)}.`)
      + p(`I ask for a full refund of ${A.owed ? money(A.owed) : "the amount I paid"}, including fees, to my original payment method${t.offered === "credit" ? ", not a credit or voucher" : ""}.${t.policy ? ` Your policy says: "${esc(t.policy)}"` : ""}`)
      + p(`Please confirm the refund in writing by ${longDate(addDays(today, 14))}.`) + sign(name);
  }
  function disputeHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: [card issuer], billing disputes`) + p(`Re: Dispute of a charge from ${esc(t.seller) || "[seller]"}, order ${esc(t.orderNumber) || "[order number]"}${t.statementOn ? `, statement dated ${longDate(t.statementOn)}` : ""}`)
      + p(`I dispute the charge of ${A.paid ? money(A.paid) : "[amount]"} for tickets to ${ev(t)}. The event was ${changed(t)}, so I did not receive what I paid for.`)
      + (t.requests.length ? p("I asked the seller for a refund:") + `<ul>${t.requests.map(x => `<li>${x.on ? longDate(x.on) : "[date]"} (${HOW[x.how].toLowerCase()}): ${esc(x.said)}</li>`).join("")}</ul>` : p("I asked the seller for a refund and did not receive one."))
      + (t.refunded ? p(`They refunded ${money(t.refunded)}; ${money(A.owed)} is still owed.`) : "")
      + p(`Please remove the charge${A.owed !== A.paid ? ` of ${money(A.owed)}` : ""} and credit my account while you investigate.`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(name);
  }
  function complaintHtml(caseData) {
    const t = read(caseData), A = analysis(caseData);
    return `<h3>Attorney general consumer complaint: what happened</h3>`
      + p(`Business: ${esc(t.seller) || "[seller]"} (${SELLERS[t.sellerKind].replace(/ \(.*\)$/, "").toLowerCase()}). Order ${esc(t.orderNumber) || "[order number]"}.`)
      + p(`I paid ${A.paid ? money(A.paid) : "[amount]"} for tickets to ${ev(t)}. The event was ${changed(t)}. They offered: ${OFFERED[t.offered].toLowerCase()}.${t.refunded ? ` Refunded so far: ${money(t.refunded)}.` : ""}`)
      + (t.requests.length ? p(`I asked ${t.requests.length} time${t.requests.length === 1 ? "" : "s"}: ${t.requests.map(x => `${x.on || "[date]"}: ${esc(x.said)}`).join("; ")}.`) : "")
      + p(`<strong>What I want:</strong> a refund of ${A.owed ? money(A.owed) : "what I paid"}, including fees, to my original payment method.`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const base = { type: "deadline", kind: "event-refund", servedOn: "", method: "", count: 1, done: false };
    const open = A.owed > 0 && t.offered !== "cash";
    if (t.windowEnds && open) out.push({ ...base, id: "evt-window", title: `Refund window closes: ${t.event || "event tickets"}`, due: t.windowEnds, rule: "The seller's refund window you entered", steps: ["Ask for the refund in writing and keep the confirmation."], servedOn: t.changedOn });
    if (A.disputeBy && !t.disputeOn && open) out.push({ ...base, id: "evt-dispute", title: `Card dispute due: ${t.event || "event tickets"}`, due: A.disputeBy, rule: "60 days after the statement showing the charge (Fair Credit Billing Act)", steps: ["Send the dispute letter to the card company's billing-error address."], servedOn: t.statementOn });
    return out;
  }

  return { SELLERS, CHANGES, PAID, OFFERED, HOW, TAG, read, set, addRequest, removeRequest, attachDocs, analysis, warnings, refundHtml, disputeHtml, complaintHtml, deadlineEntries, money };
});
