// Phone, internet or cable bill dispute (#1001): a promo price that ended early or was never applied, fees for
// equipment that was returned, charges after cancelling, and outages billed in full. Keeps the price promised and where
// it came from, each bill B1.. by month, equipment Q1.. with return date, tracking and any fee charged, outages O1..,
// calls and chats C1.. with the rep and reference number, the dispute date, documents (exhibits), and works out the
// overcharge. Drafts a dispute letter to the provider, a complaint for the FCC or the state utility commission, and a
// card dispute (60 days from the statement under the Fair Credit Billing Act, 15 U.S.C. § 1666).
//
//   caseData.telecomBill = { provider, account, service, promised, promiseSource, promisedUntil, canceledOn, payment,
//     disputedOn, bills: [{ id, month, billed, statementOn }], equipment: [{ id, what, returnedOn, tracking, fee }],
//     outages: [{ id, from, to, credited }], calls: [{ id, date, rep, ref, said }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.TelecomBill) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TelecomBill = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH = /^\d{4}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  const SERVICES = { internet: "Internet", mobile: "Cell phone", home: "Home phone", tv: "Cable or satellite TV", bundle: "Bundle" };
  const SOURCES = { ad: "Ad or website", chat: "Online chat", call: "Phone call", store: "In a store", contract: "Written contract or order", email: "Email" };
  const PAYMENTS = { credit: "Credit card", debit: "Debit card or bank", other: "Check or other" };
  const CARD_DAYS = 60;
  const TEXT = ["provider", "account"];
  const DATES = ["promisedUntil", "canceledOn", "disputedOn"];
  const TAG = "telecom-bill";

  function read(caseData) {
    const t = caseData && caseData.telecomBill && typeof caseData.telecomBill === "object" ? caseData.telecomBill : {};
    const arr = k => (Array.isArray(t[k]) ? t[k] : []).filter(x => x && x.id);
    const out = { service: SERVICES[t.service] ? t.service : "internet", promiseSource: SOURCES[t.promiseSource] ? t.promiseSource : "", payment: PAYMENTS[t.payment] ? t.payment : "credit", promised: stored(t.promised),
      bills: arr("bills").map(x => ({ id: str(x.id), month: MONTH.test(str(x.month)) ? str(x.month) : "", billed: stored(x.billed), statementOn: date(x.statementOn) })),
      equipment: arr("equipment").map(x => ({ id: str(x.id), what: str(x.what), returnedOn: date(x.returnedOn), tracking: str(x.tracking), fee: stored(x.fee) })),
      outages: arr("outages").map(x => ({ id: str(x.id), from: date(x.from), to: date(x.to), credited: x.credited === true })),
      calls: arr("calls").map(x => ({ id: str(x.id), date: date(x.date), rep: str(x.rep), ref: str(x.ref), said: str(x.said) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.telecomBill = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["service", SERVICES], ["promiseSource", SOURCES], ["payment", PAYMENTS]]) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    for (const k of [...TEXT, ...DATES, "service", "promiseSource", "payment"]) if (k in f) t[k] = str(f[k]);
    if ("promised" in f) t.promised = dollars(f.promised);
    return { record: save(caseData, t) };
  }
  function addBill(caseData, f = {}) {
    if (!MONTH.test(str(f.month))) return { error: "month should be YYYY-MM." };
    if (str(f.statementOn) && !ISO.test(str(f.statementOn))) return { error: "statementOn should be YYYY-MM-DD." };
    const billed = dollars(f.billed); if (!billed) return { error: "Enter the amount billed." };
    const t = read(caseData);
    if (t.bills.some(x => x.month === str(f.month))) return { error: `There is already a bill for ${str(f.month)}.` };
    const x = { id: nextId(t.bills, "B"), month: str(f.month), billed, statementOn: str(f.statementOn) };
    t.bills.push(x); t.bills.sort((a, b) => a.month.localeCompare(b.month)); save(caseData, t); return { item: x };
  }
  function addEquipment(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what equipment it is." };
    if (str(f.returnedOn) && !ISO.test(str(f.returnedOn))) return { error: "returnedOn should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: nextId(t.equipment, "Q"), what: str(f.what), returnedOn: str(f.returnedOn), tracking: str(f.tracking), fee: dollars(f.fee) };
    t.equipment.push(x); save(caseData, t); return { item: x };
  }
  function addOutage(caseData, f = {}) {
    if (!ISO.test(str(f.from))) return { error: "from should be YYYY-MM-DD." };
    const to = str(f.to) || str(f.from); if (!ISO.test(to) || to < str(f.from)) return { error: "to should be a YYYY-MM-DD date on or after from." };
    const t = read(caseData), x = { id: nextId(t.outages, "O"), from: str(f.from), to, credited: f.credited === true };
    t.outages.push(x); t.outages.sort((a, b) => a.from.localeCompare(b.from)); save(caseData, t); return { item: x };
  }
  function addCall(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (!str(f.said)) return { error: "Note what they said or promised." };
    const t = read(caseData), x = { id: nextId(t.calls, "C"), date: str(f.date), rep: str(f.rep), ref: str(f.ref), said: str(f.said) };
    t.calls.push(x); t.calls.sort((a, b) => a.date.localeCompare(b.date)); save(caseData, t); return { item: x };
  }
  function markCredited(caseData, id) { const t = read(caseData), x = t.outages.find(y => y.id === id); if (!x) return { error: `No outage ${id}.` }; x.credited = true; save(caseData, t); return { item: x }; }
  function remove(caseData, id) {
    const key = { B: "bills", Q: "equipment", O: "outages", C: "calls" }[str(id)[0]], t = read(caseData);
    if (!key) return { error: `No item ${id}.` };
    const n = t[key].length; t[key] = t[key].filter(x => x.id !== id); if (n === t[key].length) return { error: `No item ${id}.` };
    save(caseData, t); return { removed: id };
  }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), canceledMonth = t.canceledOn.slice(0, 7), untilMonth = t.promisedUntil.slice(0, 7);
    const lines = t.bills.map(x => {
      if (canceledMonth && x.month > canceledMonth) return { id: x.id, month: x.month, over: x.billed, why: "after cancelling" };
      if (t.promised && (!untilMonth || x.month <= untilMonth) && x.billed > t.promised) return { id: x.id, month: x.month, over: x.billed - t.promised, why: "above the promised price" };
      return { id: x.id, month: x.month, over: 0, why: "" };
    }).filter(x => x.over);
    const fees = t.equipment.filter(x => x.returnedOn && x.fee).map(x => ({ id: x.id, over: x.fee }));
    const outageDays = t.outages.filter(x => !x.credited).reduce((s, x) => s + daysBetween(x.from, x.to) + 1, 0);
    const outageCredit = t.promised ? Math.round(t.promised * outageDays / 30) : 0;
    const total = lines.reduce((s, x) => s + x.over, 0) + fees.reduce((s, x) => s + x.over, 0) + outageCredit;
    const flagged = new Set(lines.map(x => x.id));
    const windows = t.bills.filter(x => flagged.has(x.id) && x.statementOn).map(x => ({ id: x.id, closes: addDays(x.statementOn, CARD_DAYS) })).filter(x => x.closes >= today).sort((a, b) => a.closes.localeCompare(b.closes));
    return { lines, fees, outageDays, outageCredit, total, cardWindow: windows[0] || null, replyDue: t.disputedOn ? addDays(t.disputedOn, 30) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.promised) out.push("Enter the monthly price you were promised and where it came from; save the ad, the chat transcript, the order confirmation or notes from the call (date, rep, reference number).");
    if (A.lines.length) out.push(`Overcharged ${money(A.lines.reduce((s, x) => s + x.over, 0))} on ${A.lines.length} bill${A.lines.length === 1 ? "" : "s"} (${A.lines.map(x => `${x.month} ${x.why}`).join("; ")}).`);
    if (A.fees.length) out.push(`Equipment fees of ${money(A.fees.reduce((s, x) => s + x.over, 0))} were charged for equipment you returned (${A.fees.map(x => x.id).join(", ")}). Keep the return receipt and tracking number.`);
    if (A.outageDays) out.push(`${A.outageDays} day${A.outageDays === 1 ? "" : "s"} of outage without a credit${A.outageCredit ? `, about ${money(A.outageCredit)} at your monthly price (an estimate)` : ""}. Many providers credit outages only if you ask.`);
    if (A.total) out.push(`Total to ask back: about ${money(A.total)}.`);
    if (A.cardWindow && t.payment !== "other") out.push(`If you paid by ${t.payment === "credit" ? "credit card" : "debit card"}, you can dispute the charge with your bank; for the ${A.cardWindow.id} statement the 60-day window closes ${A.cardWindow.closes}. Send it in writing.`);
    if (!t.disputedOn && (A.total || A.lines.length)) out.push("Dispute it with the provider in writing first and ask for a written answer; ask for a supervisor or the retention department if the first rep can't fix it.");
    if (A.replyDue && today > A.replyDue) out.push(`No fix ${daysBetween(t.disputedOn, today)} days after your dispute: file a complaint with the FCC (fcc.gov/complaints) and your state utility commission or attorney general; providers must answer FCC complaints, usually within 30 days.`);
    out.push("Pay the amount you don't dispute on time so service isn't cut off and it doesn't go to collections; a past-due telecom bill can be reported to credit bureaus. Read the contract for an arbitration clause; small claims court is often still allowed.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (name, t) => p(`${esc(name) || "[your name]"}${t.account ? `<br>Account ${esc(t.account)}` : ""}<br>${esc("[address, phone, email]")}`);
  function items(t, A) {
    return [...A.lines.map(x => `${x.month} bill: ${money(x.over)} ${x.why}`),
      ...A.fees.map(x => { const q = t.equipment.find(y => y.id === x.id); return `${money(x.over)} fee for ${q.what}, returned ${longDate(q.returnedOn)}${q.tracking ? ` (tracking ${q.tracking})` : ""}`; }),
      ...(A.outageDays ? [`${A.outageDays} day${A.outageDays === 1 ? "" : "s"} without service (${t.outages.filter(x => !x.credited).map(x => x.from === x.to ? x.from : `${x.from} to ${x.to}`).join(", ")})${A.outageCredit ? `: ${money(A.outageCredit)} credit` : ""}`] : [])];
  }
  function promiseLine(t) { return t.promised ? p(`I was promised ${money(t.promised)} a month${t.promiseSource ? ` (${esc(SOURCES[t.promiseSource].toLowerCase())})` : ""}${t.promisedUntil ? ` through ${longDate(t.promisedUntil)}` : ""}.`) : ""; }
  function disputeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = items(t, A);
    return p(longDate(today)) + p(`To: ${esc(t.provider) || "[provider]"}, Billing Disputes`) + p(`Re: Billing dispute, account ${esc(t.account) || "[number]"}`)
      + promiseLine(t) + (t.canceledOn ? p(`I cancelled service on ${longDate(t.canceledOn)}.`) : "")
      + p("I dispute these charges:") + `<ul>${(list.length ? list : ["[charge, date, amount]"]).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`
      + (t.calls.length ? p("I raised this before:") + `<ul>${t.calls.map(x => `<li>${esc(longDate(x.date))}${x.rep ? `, ${esc(x.rep)}` : ""}${x.ref ? `, reference ${esc(x.ref)}` : ""}: ${esc(x.said)}</li>`).join("")}</ul>` : "")
      + p(`Please credit${A.total ? ` ${money(A.total)}` : " these amounts"} to my account${t.canceledOn ? " or refund it" : ""}, correct the price going forward, and confirm in writing within 30 days. Please don't report the disputed amount as late or send it to collections while it is in dispute.`)
      + sign(name, t);
  }
  function fccHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = items(t, A);
    return p("<strong>Complaint summary for the FCC (fcc.gov/complaints) or the state utility commission</strong>")
      + `<ul><li>Provider: ${esc(t.provider) || "[provider]"}</li><li>Service: ${esc(SERVICES[t.service])}</li><li>Account: ${esc(t.account) || "[number]"}</li>${t.disputedOn ? `<li>Disputed with the provider: ${esc(longDate(t.disputedOn))}</li>` : ""}<li>Amount in dispute: ${A.total ? money(A.total) : "[amount]"}</li></ul>`
      + promiseLine(t) + `<ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`
      + p(`I asked ${esc(t.provider) || "the provider"} to fix this${t.calls.length ? ` ${t.calls.length} time${t.calls.length === 1 ? "" : "s"}` : ""} and it has not. I ask for a credit or refund of the overcharges and the promised price going forward.`)
      + p(`${esc(name) || "[your name]"}, ${longDate(today)}`);
  }
  function cardHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = items(t, A);
    return p(longDate(today)) + p("To: [card issuer or bank], Billing Error Department, [address from your statement]") + p("Re: Billing error notice, card ending [last 4 digits]")
      + p(`I dispute charges from ${esc(t.provider) || "[provider]"} on my statement${A.cardWindow ? ` dated ${longDate(t.bills.find(x => x.id === A.cardWindow.id).statementOn)}` : ""}:`)
      + `<ul>${(list.length ? list : ["[charge, date, amount]"]).map(x => `<li>${esc(x)}</li>`).join("")}</ul>`
      + p(`The provider charged more than the agreed price${t.canceledOn ? " and charged after I cancelled" : ""}. I asked the provider to correct it${t.disputedOn ? ` on ${longDate(t.disputedOn)}` : ""} and it has not. Please investigate under the Fair Credit Billing Act (15 U.S.C. § 1666) and credit my account.`)
      + p(`${esc(name) || "[your name]"}<br>${esc("[address, phone]")}`);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.replyDue) out.push({ id: "tel-reply", type: "deadline", kind: "telecom-bill", title: "Provider's answer to the billing dispute (asked for)", due: A.replyDue, rule: "30 days after the dispute letter", steps: ["If no fix, file with the FCC and the state commission."], servedOn: t.disputedOn, method: "", count: 1, done: false });
    if (A.cardWindow && t.payment !== "other") out.push({ id: "tel-card", type: "deadline", kind: "telecom-bill", title: "Card dispute window closes", due: A.cardWindow.closes, rule: "60 days after the statement (15 U.S.C. § 1666)", steps: ["Send the billing error notice in writing."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { SERVICES, SOURCES, PAYMENTS, TAG, read, set, addBill, addEquipment, addOutage, addCall, markCredited, remove, attachDocs, analysis, warnings, disputeHtml, fccHtml, cardHtml, deadlineEntries, money };
});
