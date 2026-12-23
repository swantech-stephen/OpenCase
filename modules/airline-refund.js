// Airline refunds and delays (#839). A canceled or changed flight, a long delay, being bumped, or a lost, delayed or
// damaged bag. US rules (14 C.F.R. part 260) require a refund when an airline cancels or significantly changes a flight
// and the traveler doesn't accept the alternative; 14 C.F.R. part 250 sets denied boarding compensation; bag claims
// have short windows. This keeps what happened and what was spent, and drafts a refund request, a bag claim and a
// complaint to the Department of Transportation. Kept as:
//
//   caseData.airlineRefund = { airline, flight, confirmation, flightOn, what: cancel|change|delay|denied|bag-lost|
//     bag-delayed|bag-damaged, international: yes|no, delayHours (number), acceptedAlt: yes|no, offered, fare,
//     expenses (cents), paidBy: card|cash|miles|voucher, refundAskedOn, refundOn, bagReportedOn, bagReceivedOn,
//     complaintOn, cardDisputeOn, fileRef, bagFee (cents),
//     bagItems: [{ id, label, value (cents), kind: contents|interim, receipt: true|false }] }  (#945)
//
// Pure logic with no DOM code, shared by the browser (window.AirlineRefund) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AirlineRefund = factory();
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

  const WHAT = { cancel: "Flight canceled", change: "Schedule changed by the airline", delay: "Long delay", denied: "Bumped (denied boarding)",
    "bag-lost": "Bag lost", "bag-delayed": "Bag delayed", "bag-damaged": "Bag damaged" };
  const PAID = { card: "Credit or debit card", cash: "Cash or check", miles: "Miles or points", voucher: "Voucher or credit" };
  // Refund timing under 14 C.F.R. § 260.6: 7 business days for card purchases, 20 calendar days otherwise.
  const REFUND_DAYS = { card: { n: 7, business: true }, other: { n: 20, business: false } };
  // Bag claim windows for international trips under the Montreal Convention, art. 31. Domestic windows are the
  // airline's own contract of carriage (often 24 hours for damage); check it.
  const BAG_DAYS = { "bag-damaged": 7, "bag-delayed": 21 };
  const TEXT = ["airline", "flight", "confirmation", "offered", "fileRef"];
  const ITEM_KINDS = { contents: "In the bag (lost or damaged)", interim: "Bought while the bag was delayed" };
  // Liability limits: Montreal Convention art. 22(2) as revised from December 28, 2024; 14 C.F.R. part 254 for domestic
  // flights, adjusted every two years, so the figure isn't hard-coded here.
  const MONTREAL_SDR = 1519;
  const YN = ["international", "acceptedAlt"];
  const DATES = ["flightOn", "refundAskedOn", "refundOn", "bagReportedOn", "bagReceivedOn", "complaintOn", "cardDisputeOn"];

  function read(caseData) {
    const t = caseData && caseData.airlineRefund && typeof caseData.airlineRefund === "object" ? caseData.airlineRefund : {};
    const out = { what: WHAT[t.what] ? t.what : "", paidBy: PAID[t.paidBy] ? t.paidBy : "", fare: Number(t.fare) || 0, expenses: Number(t.expenses) || 0, delayHours: Number(t.delayHours) > 0 ? Number(t.delayHours) : 0 };
    YN.forEach(k => { out[k] = ["yes", "no"].includes(t[k]) ? t[k] : ""; });
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    out.bagFee = Number(t.bagFee) || 0;
    out.bagItems = (Array.isArray(t.bagItems) ? t.bagItems : []).filter(x => x && str(x.id) && str(x.label)).map(x => ({ id: str(x.id), label: str(x.label), value: Number(x.value) > 0 ? Math.round(Number(x.value)) : 0, kind: ITEM_KINDS[x.kind] ? x.kind : "contents", receipt: x.receipt === true || x.receipt === "true" }));
    return out;
  }
  function set(caseData, f = {}) {
    if (f.what && !WHAT[f.what]) return { error: `What happened is one of: ${Object.keys(WHAT).join(", ")}.` };
    if (f.paidBy && !PAID[f.paidBy]) return { error: `Paid by is one of: ${Object.keys(PAID).join(", ")}.` };
    for (const k of YN) if (f[k] && !["yes", "no"].includes(f[k])) return { error: `${k}: yes or no.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (f.delayHours !== undefined && f.delayHours !== "" && !(Number(f.delayHours) >= 0)) return { error: "Delay should be a number of hours." };
    const amounts = {};
    for (const k of ["fare", "expenses", "bagFee"]) if (f[k] !== undefined) { amounts[k] = cents(f[k]); if (Number.isNaN(amounts[k]) || amounts[k] < 0) return { error: `${k} should be an amount in dollars.` }; }
    if (!caseData.airlineRefund || typeof caseData.airlineRefund !== "object") caseData.airlineRefund = {};
    const t = caseData.airlineRefund;
    for (const k of TEXT.concat(DATES, YN, ["what", "paidBy"])) if (f[k] !== undefined) t[k] = str(f[k]);
    Object.assign(t, amounts);
    if (f.delayHours !== undefined) t.delayHours = Number(f.delayHours) > 0 ? Number(f.delayHours) : 0;
    return { trip: read(caseData) };
  }

  /** Bag claim items: what was in the bag, and necessities bought while it was delayed */
  function addBagItem(caseData, f = {}) {
    if (!str(f.label)) return { error: "What was the item?" };
    if (f.kind && !ITEM_KINDS[f.kind]) return { error: `kind is one of: ${Object.keys(ITEM_KINDS).join(", ")}.` };
    const value = cents(f.value);
    if (Number.isNaN(value) || value < 0) return { error: "value should be an amount in dollars." };
    if (!caseData.airlineRefund || typeof caseData.airlineRefund !== "object") caseData.airlineRefund = {};
    const t = caseData.airlineRefund, list = Array.isArray(t.bagItems) ? t.bagItems : (t.bagItems = []);
    const item = { id: `I${list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(1)) || 0), 0) + 1}`, label: str(f.label), value, kind: f.kind || "contents", receipt: f.receipt === true || f.receipt === "true" };
    list.push(item);
    return { item };
  }
  function removeBagItem(caseData, id) {
    const t = caseData && caseData.airlineRefund, list = t && Array.isArray(t.bagItems) ? t.bagItems : [];
    const n = list.length;
    if (t) t.bagItems = list.filter(x => x.id !== id);
    return n !== (t ? t.bagItems.length : 0) ? { removed: id } : { error: `No item ${id}.` };
  }
  function bagTotals(caseData) {
    const t = read(caseData), sum = k => t.bagItems.filter(x => x.kind === k).reduce((s, x) => s + x.value, 0);
    const contents = sum("contents"), interim = sum("interim"), owed = refundOwed(caseData) === "bag-fee" ? t.bagFee : 0;
    return { contents, interim, bagFee: owed, total: contents + interim + owed, noReceipt: t.bagItems.filter(x => !x.receipt).length };
  }

  /** Whether a refund of the fare is likely owed under part 260: canceled or significantly changed and the alternative wasn't taken */
  function refundOwed(caseData) {
    const t = read(caseData);
    if (t.what === "cancel" || t.what === "change") return t.acceptedAlt === "yes" ? "no" : "likely";
    if (t.what === "delay") return t.delayHours >= (t.international === "yes" ? 6 : 3) && t.acceptedAlt !== "yes" ? "likely" : "maybe";
    if (t.what === "bag-lost") return "bag-fee";
    if (t.what === "bag-delayed") return t.delayHours >= (t.international === "yes" ? 15 : 12) ? "bag-fee" : "no";
    return "no";
  }
  /** Denied boarding: percent of the one-way fare (200% or 400%), before the DOT cap */
  function bumpPercent(caseData) {
    const t = read(caseData);
    if (t.what !== "denied") return 0;
    const intl = t.international === "yes";
    if (t.delayHours < 1) return 0;
    return t.delayHours <= (intl ? 4 : 2) ? 200 : 400;
  }
  function dates(caseData) {
    const t = read(caseData);
    const r = t.paidBy === "card" ? REFUND_DAYS.card : REFUND_DAYS.other;
    const refundBy = t.refundAskedOn && !t.refundOn ? (r.business ? addBusinessDays(t.refundAskedOn, r.n) : addDays(t.refundAskedOn, r.n)) : "";
    const bagClaimBy = t.international === "yes" && BAG_DAYS[t.what] && t.bagReceivedOn ? addDays(t.bagReceivedOn, BAG_DAYS[t.what]) : "";
    return { refundBy, bagClaimBy };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), owed = refundOwed(caseData), out = [];
    if (!t.what) out.push("Pick what happened: canceled, changed, delayed, bumped, or a bag problem.");
    if (owed === "likely") out.push("When the airline cancels or significantly changes a flight and you don't take the alternative it offers, US rules require a refund of the fare in the original form of payment, not just a voucher. Ask for the refund in writing.");
    if (owed === "maybe") out.push("A long delay can count as a significant change (3+ hours domestic, 6+ international) if you didn't travel; shorter delays usually don't require a refund. Ask what the airline's own customer service plan promises (meals, hotel, rebooking).");
    if (t.what === "change" || t.what === "cancel") if (t.acceptedAlt === "yes") out.push("You took the alternative flight, so a fare refund usually isn't owed; you can still ask for expenses and for the airline's commitments in its customer service plan.");
    if (t.what === "denied") {
      const p = bumpPercent(caseData);
      out.push(p ? `Involuntarily bumped and arrived ${t.delayHours} hour${t.delayHours === 1 ? "" : "s"} late: compensation is usually ${p}% of the one-way fare${t.fare ? ` (${money(Math.round(t.fare * p / 100))} on ${money(t.fare)})` : ""}, up to the DOT cap (check transportation.gov for the current amount). You can ask for a check instead of a voucher.` : "Bumped but arrived within an hour of the original time: compensation usually isn't owed. Volunteering to give up a seat is a deal you negotiate.");
    }
    if (owed === "bag-fee") out.push("If you paid a bag fee and the bag was lost or significantly delayed, the airline must refund the bag fee. Also claim reasonable costs (necessities while the bag was delayed; the bag's contents if lost).");
    if (t.what.startsWith("bag") && !t.bagReportedOn && !t.fileRef) out.push("Report the bag problem at the airport or online right away and keep the report (file reference) number.");
    if (t.what.startsWith("bag") && !t.bagItems.length) out.push("List what you're claiming: what was in the bag (or was damaged) with its value, and anything you had to buy while waiting. Receipts help; an estimate or photos are next best.");
    if (t.bagItems.some(x => !x.receipt)) out.push(`${t.bagItems.filter(x => !x.receipt).length} item(s) without a receipt: airlines often pay depreciated value; bank or card statements and photos can stand in.`);
    if (t.what.startsWith("bag") && t.international === "yes") out.push(`International trip: the airline's liability is limited to ${MONTREAL_SDR.toLocaleString("en-US")} Special Drawing Rights (roughly $2,000) per passenger unless you declared a higher value (Montreal Convention art. 22).`);
    else if (t.what.startsWith("bag") && t.international === "no") out.push("Domestic flight: the airline can limit what it pays to a federal minimum per passenger, adjusted every two years (14 C.F.R. part 254); the contract of carriage gives the current figure.");
    if (t.what === "bag-delayed" && t.international === "yes" && !t.bagReceivedOn) out.push("If the bag hasn't come 21 days after it should have, you can treat it as lost and claim for the contents (Montreal Convention art. 17(3)).");
    if (d.bagClaimBy) out.push(`International trip: send a written claim by ${longDate(d.bagClaimBy)} (${BAG_DAYS[t.what]} days after you got the bag).`);
    else if (t.what === "bag-damaged" || t.what === "bag-delayed") out.push("Domestic bag claims follow the airline's contract of carriage; some require damage claims within 24 hours. Check it and file in writing.");
    if (d.refundBy) out.push(`Refund requested ${longDate(t.refundAskedOn)}: it's due by about ${longDate(d.refundBy)} (${t.paidBy === "card" ? "7 business days for card purchases" : "20 days"}).${d.refundBy < today ? " That date has passed." : ""}`);
    if (d.refundBy && d.refundBy < today && !t.complaintOn) out.push("The refund is late. File a complaint with the US Department of Transportation (transportation.gov/airconsumer); airlines must answer.");
    if (t.paidBy === "card" && d.refundBy && d.refundBy < today && !t.cardDisputeOn) out.push("You paid by card: a card dispute (chargeback) is another path for a refund that isn't coming. Use Card billing dispute.");
    if (t.expenses) out.push(`Keep receipts for the ${money(t.expenses)} in expenses; ask the airline to reimburse what its customer service plan covers.`);
    return out;
  }

  const sign = name => `<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]<br>[Email and phone]</p>`;
  const re = t => `<p><strong>Re: ${esc(t.airline || "[Airline]")} flight ${esc(t.flight || "[number]")}${t.flightOn ? ` on ${esc(longDate(t.flightOn))}` : ""}, confirmation ${esc(t.confirmation || "[code]")}</strong></p>`;
  function refundHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), p = bumpPercent(caseData);
    const ask = t.what === "denied" ? `I was involuntarily denied boarding and arrived ${t.delayHours} hours late. I ask for denied boarding compensation of ${p}% of my one-way fare${t.fare ? ` (${esc(money(Math.round(t.fare * p / 100)))})` : ""}, up to the limit in 14 C.F.R. § 250.5, paid by check or in the original form of payment.`
      : t.what.startsWith("bag") ? `My bag was ${esc(WHAT[t.what].replace(/^Bag /, "").toLowerCase())}${t.bagReportedOn ? ` (reported ${esc(longDate(t.bagReportedOn))})` : ""}. I ask for a refund of the bag fee and reimbursement of $[amount] in costs, itemized and with receipts attached.`
      : `${esc(WHAT[t.what] || "The flight was canceled")}${t.what === "delay" && t.delayHours ? ` by ${t.delayHours} hours` : ""}, and I did not accept the alternative offered. Under 14 C.F.R. part 260, I ask for a refund of ${t.fare ? esc(money(t.fare)) : "the fare"} to my original form of payment.`;
    return `<p>${esc(longDate(date))}</p><p>${esc(t.airline || "[Airline]")}<br>Customer relations</p>${re(t)}
<p>${ask}</p>
${t.expenses ? `<p>I also ask for reimbursement of ${esc(money(t.expenses))} in expenses caused by the ${t.what.startsWith("bag") ? "problem" : "disruption"} (receipts attached).</p>` : ""}
${t.offered ? `<p>The airline offered: ${esc(t.offered)}. ${t.what === "cancel" || t.what === "change" ? "A voucher or credit is not a substitute for the refund I'm asking for." : ""}</p>` : ""}
<p>Please confirm in writing within 7 days.</p>
${sign(name)}`;
  }
  function bagClaimHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>${esc(t.airline || "[Airline]")}<br>Baggage claims</p>${re(t)}
