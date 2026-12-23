// Mortgage servicer errors (#978). Under RESPA (12 C.F.R. 1024.35 and 1024.36) a borrower can send the servicer a
// written notice of error or request for information. The servicer must acknowledge it within 5 business days and
// answer within 30 (7 for a payoff statement, 10 to say who owns the loan), and may extend once by 15. While a notice
// of error about a payment is open, the servicer can't report that payment as late for 60 days. Keeps the loan, the
// errors E1.., the letters L1.. with their dates, documents (exhibits), and drafts each letter and a CFPB complaint.
//
//   caseData.mortgageServicer = { servicer, servicerAddress, loanNumber, property, owner, saleOn, cfpbOn,
//     errors: [{ id: E1, kind, on, what, amount (cents) }],
//     letters: [{ id: L1, type: noe|rfi, errors: [E1], questions, sentOn, receivedOn, method, ackOn, extended, answeredOn, answer }],
//     docs: [uid] }
//
// Business days here skip weekends only; federal holidays don't count either, so a real due date may be a day later.
// Pure logic with no DOM code, shared by the browser (window.MortgageServicer) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MortgageServicer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(ms(d) + n * 86400000);
  function addBusinessDays(d, n) {
    let t = ms(d), left = n;
    while (left > 0) { t += 86400000; const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) left--; }
    return iso(t);
  }
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const KINDS = {
    payment: "Payment not credited or credited late",
    applied: "Payment applied to the wrong thing",
    fees: "Fee that shouldn't have been charged",
    escrow: "Escrow: taxes or insurance not paid, or the account is wrong",
    insurance: "Force-placed insurance when I had coverage",
    payoff: "Payoff statement not sent or wrong",
    transfer: "Problem after the loan was transferred",
    lossmit: "Loss mitigation (modification, forbearance) mishandled",
    foreclosure: "Foreclosure started while I was current or under review",
    other: "Other"
  };
  const TYPES = { noe: "Notice of error", rfi: "Request for information" };
  const METHODS = { certified: "Certified mail", mail: "First-class mail", fax: "Fax", online: "Servicer's online portal", hand: "By hand" };
  const ACK_DAYS = 5, ANSWER_DAYS = 30, PAYOFF_DAYS = 7, OWNER_DAYS = 10, EXTEND_DAYS = 15, CREDIT_DAYS = 60, MAIL_DAYS = 5;
  const TEXT = ["servicer", "servicerAddress", "loanNumber", "property", "owner"];
  const DATES = ["saleOn", "cfpbOn"];
  const LETTER_DATES = ["sentOn", "receivedOn", "ackOn", "answeredOn"];
  const TAG = "mortgage-servicer";

  function readLetter(x) {
    return { id: str(x.id), type: TYPES[x.type] ? x.type : "noe", errors: uids(x.errors), questions: str(x.questions), sentOn: date(x.sentOn), receivedOn: date(x.receivedOn),
      method: METHODS[x.method] ? x.method : "certified", ackOn: date(x.ackOn), extended: !!x.extended, answeredOn: date(x.answeredOn), answer: str(x.answer), ownerOnly: !!x.ownerOnly };
  }
  function read(caseData) {
    const t = caseData && caseData.mortgageServicer && typeof caseData.mortgageServicer === "object" ? caseData.mortgageServicer : {};
    const out = {
      errors: (Array.isArray(t.errors) ? t.errors : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", on: date(x.on), what: str(x.what), amount: stored(x.amount) })),
      letters: (Array.isArray(t.letters) ? t.letters : []).filter(x => x && x.id).map(readLetter), docs: uids(t.docs)
    };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.mortgageServicer = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of [...TEXT, ...DATES]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function addError(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe the error." };
    if (f.kind && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: nextId(t.errors, "E"), kind: f.kind || "other", on: date(f.on), what: str(f.what), amount: dollars(f.amount) };
    t.errors.push(x); save(caseData, t); return { added: x };
  }
  function removeError(caseData, id) {
    const t = read(caseData), n = t.errors.length; t.errors = t.errors.filter(x => x.id !== id);
    if (n === t.errors.length) return { error: `No error ${id}.` };
    t.letters.forEach(l => { l.errors = l.errors.filter(e => e !== id); }); save(caseData, t); return { removed: id };
  }
  function addLetter(caseData, f = {}) {
    const type = f.type || "noe";
    if (!TYPES[type]) return { error: "type is noe (notice of error) or rfi (request for information)." };
    const t = read(caseData), errors = uids(f.errors);
    const missing = errors.find(id => !t.errors.some(e => e.id === id));
    if (missing) return { error: `No error ${missing}.` };
    if (type === "noe" && !errors.length) { if (!t.errors.length) return { error: "Add the errors first, then the notice that lists them." }; errors.push(...t.errors.map(e => e.id)); }
    if (type === "rfi" && !str(f.questions) && !f.ownerOnly) return { error: "List the information you're asking for." };
    for (const k of LETTER_DATES) if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if (f.method && !METHODS[f.method]) return { error: `method is one of ${Object.keys(METHODS).join(", ")}.` };
    const x = readLetter({ ...f, id: nextId(t.letters, "L"), type, errors: type === "noe" ? errors : [] });
    t.letters.push(x); save(caseData, t); return { letter: x };
  }
  function updateLetter(caseData, id, f = {}) {
    const t = read(caseData), x = t.letters.find(l => l.id === id);
    if (!x) return { error: `No letter ${id}.` };
    for (const k of LETTER_DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("method" in f && !METHODS[f.method]) return { error: `method is one of ${Object.keys(METHODS).join(", ")}.` };
    for (const k of [...LETTER_DATES, "method", "answer", "questions"]) if (k in f) x[k] = str(f[k]);
    if ("extended" in f) x.extended = f.extended === true || f.extended === "true";
    save(caseData, t); return { letter: x };
  }
  function removeLetter(caseData, id) { const t = read(caseData), n = t.letters.length; t.letters = t.letters.filter(x => x.id !== id); if (n === t.letters.length) return { error: `No letter ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  /** When the servicer's clocks start and end for one letter. Time runs from receipt; without it, 5 days after mailing. */
  function letterTimes(caseData, l) {
    const t = read(caseData), x = typeof l === "string" ? t.letters.find(y => y.id === l) : l;
    if (!x || !x.sentOn) return { from: "", guessed: false, ackDue: "", answerDue: "", days: 0, creditUntil: "" };
    const guessed = !x.receivedOn, from = x.receivedOn || (x.method === "hand" || x.method === "online" || x.method === "fax" ? x.sentOn : addDays(x.sentOn, MAIL_DAYS));
    const payoff = x.type === "noe" && x.errors.some(id => (t.errors.find(e => e.id === id) || {}).kind === "payoff");
    const days = payoff ? PAYOFF_DAYS : x.type === "rfi" && x.ownerOnly ? OWNER_DAYS : ANSWER_DAYS;
    const canExtend = !payoff && !(x.type === "rfi" && x.ownerOnly);
    let answerDue = addBusinessDays(from, days + (x.extended && canExtend ? EXTEND_DAYS : 0)), beforeSale = false;
    if (x.type === "noe" && t.saleOn && t.saleOn > from && addDays(t.saleOn, -1) < answerDue) { answerDue = addDays(t.saleOn, -1); beforeSale = true; }
    const aboutPayment = x.type === "noe" && x.errors.some(id => ["payment", "applied", "fees", "escrow"].includes((t.errors.find(e => e.id === id) || {}).kind));
    return { from, guessed, ackDue: addBusinessDays(from, ACK_DAYS), answerDue, days, canExtend, beforeSale, creditUntil: aboutPayment ? addDays(from, CREDIT_DAYS) : "" };
  }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const letters = t.letters.map(l => ({ id: l.id, ...letterTimes(caseData, l), late: !!(l.sentOn && !l.answeredOn && today > letterTimes(caseData, l).answerDue), noAck: !!(l.sentOn && !l.ackOn && !l.answeredOn && today > letterTimes(caseData, l).ackDue) }));
    const sent = new Set(t.letters.filter(l => l.type === "noe" && l.sentOn).flatMap(l => l.errors));
    return { totalAmount: t.errors.reduce((s, e) => s + e.amount, 0), unsent: t.errors.filter(e => !sent.has(e.id)).map(e => e.id), letters };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (t.saleOn) out.push(`A foreclosure sale is set for ${t.saleOn}. A notice of error doesn't stop a sale by itself; talk to a lawyer or a HUD-approved housing counselor now, and see Foreclosure.`);
    if (!t.servicerAddress) out.push("Send notices and requests to the address the servicer designates for them (it's on your statement or their website), not the payment address. A letter to the wrong address may not start the clock.");
    if (A.unsent.length) out.push(`Not in a sent notice yet: ${A.unsent.join(", ")}.`);
    for (const l of A.letters) {
      if (l.noAck) out.push(`${l.id}: no acknowledgment by ${l.ackDue}.`);
      if (l.late) out.push(`${l.id}: no answer by ${l.answerDue}. You can file a CFPB complaint; failing to answer can also be a claim under RESPA.`);
      if (l.guessed && l.from) out.push(`${l.id}: dates count from when the servicer got it; without a delivery date, they're estimated from ${l.from}. Certified mail with a return receipt shows the date.`);
      if (l.creditUntil && today <= l.creditUntil) out.push(`${l.id}: until ${l.creditUntil} the servicer can't report the disputed payment as late to the credit bureaus.`);
    }
    out.push("Keep paying what you agree you owe while you dispute, and keep copies of everything you send and get.");
    out.push("A servicer can refuse a request that is overbroad, the same as one already answered, or sent more than a year after the loan was transferred or paid off.");
    out.push("Business days here skip weekends only; federal holidays don't count either, so a real due date may be a day or two later.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (t, name) => p(`${esc(name || t.owner) || "[your name]"}<br>${esc(t.property) || "[property address]"}<br>[phone, email]`);
  const head = (t, today, re) => p(longDate(today)) + p(`${esc(t.servicer) || "[servicer]"}<br>${esc(t.servicerAddress) || "[address the servicer designates for notices of error and requests for information]"}`)
    + p(`Re: ${re}<br>Borrower: ${esc(t.owner) || "[name]"}<br>Loan number: ${esc(t.loanNumber) || "[loan number]"}<br>Property: ${esc(t.property) || "[address]"}`);
  function noticeHtml(caseData, id, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), l = t.letters.find(x => x.id === id);
    if (!l || l.type !== "noe") return "";
    const errs = l.errors.map(e => t.errors.find(x => x.id === e)).filter(Boolean);
    return head(t, today, "Notice of error under 12 C.F.R. § 1024.35")
      + p("I believe you have made the following error(s) on my loan:")
      + `<ol>${errs.map(e => `<li>${esc(KINDS[e.kind])}${e.on ? ` (${longDate(e.on)})` : ""}: ${esc(e.what)}${e.amount ? ` Amount: ${money(e.amount)}.` : ""}</li>`).join("")}</ol>`
      + p("Please correct the error(s), refund or credit any amounts charged because of them, and tell me in writing what you did, or explain in writing why you believe there was no error and send me the documents you relied on. Please acknowledge this notice within 5 business days and respond within the time the rule requires.")
      + (errs.some(e => ["payment", "applied", "fees", "escrow"].includes(e.kind)) ? p("While this notice is open, please do not report any payment it concerns as late to a consumer reporting agency (12 C.F.R. § 1024.35(i)).") : "")
      + (t.docs.length ? p("Enclosed copies:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(t, name);
  }
  function requestHtml(caseData, id, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), l = t.letters.find(x => x.id === id);
    if (!l || l.type !== "rfi") return "";
    const qs = str(l.questions).split(/\n+/).map(str).filter(Boolean);
    if (l.ownerOnly) qs.unshift("The name, address and phone number of the owner or assignee of my loan.");
    return head(t, today, "Request for information under 12 C.F.R. § 1024.36")
      + p("Please send me the following information about my loan:") + `<ol>${qs.map(q => `<li>${esc(q)}</li>`).join("")}</ol>`
      + p("Please acknowledge this request within 5 business days and respond within the time the rule requires.") + sign(t, name);
  }
  function cfpbHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(`Complaint about ${esc(t.servicer) || "[servicer]"}, loan ${esc(t.loanNumber) || "[number]"} (paste into consumerfinance.gov/complaint)`)
      + p("What happened:") + `<ol>${t.errors.map(e => `<li>${e.on ? `${longDate(e.on)}: ` : ""}${esc(KINDS[e.kind])}: ${esc(e.what)}${e.amount ? ` (${money(e.amount)})` : ""}</li>`).join("")}</ol>`
      + (t.letters.length ? p("What I've done:") + `<ul>${t.letters.map(l => { const x = A.letters.find(y => y.id === l.id); return `<li>${TYPES[l.type]} ${l.sentOn ? `sent ${longDate(l.sentOn)}` : "not sent yet"}${l.ackOn ? `, acknowledged ${longDate(l.ackOn)}` : ""}${l.answeredOn ? `, answered ${longDate(l.answeredOn)}${l.answer ? `: ${esc(l.answer)}` : ""}` : x && x.late ? `, no answer by ${longDate(x.answerDue)}` : ""}</li>`; }).join("")}</ul>` : "")
      + p("What I want: the errors corrected, amounts charged because of them refunded, and a written explanation.");
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), out = [];
    for (const l of t.letters) {
      const x = letterTimes(caseData, l);
      if (!x.from || l.answeredOn) continue;
      if (!l.ackOn) out.push({ id: `msv-ack-${l.id}`, type: "deadline", kind: "mortgage-servicer", title: `Servicer acknowledges ${TYPES[l.type].toLowerCase()} ${l.id}`, due: x.ackDue, rule: `${ACK_DAYS} business days after they get it`, steps: ["If nothing arrives, call and ask them to confirm they got it; keep the delivery receipt."], servedOn: x.from, method: "", count: 1, done: false });
      out.push({ id: `msv-answer-${l.id}`, type: "deadline", kind: "mortgage-servicer", title: `Servicer answers ${TYPES[l.type].toLowerCase()} ${l.id}`, due: x.answerDue, rule: x.beforeSale ? "before the foreclosure sale" : `${x.days}${l.extended && x.canExtend ? ` + ${EXTEND_DAYS}` : ""} business days after they get it`, steps: ["If no answer, file a CFPB complaint."], servedOn: x.from, method: "", count: 1, done: false });
    }
    return out;
  }

  return { KINDS, TYPES, METHODS, TAG, read, set, addError, removeError, addLetter, updateLetter, removeLetter, attachDocs, letterTimes, analysis, warnings, noticeHtml, requestHtml, cfpbHtml, deadlineEntries, money, addBusinessDays };
});
