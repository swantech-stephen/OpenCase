// Debt collector letters (#823). Before any lawsuit: each collector, the 30-day window to dispute and ask for
// validation, a log of calls and letters, and flags on contacts the FDCPA and Regulation F limit (calls before 8am or
// after 9pm, after a written stop request, to family or neighbors, collecting while a timely dispute waits for
// validation, more than 7 calls in 7 days). Drafts the dispute, a stop or writing-only letter and a complaint summary
// for the CFPB or the state attorney general. Flags are things to check, not findings. Kept as:
//
//   caseData.debtCollectors = { collectors: [{ id, name, account, amount (cents), creditor, noticeReceivedOn,
//                               disputedOn, validatedOn, stopSentOn, writingOnly }],
//                               contacts: [{ id, collectorId, at: "YYYY-MM-DDTHH:MM", how, who, note }] }
//
// Pure logic with no DOM code, shared by the browser (window.DebtCollectors) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DebtCollectors = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/, AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const arr = v => (Array.isArray(v) ? v : []);
  const DISPUTE_DAYS = 30;

  const HOW = { call: "Phone call", voicemail: "Voicemail", text: "Text message", email: "Email", letter: "Letter", visit: "In person" };
  const WHO = { me: "Me", work: "Me at work", family: "Family member", neighbor: "Neighbor or friend", employer: "My employer" };
  const DATES = ["noticeReceivedOn", "disputedOn", "validatedOn", "stopSentOn", "disputeByPrinted"];

  function read(caseData) {
    const t = caseData && caseData.debtCollectors && typeof caseData.debtCollectors === "object" ? caseData.debtCollectors : {};
    return { collectors: arr(t.collectors), contacts: arr(t.contacts) };
  }
  function store(caseData) {
    if (!caseData.debtCollectors || typeof caseData.debtCollectors !== "object") caseData.debtCollectors = {};
    const t = caseData.debtCollectors; t.collectors = arr(t.collectors); t.contacts = arr(t.contacts);
    return t;
  }
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(p.length)) || 0), 0) + 1}`;

  function cleanCollector(f, base = {}) {
    const out = { ...base };
    for (const k of ["name", "account", "creditor"]) if (f[k] !== undefined) out[k] = str(f[k]);
    if (f.account !== undefined) out.account = str(f.account).replace(/\D/g, "").slice(-4) || str(f.account).slice(-4);
    if (f.amount !== undefined) { const c = cents(f.amount); if (Number.isNaN(c)) return { error: "Amount should be a number, like 1,250.00." }; out.amount = c; }
    for (const k of DATES) if (f[k] !== undefined) { if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` }; out[k] = str(f[k]); }
    if (f.writingOnly !== undefined) out.writingOnly = !(f.writingOnly === false || f.writingOnly === "false");
    return { collector: out };
  }
  function addCollector(caseData, f = {}) {
    if (!str(f.name)) return { error: "Which collector? Use the name on its letter." };
    const t = store(caseData), r = cleanCollector(f, { name: "", account: "", amount: 0, creditor: "", noticeReceivedOn: "", disputedOn: "", validatedOn: "", stopSentOn: "", writingOnly: false });
    if (r.error) return r;
    const c = { id: nextId(t.collectors, "C"), ...r.collector };
    t.collectors.push(c);
    return { collector: c };
  }
  function updateCollector(caseData, id, f = {}) {
    const t = store(caseData), i = t.collectors.findIndex(c => c.id === id);
    if (i < 0) return { error: `No collector ${id}.` };
    const r = cleanCollector(f, t.collectors[i]);
    if (r.error) return r;
    t.collectors[i] = r.collector;
    return { collector: r.collector };
  }
  function addContact(caseData, f = {}) {
    const t = store(caseData);
    if (!t.collectors.some(c => c.id === f.collectorId)) return { error: "Pick the collector first." };
    const at = str(f.at).replace(" ", "T").slice(0, 16);
    if (!AT.test(at)) return { error: "When should be a date and time, YYYY-MM-DDTHH:MM." };
    const how = HOW[f.how] ? f.how : "call", who = WHO[f.who] ? f.who : "me";
    const c = { id: nextId(t.contacts, "K"), collectorId: f.collectorId, at, how, who, note: str(f.note) };
    t.contacts.push(c);
    t.contacts.sort((a, b) => a.at.localeCompare(b.at));
    return { contact: c };
  }
  function remove(caseData, list, id) {
    const t = store(caseData);
    if (!["collectors", "contacts"].includes(list)) return false;
    const before = t[list].length;
    t[list] = t[list].filter(x => x.id !== id);
    if (list === "collectors") t.contacts = t.contacts.filter(x => x.collectorId !== id);
    return t[list].length !== before;
  }

  /** The window to dispute: the date printed on the validation notice, else 30 days from when it was received */
  function window_(c) { return c.disputeByPrinted || (c.noticeReceivedOn ? addDays(c.noticeReceivedOn, DISPUTE_DAYS) : ""); }

  /** Flags on each logged contact: { contactId, collectorId, at, reasons: [] } */
  function flags(caseData) {
    const t = read(caseData), out = [];
    const byId = Object.fromEntries(t.collectors.map(c => [c.id, c]));
    for (const k of t.contacts) {
      const c = byId[k.collectorId]; if (!c) continue;
      const day = k.at.slice(0, 10), hour = Number(k.at.slice(11, 13)), min = Number(k.at.slice(14, 16));
      const reasons = [], spoken = ["call", "voicemail", "text", "visit"].includes(k.how);
      if (spoken && (hour < 8 || hour > 21 || (hour === 21 && min > 0))) reasons.push("Contact before 8am or after 9pm (15 U.S.C. § 1692c(a)(1))");
      if (c.stopSentOn && day > c.stopSentOn && k.how !== "letter") reasons.push(`Contact after the written stop request of ${c.stopSentOn} (§ 1692c(c))`);
      if (c.writingOnly && !c.stopSentOn && c.disputedOn && day > c.disputedOn && spoken) reasons.push("A call or visit after you asked for writing only");
      if (["family", "neighbor", "employer"].includes(k.who)) reasons.push(`Contact with ${WHO[k.who].toLowerCase()}: collectors may usually ask third parties only for your location, once (§ 1692b)`);
      if (k.who === "work" && c.writingOnly) reasons.push("Contact at work after you asked them not to (§ 1692c(a)(3))");
      const w = window_(c);
      if (c.disputedOn && w && c.disputedOn <= w && !c.validatedOn && day > c.disputedOn) reasons.push(`Collecting after your timely dispute of ${c.disputedOn}, before validation was sent (§ 1692g(b))`);
      if (k.how === "call") {
        const from = addDays(day, -6), n = t.contacts.filter(x => x.collectorId === c.id && x.how === "call" && x.at.slice(0, 10) >= from && x.at <= k.at).length;
        if (n > 7) reasons.push(`Call number ${n} in 7 days (Reg F, 12 CFR 1006.14(b)(2))`);
      }
      if (reasons.length) out.push({ contactId: k.id, collectorId: c.id, at: k.at, reasons });
    }
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [], fl = flags(caseData);
    for (const c of t.collectors) {
      const w = window_(c);
      if (!c.noticeReceivedOn && !c.disputeByPrinted) out.push(`${c.name}: enter when you got its first letter (the validation notice); the 30-day dispute window counts from then.`);
      else if (!c.disputedOn) out.push(w >= today ? `${c.name}: dispute in writing by ${longDate(w)} to make collection stop until it validates the debt.` : `${c.name}: the 30-day window ended ${longDate(w)}. You can still dispute; the collector just doesn't have to pause.`);
      else if (!c.validatedOn) out.push(`${c.name}: disputed ${c.disputedOn}; no validation logged yet.`);
      if (c.amount && c.creditor === "") out.push(`${c.name}: the notice should name the original creditor; ask for it in the dispute.`);
    }
    if (fl.length) {
      const first = fl[0].at.slice(0, 10), limit = addDays(first, 365);
      out.push(`${fl.length} contact${fl.length === 1 ? "" : "s"} flagged to check. FDCPA claims generally must be filed within 1 year of the violation (§ 1692k(d)); the earliest flagged is ${longDate(first)}, so about ${longDate(limit)}.`);
    }
    out.push("Keep copies of every letter, and send disputes by certified mail with return receipt.");
    return out;
  }

  const letter = (body, { name = "", date = todayIso(), c }) => `<p>${esc(longDate(date))}</p>
<p>${esc(c.name)}<br>[Address from its letter]</p>
<p><strong>Re: Account ending ${esc(c.account || "[last 4]")}${c.amount ? `, ${money(c.amount)} claimed` : ""}</strong><br>Sent by certified mail, return receipt requested</p>
${body}
<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]</p>`;

  function disputeHtml(caseData, collectorId, opts = {}) {
    const c = read(caseData).collectors.find(x => x.id === collectorId);
    if (!c) return "";
    return letter(`<p>I dispute this debt${c.noticeReceivedOn ? `, and this letter is sent within 30 days of receiving your notice dated on or about ${esc(longDate(c.noticeReceivedOn))}` : ""}. Under 15 U.S.C. § 1692g(b), please stop collection until you send verification, including:</p>
<ol><li>The name and address of the original creditor${c.creditor ? ` (you identify it as ${esc(c.creditor)})` : ""}.</li>
<li>An itemization of the amount: principal, interest, fees and payments since the itemization date.</li>
<li>Proof that you or your client owns or may collect this account, and a copy of the agreement.</li>
<li>The date of the last payment.</li></ol>
<p>${c.writingOnly ? "Please contact me only in writing. " : ""}Do not report this debt to a credit bureau without noting that it is disputed (§ 1692e(8)).</p>`, { ...opts, c });
  }
  function stopHtml(caseData, collectorId, { writingOnly = false, ...opts } = {}) {
    const c = read(caseData).collectors.find(x => x.id === collectorId);
    if (!c) return "";
    return letter(writingOnly
      ? `<p>Please contact me about this account only in writing, at the address below. Calls to me, at work or to anyone else are inconvenient for me (15 U.S.C. § 1692c(a)(1), (a)(3)).</p>`
      : `<p>Under 15 U.S.C. § 1692c(c), I ask that you stop all communication with me about this account, except to tell me that you are ending collection or that you or the creditor will take a specific action.</p>`, { ...opts, c });
  }
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), fl = flags(caseData), byId = Object.fromEntries(t.collectors.map(c => [c.id, c]));
    const rows = fl.map(f => { const k = t.contacts.find(x => x.id === f.contactId); return `<li><strong>${esc(f.at.replace("T", " "))}</strong>, ${esc(byId[f.collectorId].name)}: ${esc(HOW[k.how].toLowerCase())} to ${esc(WHO[k.who].toLowerCase())}${k.note ? ` (${esc(k.note)})` : ""}. ${f.reasons.map(esc).join("; ")}.</li>`; }).join("");
    return `<h2>Summary for a complaint to the CFPB or the state attorney general</h2>
<p>${esc(name || "[Your name]")} — collectors: ${t.collectors.map(c => `${esc(c.name)}${c.account ? ` (account ending ${esc(c.account)})` : ""}${c.disputedOn ? `, disputed ${esc(c.disputedOn)}` : ""}${c.stopSentOn ? `, asked to stop ${esc(c.stopSentOn)}` : ""}`).join("; ") || "none listed"}.</p>
${rows ? `<p>Contacts to look into:</p><ol>${rows}</ol>` : "<p>No contacts flagged.</p>"}
<p>Copies of letters and the call log are attached. The complaint can be filed at consumerfinance.gov/complaint.</p>
<p><em>The flags are things to check, not findings. Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return read(caseData).collectors.filter(c => window_(c) && !c.disputedOn && window_(c) >= today).map(c => ({
      id: `debt-collector-${c.id}`, type: "filing", kind: "debt-collector", title: `Dispute the debt with ${c.name}`, due: window_(c),
      rule: c.disputeByPrinted ? `The dispute date printed on ${c.name}'s validation notice (15 U.S.C. § 1692g)` : "15 U.S.C. § 1692g: 30 days after receiving the validation notice", steps: ["Send the dispute by certified mail and keep the receipt."],
      servedOn: c.noticeReceivedOn, method: "", count: 1, done: false }));
  }

  return { HOW, WHO, DISPUTE_DAYS, read, addCollector, updateCollector, addContact, remove, disputeBy: window_, flags, warnings, disputeHtml, stopHtml, complaintHtml, deadlineEntries, money };
});