<p>File reference: ${esc(t.fileRef) || "[number]"}${t.bagReportedOn ? `, reported ${esc(longDate(t.bagReportedOn))}` : ""}.</p>
<p>My checked bag was ${esc((WHAT[t.what] || "Bag [lost, delayed or damaged]").replace(/^Bag /, "").toLowerCase())}${t.bagReceivedOn ? `; I received it on ${esc(longDate(t.bagReceivedOn))}` : ""}. I claim:</p>
${(() => {
    const T = bagTotals(caseData), row = x => `<li>${esc(x.label)}: ${esc(money(x.value))}${x.receipt ? " (receipt attached)" : " (no receipt; estimate)"}</li>`;
    const contents = t.bagItems.filter(x => x.kind === "contents"), interim = t.bagItems.filter(x => x.kind === "interim");
    if (!t.bagItems.length) return `<ol><li>[Item, value, receipt or estimate]</li><li>[Necessities bought while the bag was delayed]</li><li>Refund of the checked bag fee: ${t.bagFee ? esc(money(t.bagFee)) : "$[amount]"}</li></ol>`;
    return (contents.length ? `<p>${t.what === "bag-damaged" ? "Damaged" : "Contents of the bag"}:</p><ul>${contents.map(row).join("")}</ul>` : "")
      + (interim.length ? `<p>Necessities I had to buy while the bag was delayed:</p><ul>${interim.map(row).join("")}</ul>` : "")
      + (T.bagFee ? `<p>Refund of the checked bag fee: ${esc(money(T.bagFee))} (14 C.F.R. part 260).</p>` : "")
      + `<p><strong>Total claimed: ${esc(money(T.total))}</strong></p>`;
  })()}
