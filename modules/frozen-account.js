// Frozen payment app, online bank or exchange account (#1059). Payment apps, online banks and crypto exchanges freeze
// accounts and hold balances for "risk review". Keeps the provider and balance held, every contact, unauthorized
// transfers and when each was reported, and the user agreement's hold period and arbitration clause; flags the 60-day
// reporting limit and the 10-business-day investigation under the Electronic Fund Transfer Act (Regulation E) where it
// applies, a hold past the agreement's period, and drafts an error notice, a demand to release the funds and a CFPB
// complaint.
//
//   caseData.frozenAccount = { provider, kind, account, balance (cents), frozenOn, reason, holdDays, arbitration,
//     contacts: [{ id: C1, on, channel, ticket, said }], transfers: [{ id: T1, on, amount, to, statementOn, reportedOn,
//     creditedOn }], demandSentOn, responseDays, complaintOn, state, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.FrozenAccount) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FrozenAccount = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const addBusinessDays = (d, n) => { let x = d; while (n > 0) { x = addDays(x, 1); const w = new Date(`${x}T12:00:00Z`).getUTCDay(); if (w && w < 6) n--; } return x; };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(String(y.id).slice(1)) || 0), 0) + 1}`;

  const KINDS = { "payment-app": "Payment app (PayPal, Venmo, Cash App…)", bank: "Bank or online bank", exchange: "Crypto exchange", other: "Other" };
  const CHANNELS = { chat: "Chat", phone: "Phone", email: "Email", letter: "Letter", app: "In the app" };
  const REPORT_DAYS = 60, INVESTIGATE_BUSINESS_DAYS = 10, DEFAULT_RESPONSE_DAYS = 14;
  const DATES = ["frozenOn", "demandSentOn", "complaintOn"];
  const TEXT = ["provider", "account", "reason", "arbitration"];
  const TAG = "frozen-account";

  function read(caseData) {
    const t = caseData && caseData.frozenAccount && typeof caseData.frozenAccount === "object" ? caseData.frozenAccount : {};
    const out = { kind: KINDS[t.kind] ? t.kind : "payment-app", balance: stored(t.balance), state: str(t.state).toUpperCase().slice(0, 2),
      holdDays: Number.isInteger(t.holdDays) && t.holdDays > 0 ? t.holdDays : 0,
      responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS,
      contacts: (Array.isArray(t.contacts) ? t.contacts : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), channel: CHANNELS[x.channel] ? x.channel : "chat", ticket: str(x.ticket), said: str(x.said) })),
      transfers: (Array.isArray(t.transfers) ? t.transfers : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), amount: stored(x.amount), to: str(x.to), statementOn: date(x.statementOn), reportedOn: date(x.reportedOn), creditedOn: date(x.creditedOn) })),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.frozenAccount = t; return t; };
  const badDate = (f, keys) => keys.find(k => k in f && str(f[k]) && !ISO.test(str(f[k])));

  function set(caseData, f = {}) {
    const t = read(caseData), bd = badDate(f, DATES); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    if ("kind" in f && !KINDS[f.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    for (const k of ["holdDays", "responseDays"]) if (k in f && str(f[k]) !== "") { const n = Number(f[k]); if (!Number.isInteger(n) || n < 0 || n > 400) return { error: `${k} is a whole number of days.` }; t[k] = n; } else if (k in f && k === "holdDays") t.holdDays = 0;
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    for (const k of [...TEXT, ...DATES, "kind"]) if (k in f) t[k] = str(f[k]);
    if ("balance" in f) t.balance = dollars(f.balance);
    return { record: save(caseData, t) };
  }
  function addContact(caseData, f = {}) {
    if (!str(f.said)) return { error: "Say what they told you (or what you sent)." };
    const bd = badDate(f, ["on"]); if (bd) return { error: "on should be YYYY-MM-DD." };
    if (f.channel && !CHANNELS[f.channel]) return { error: `channel is one of ${Object.keys(CHANNELS).join(", ")}.` };
    const t = read(caseData), x = { id: nextId(t.contacts, "C"), on: date(f.on), channel: f.channel || "chat", ticket: str(f.ticket), said: str(f.said) };
    t.contacts.push(x); t.contacts.sort((a, b) => (a.on || "9999").localeCompare(b.on || "9999")); save(caseData, t); return { contact: x };
  }
  function addTransfer(caseData, f = {}) {
    const bd = badDate(f, ["on", "statementOn", "reportedOn", "creditedOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    const amount = dollars(f.amount); if (!amount) return { error: "Enter the amount of the transfer you didn't make." };
    const t = read(caseData), x = { id: nextId(t.transfers, "T"), on: date(f.on), amount, to: str(f.to), statementOn: date(f.statementOn), reportedOn: date(f.reportedOn), creditedOn: date(f.creditedOn) };
    t.transfers.push(x); save(caseData, t); return { transfer: x };
  }
  function updateTransfer(caseData, id, f = {}) {
    const t = read(caseData), x = t.transfers.find(y => y.id === id); if (!x) return { error: `No transfer ${id}.` };
    const bd = badDate(f, ["on", "statementOn", "reportedOn", "creditedOn"]); if (bd) return { error: `${bd} should be YYYY-MM-DD.` };
    for (const k of ["on", "statementOn", "reportedOn", "creditedOn"]) if (k in f) x[k] = date(f[k]);
    if ("to" in f) x.to = str(f.to); if ("amount" in f) x.amount = dollars(f.amount);
    save(caseData, t); return { transfer: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), n = t.contacts.length + t.transfers.length;
    t.contacts = t.contacts.filter(x => x.id !== id); t.transfers = t.transfers.filter(x => x.id !== id);
    if (n === t.contacts.length + t.transfers.length) return { error: `No entry ${id}.` }; save(caseData, t); return { removed: id };
  }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData);
    const transfers = t.transfers.map(x => ({ ...x, reportBy: x.statementOn ? addDays(x.statementOn, REPORT_DAYS) : "", answerBy: x.reportedOn && !x.creditedOn ? addBusinessDays(x.reportedOn, INVESTIGATE_BUSINESS_DAYS) : "" }));
    return { holdEnds: t.frozenOn && t.holdDays ? addDays(t.frozenOn, t.holdDays) : "", daysFrozen: t.frozenOn ? Math.max(0, Math.round((Date.parse(`${todayIso()}T12:00:00Z`) - Date.parse(`${t.frozenOn}T12:00:00Z`)) / 86400000)) : 0,
      unauthorized: t.transfers.reduce((s, x) => s + (x.creditedOn ? 0 : x.amount), 0), transfers, respondBy: t.demandSentOn ? addDays(t.demandSentOn, t.responseDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    for (const x of A.transfers) {
      if (!x.reportedOn && x.reportBy && x.reportBy >= today) out.push(`Report ${x.id} (${money(x.amount)}) in writing by ${x.reportBy}: 60 days after the statement that showed it. Late reports can lose protection.`);
      else if (!x.reportedOn && x.reportBy) out.push(`${x.id} wasn't reported within 60 days of the statement (${x.reportBy}). Report it now anyway and say when you first learned of it.`);
      else if (!x.reportedOn) out.push(`Report ${x.id} in writing right away and enter the statement date so the 60-day limit can be tracked.`);
      if (x.answerBy && today > x.answerBy) out.push(`${x.id} was reported ${x.reportedOn} and not credited after ${INVESTIGATE_BUSINESS_DAYS} business days (${x.answerBy}). For an account covered by Regulation E the provider generally must finish or credit you provisionally by then; ask in writing.`);
    }
    if (t.kind === "exchange") out.push("Whether the Electronic Fund Transfer Act covers a crypto account isn't settled; the user agreement and state money-transmitter rules may matter more. Check before you rely on the 60-day and 10-day rules.");
    if (A.holdEnds && today > A.holdEnds) out.push(`The hold has passed the agreement's ${t.holdDays} days (${A.holdEnds}). Ask in writing for the funds, citing that section.`);
    if (!t.holdDays) out.push("Find the user agreement's section on holds and closing accounts and enter its hold period. Save a copy of the agreement as it was when the account was frozen.");
    out.push(t.arbitration ? `The agreement has an arbitration clause (${t.arbitration}). Many let you use small claims court instead; check, and check for an opt-out.` : "Check the agreement for an arbitration clause and whether it allows small claims court.");
    if (!t.contacts.length) out.push("Keep a log of every contact: the date, how, the ticket number and what they said. Ask for answers in writing.");
    if (A.respondBy && today > A.respondBy && !t.complaintOn) out.push(`No release by ${A.respondBy}: you can file a complaint with the CFPB (consumerfinance.gov) and your state's financial regulator or attorney general.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const acct = t => `${esc(t.provider) || "[provider]"} account${t.account ? ` ${esc(t.account)}` : ""}`;
  function errorNoticeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), list = t.transfers.filter(x => !x.creditedOn);
    return p(longDate(today)) + p(`To: ${esc(t.provider) || "[provider]"}, error resolution / disputes`)
      + p(`Re: Notice of error and unauthorized transfers, ${acct(t)}`)
      + p("I am writing to report an error on my account. I did not make or authorize the following transfers:")
      + `<ul>${(list.length ? list : [{ id: "", on: "", amount: 0, to: "" }]).map(x => `<li>${x.on ? longDate(x.on) : "[date]"}: ${x.amount ? money(x.amount) : "[amount]"}${x.to ? ` to ${esc(x.to)}` : ""}</li>`).join("")}</ul>`
      + p("Please investigate, correct the error and credit my account, and tell me the results in writing. If you need more time, please credit the amount provisionally while you investigate. Please also send me copies of the documents you rely on.")
      + sign(name);
  }
  function demandHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.provider) || "[provider]"}`) + p(`Re: Demand to release funds, ${acct(t)}`)
      + p(`${t.frozenOn ? `Since ${longDate(t.frozenOn)}` : "For some time"}, my account has been ${t.reason ? `frozen (${esc(t.reason)})` : "frozen without a clear explanation"}, and ${t.balance ? money(t.balance) : "my balance"} is being held.`)
      + (t.contacts.length ? p("My contacts with you:") + `<ul>${t.contacts.map(x => `<li>${x.on ? longDate(x.on) : "[date]"}, ${CHANNELS[x.channel].toLowerCase()}${x.ticket ? `, ticket ${esc(x.ticket)}` : ""}: ${esc(x.said)}</li>`).join("")}</ul>` : "")
      + (A.holdEnds ? p(`Your user agreement allows a hold of ${t.holdDays} days, which ended ${longDate(A.holdEnds)}.`) : "")
      + p(`Please release ${t.balance ? money(t.balance) : "my funds"} to me, or tell me in writing exactly what you need and why the funds are held, by ${longDate(addDays(today, t.responseDays))}. If you don't, I will file complaints with the Consumer Financial Protection Bureau and state regulators and consider my other options, including small claims court or arbitration as the agreement allows.`)
      + (t.docs.length ? p("Enclosed:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(name);
  }
  function complaintHtml(caseData) {
    const t = read(caseData), A = analysis(caseData);
    return `<h3>CFPB complaint: what happened</h3>`
      + p(`${KINDS[t.kind]}: ${acct(t)}.${t.frozenOn ? ` Frozen on ${longDate(t.frozenOn)}.` : ""}${t.balance ? ` Balance held: ${money(t.balance)}.` : ""}${t.reason ? ` Reason given: ${esc(t.reason)}.` : " No reason given."}`)
      + (t.contacts.length ? p(`I contacted them ${t.contacts.length} time${t.contacts.length === 1 ? "" : "s"}: ${t.contacts.map(x => `${x.on || "[date]"} (${CHANNELS[x.channel].toLowerCase()}${x.ticket ? ` #${esc(x.ticket)}` : ""}): ${esc(x.said)}`).join("; ")}.`) : "")
      + (A.unauthorized ? p(`Unauthorized transfers not credited: ${money(A.unauthorized)}${A.transfers.filter(x => x.reportedOn).length ? `, reported on ${A.transfers.filter(x => x.reportedOn).map(x => x.reportedOn).join(", ")}` : ""}.`) : "")
      + (t.demandSentOn ? p(`I sent a written demand on ${longDate(t.demandSentOn)}.`) : "")
      + p("<strong>What I want:</strong> the release of my funds (and credit for the unauthorized transfers), or a written explanation of exactly what is needed.");
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const base = { type: "deadline", kind: "frozen-account", servedOn: "", method: "", count: 1, done: false };
    for (const x of A.transfers) {
      if (!x.reportedOn && x.reportBy) out.push({ ...base, id: `fz-report-${x.id}`, title: `Report the unauthorized transfer ${x.id} (${money(x.amount)})`, due: x.reportBy, rule: "60 days after the statement that showed it (Regulation E, where it applies)", steps: ["Send the error notice in writing and keep proof."], servedOn: x.statementOn });
      if (x.answerBy) out.push({ ...base, id: `fz-investigate-${x.id}`, title: `Provider's answer or provisional credit due for ${x.id}`, due: x.answerBy, rule: "10 business days after you reported it (Regulation E, where it applies)", steps: ["Ask in writing if there's no answer or credit."], servedOn: x.reportedOn });
    }
    if (A.holdEnds) out.push({ ...base, id: "fz-hold-ends", title: `The ${t.provider || "account"} hold period ends (the agreement's ${t.holdDays} days)`, due: A.holdEnds, rule: "The user agreement's hold period you entered", steps: ["Ask for the funds in writing, citing the agreement."] });
    if (A.respondBy) out.push({ ...base, id: "fz-demand", title: "Answer due on the demand to release the funds", due: A.respondBy, rule: `${t.responseDays} days after the demand`, steps: ["File a CFPB complaint if there's no release."], servedOn: t.demandSentOn });
    return out;
  }

  return { KINDS, CHANNELS, TAG, read, set, addContact, addTransfer, updateTransfer, remove, attachDocs, analysis, warnings, errorNoticeHtml, demandHtml, complaintHtml, deadlineEntries, money, addBusinessDays };
});
