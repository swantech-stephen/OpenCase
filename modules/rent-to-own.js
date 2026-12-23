// Rent-to-own agreement (#1032): rent-to-own stores lease furniture, appliances and electronics at prices that often
// total two or three times retail, and state rent-to-own laws require disclosures (cash price, total cost, number of
// payments, how the early purchase option works) and limit fees and repossession tactics. Keeps the agreement (store,
// items, start, payment and how often, number of payments, cash price, the disclosures seen, the reinstatement days
// in the agreement, a missed payment), each payment P1.. with any fee, each contact C1.. about missed payments, and
// documents (exhibits). Flags missing disclosures, a total above twice the cash price, high late fees, the
// reinstatement window after a missed payment and threats or entry to take the items. Drafts an early purchase
// request, a fee dispute and an attorney general complaint.
//
//   caseData.rentToOwn = { store, items, startOn, payment, frequency, count, cashPrice, shown: { cash, total, count, epo },
//     reinstateDays, missedOn, payments: [{ id, date, amount, fee }], contacts: [{ id, date, kind, note }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.RentToOwn) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RentToOwn = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const whole = v => { const n = Math.round(Number(String(v == null ? "" : v).replace(/[^\d.]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };
  const yes = v => v === true || v === "true" || v === "yes";

  const FREQUENCY = { weekly: "Weekly", biweekly: "Every two weeks", monthly: "Monthly" };
  const CONTACTS = { call: "Call or text", visit: "Visit", letter: "Letter", threat: "Threat (arrest, police, credit)", entry: "Came in or took items without OK" };
  const DISCLOSURES = { cash: "Cash price", total: "Total cost to own", count: "Number and amount of payments", epo: "How the early purchase price is figured" };
  const TAG = "rent-to-own";
  const FEE_SHARE = 0.1;

  function read(caseData) {
    const t = caseData && caseData.rentToOwn && typeof caseData.rentToOwn === "object" ? caseData.rentToOwn : {}, shown = t.shown && typeof t.shown === "object" ? t.shown : {};
    return { store: str(t.store), items: str(t.items), startOn: date(t.startOn), payment: stored(t.payment), frequency: FREQUENCY[t.frequency] ? t.frequency : "weekly",
      count: whole(t.count), cashPrice: stored(t.cashPrice), shown: Object.fromEntries(Object.keys(DISCLOSURES).map(k => [k, shown[k] === true])),
      reinstateDays: whole(t.reinstateDays), missedOn: date(t.missedOn),
      payments: (Array.isArray(t.payments) ? t.payments : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), amount: stored(x.amount), fee: stored(x.fee) })),
      contacts: (Array.isArray(t.contacts) ? t.contacts : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), kind: CONTACTS[x.kind] ? x.kind : "call", note: str(x.note) })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.rentToOwn = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of ["startOn", "missedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("frequency" in f && str(f.frequency) && !FREQUENCY[f.frequency]) return { error: `frequency is one of ${Object.keys(FREQUENCY).join(", ")}.` };
    for (const k of ["store", "items", "startOn", "missedOn"]) if (k in f) t[k] = str(f[k]);
    if ("frequency" in f) t.frequency = str(f.frequency) || "weekly";
    for (const k of ["payment", "cashPrice"]) if (k in f) t[k] = dollars(f[k]);
    for (const k of ["count", "reinstateDays"]) if (k in f) t[k] = whole(f[k]);
    for (const k of Object.keys(DISCLOSURES)) if (k in (f.shown || {})) t.shown[k] = yes(f.shown[k]);
    return { record: save(caseData, t) };
  }
  function addPayment(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (!dollars(f.amount) && !dollars(f.fee)) return { error: "Enter the amount paid or the fee charged." };
    const t = read(caseData), x = { id: nextId(t.payments, "P"), date: str(f.date), amount: dollars(f.amount), fee: dollars(f.fee) };
    t.payments.push(x); save(caseData, t); return { item: x };
  }
  function addContact(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (str(f.kind) && !CONTACTS[f.kind]) return { error: `kind is one of ${Object.keys(CONTACTS).join(", ")}.` };
    const t = read(caseData), x = { id: nextId(t.contacts, "C"), date: str(f.date), kind: str(f.kind) || "call", note: str(f.note) };
    t.contacts.push(x); save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.payments.length + t.contacts.length;
    t.payments = t.payments.filter(y => y.id !== id); t.contacts = t.contacts.filter(y => y.id !== id);
    if (t.payments.length + t.contacts.length === n) return { error: `No payment or contact ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), total = t.payment * t.count;
    const paid = t.payments.reduce((s, x) => s + x.amount, 0), fees = t.payments.reduce((s, x) => s + x.fee, 0);
    const made = t.payment ? Math.min(t.count || Infinity, Math.floor(paid / t.payment)) : 0;
    const reinstateBy = t.missedOn && t.reinstateDays ? addDays(t.missedOn, t.reinstateDays) : "";
    return { total, paid, fees, made, left: t.count ? Math.max(0, t.count - made) : 0, leftCost: t.count ? Math.max(0, total - paid) : 0,
      ratio: t.cashPrice && total ? Math.round((total / t.cashPrice) * 100) / 100 : 0,
      missing: Object.keys(DISCLOSURES).filter(k => !t.shown[k]), highFees: t.payment ? t.payments.filter(x => x.fee > Math.max(500, Math.round(t.payment * FEE_SHARE))).map(x => x.id) : [],
      reinstateBy, reinstateOpen: !!reinstateBy && today <= reinstateBy, pressure: t.contacts.filter(x => x.kind === "threat" || x.kind === "entry").map(x => x.id) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.store || !t.payment || !t.count) out.push("Enter the store, the payment, how often and how many payments the agreement has, and the cash price on the tag or agreement.");
    if (A.missing.length && t.store) out.push(`The agreement didn't show: ${A.missing.map(k => DISCLOSURES[k].toLowerCase()).join("; ")}. Most state rent-to-own laws require these in writing.`);
    if (A.ratio >= 2) out.push(`Owning it this way costs ${money(A.total)}, ${A.ratio} times the ${money(t.cashPrice)} cash price. Some states cap the total; ask for the early purchase price, which is often much less than the payments left.`);
    if (A.highFees.length) out.push(`${A.highFees.join(", ")}: fees above what many states allow (often a few dollars or about 10% of a payment). Ask for them back.`);
    if (A.reinstateOpen) out.push(`You missed a payment on ${longDate(t.missedOn)}. Under the agreement you can usually reinstate by ${longDate(A.reinstateBy)} by paying what's past due, without losing what you've paid toward ownership.`);
    else if (t.missedOn && !t.reinstateDays) out.push("After a missed payment, most states let you reinstate within a set number of days (and longer if you return the items). Find the number in the agreement and enter it.");
    if (A.pressure.length) out.push(`${A.pressure.join(", ")}: threats or entering your home to take items. Rent-to-own stores generally can't threaten arrest or come in without your OK; write down who, when and what was said.`);
    if (A.leftCost) out.push(`${A.left} payment${A.left === 1 ? "" : "s"} left, ${money(A.leftCost)}. You can also return the items to end the agreement without owing future payments.`);
    out.push("Rent-to-own rules vary by state; the attorney general's consumer office takes complaints.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, agreement number]")}`);
  const head = (t, today, to, re) => p(longDate(today)) + p(`To: ${to}`) + p(`Re: ${re}${t.items ? ` (${esc(t.items)})` : ""}${t.startOn ? `, agreement of ${longDate(t.startOn)}` : ""}`);

  function epoHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return head(t, today, esc(t.store) || "[store]", "Early purchase price")
      + p(`I have paid ${money(A.paid)} so far${A.made ? ` (${A.made} payment${A.made === 1 ? "" : "s"})` : ""}. Please tell me in writing the early purchase price to own the items today, how it was figured under the agreement, and any fees included.`)
      + p("Please also send a copy of my agreement and a payment history.") + sign(name);
  }
  function feeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = t.payments.filter(x => x.fee && (A.highFees.includes(x.id) || !A.highFees.length));
    return head(t, today, esc(t.store) || "[store]", "Dispute of fees")
      + p("I dispute these fees:") + ul(list.length ? list.map(x => `${longDate(x.date)}: ${money(x.fee)}`) : ["[fee and date]"])
      + p(`They are more than the agreement or state law allows for a ${money(t.payment)} ${esc(FREQUENCY[t.frequency].toLowerCase())} payment. Please refund or credit them and send me an updated payment history.`) + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), issues = [];
    if (A.missing.length) issues.push(`the agreement did not show ${A.missing.map(k => DISCLOSURES[k].toLowerCase()).join("; ")}`);
    if (A.ratio >= 2) issues.push(`a total cost of ${money(A.total)}, ${A.ratio} times the ${money(t.cashPrice)} cash price`);
    if (A.highFees.length) issues.push(`fees of ${money(t.payments.filter(x => A.highFees.includes(x.id)).reduce((s, x) => s + x.fee, 0))} above common limits`);
    for (const c of t.contacts.filter(x => A.pressure.includes(x.id))) issues.push(`${longDate(c.date)}: ${esc(CONTACTS[c.kind].toLowerCase())}${c.note ? `: ${esc(c.note)}` : ""}`);
    return head(t, today, "State Attorney General, consumer protection", `${esc(t.store) || "[store]"}: rent-to-own agreement`)
      + p("The problems:") + ul(issues.length ? issues : ["[what went wrong]"]) + p("I ask your office to look into this.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return A.reinstateOpen ? [{ id: "rto-reinstate", type: "deadline", kind: "rent-to-own", title: `Reinstate rent-to-own agreement${t.store ? ` with ${t.store}` : ""}`, due: A.reinstateBy,
      rule: `${t.reinstateDays} days after the missed payment (agreement)`, steps: ["Pay what's past due, or return the items and ask about reinstating later."], servedOn: t.missedOn, method: "", count: 1, done: false }] : [];
  }

  return { FREQUENCY, CONTACTS, DISCLOSURES, TAG, read, set, addPayment, addContact, remove, attachDocs, analysis, warnings, epoHtml, feeHtml, complaintHtml, deadlineEntries, money };
});