<p>Please pay this claim, or tell me in writing what you need to process it, within 30 days.</p>
${sign(name)}`;
  }
  function complaintHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData);
    return `<p>${esc(longDate(date))}</p><p>U.S. Department of Transportation<br>Office of Aviation Consumer Protection</p>
<p><strong>Complaint about ${esc(t.airline || "[airline]")}</strong></p>
<ol>
<li>Flight ${esc(t.flight || "[number]")}${t.flightOn ? ` on ${esc(longDate(t.flightOn))}` : ""}, confirmation ${esc(t.confirmation || "[code]")}. What happened: ${esc((WHAT[t.what] || "[describe]").toLowerCase())}${t.delayHours ? ` (${t.delayHours} hours)` : ""}.</li>
${t.refundAskedOn ? `<li>I asked the airline for a refund on ${esc(longDate(t.refundAskedOn))}${d.refundBy ? `; it was due by about ${esc(longDate(d.refundBy))}` : ""}${t.refundOn ? ` and was paid ${esc(longDate(t.refundOn))}` : " and I haven't received it"}.</li>` : "<li>[What you asked the airline for and when.]</li>"}
${t.offered ? `<li>The airline offered: ${esc(t.offered)}.</li>` : ""}
<li>I ask DOT to review this and the airline to ${t.what === "denied" ? "pay denied boarding compensation" : t.what.startsWith("bag") ? "pay my bag claim and refund the bag fee" : "refund the fare"}${t.expenses ? ` and reimburse ${esc(money(t.expenses))} in expenses` : ""}.</li>
</ol>
${sign(name)}
<p><em>DOT takes complaints online at transportation.gov/airconsumer; this lays out the facts. Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (id, title, due, rule) => { if (due && due >= today) out.push({ id, type: "filing", kind: "airline", title, due, rule, steps: [], servedOn: t.flightOn, method: "", count: 1, done: false }); };
    push("air-refund", `Airline refund due${t.airline ? `: ${t.airline}` : ""}`, d.refundBy, t.paidBy === "card" ? "14 C.F.R. § 260.6: 7 business days (card)" : "14 C.F.R. § 260.6: 20 days");
    push("air-bag", "International bag claim due", d.bagClaimBy, `Montreal Convention art. 31: ${BAG_DAYS[t.what] || ""} days after receiving the bag`);
    return out;
  }

  return { WHAT, PAID, BAG_DAYS, ITEM_KINDS, MONTREAL_SDR, addBagItem, removeBagItem, bagTotals, read, set, refundOwed, bumpPercent, dates, warnings, refundHtml, bagClaimHtml, complaintHtml, deadlineEntries, money };
});
