// Insurance claim (#786). After a car accident or property damage, many people deal with an insurer before (or instead
// of) suing. This keeps the policy and the adjuster, a log of every contact and what was promised, the damages from
// Damages for a demand letter with a date to answer, and the offers (kept in Settlement so both lists agree). It
// reminds that talking to an insurer doesn't stop the time limit to sue (Time limits to file). Kept as:
//
//   caseData.insuranceClaim = { insurer, whose: mine|theirs, kind, claimNumber, policyNumber, adjuster, adjusterContact,
//                               limit, lossOn, reportedOn, demandSentOn, demandDays, demandAmount,
//                               contacts: [{ id, on, how, who, said, promised, followUpOn, done }] }   amounts in cents
//
// Pure logic with no DOM code, shared by the browser (window.InsuranceClaim) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InsuranceClaim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Damages = () => (isNode ? require("./damages") : self.Damages);
  const Settlement = () => (isNode ? require("./settlement") : self.Settlement);
  const Limitations = () => { try { return isNode ? require("./limitations") : self.Limitations; } catch { return null; } };
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Math.abs(Math.round(Number(c) || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (typeof v === "number") return Math.round(v * 100); const m = /\d[\d,]*(?:\.\d+)?/.exec(str(v)); return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : null; };

  const KINDS = { auto: "Car accident", property: "Property damage", injury: "Injury on someone's property", other: "Other" };
  const HOW = { phone: "Phone", email: "Email", letter: "Letter", portal: "Online portal", inPerson: "In person" };

  function state(caseData) {
    const s = caseData.insuranceClaim && typeof caseData.insuranceClaim === "object" && !Array.isArray(caseData.insuranceClaim) ? caseData.insuranceClaim : {};
    if (!Array.isArray(s.contacts)) s.contacts = [];
    caseData.insuranceClaim = s;
    return s;
  }
  const read = caseData => { const s = (caseData && caseData.insuranceClaim) || {}; return { ...s, contacts: Array.isArray(s.contacts) ? s.contacts : [] }; };

  function set(caseData, fields = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const s = state(caseData);
    for (const k of ["insurer", "claimNumber", "policyNumber", "adjuster", "adjusterContact"]) if (k in fields) s[k] = str(fields[k]).slice(0, 200);
    if ("whose" in fields) { if (!["mine", "theirs"].includes(fields.whose)) return { error: "whose is mine or theirs." }; s.whose = fields.whose; }
    if ("kind" in fields) { if (!(fields.kind in KINDS)) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` }; s.kind = fields.kind; }
    for (const k of ["limit", "demandAmount"]) {
      if (!(k in fields)) continue;
      const c = str(fields[k]) ? cents(fields[k]) : 0;
      if (c == null) return { error: `${k === "limit" ? "The policy limit" : "The demand"} should be an amount like 25000.` };
      s[k] = c;
    }
    if ("demandDays" in fields) { const n = Number(fields.demandDays); if (!(n >= 1 && n <= 120)) return { error: "Days to answer the demand should be 1 to 120." }; s.demandDays = Math.round(n); }
    for (const k of ["lossOn", "reportedOn", "demandSentOn"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (v && !ISO.test(v)) return { error: `${k} must be a date (YYYY-MM-DD).` };
      s[k] = v;
    }
    return { state: s };
  }

  function logContact(caseData, { on, how = "phone", who = "", said = "", promised = "", followUpOn = "" } = {}) {
    if (!ISO.test(str(on))) return { error: "When was the contact? (YYYY-MM-DD)" };
    if (!(how in HOW)) return { error: `how is one of ${Object.keys(HOW).join(", ")}.` };
    if (!str(said) && !str(promised)) return { error: "Write what was said or promised." };
    if (str(followUpOn) && !ISO.test(str(followUpOn))) return { error: "followUpOn must be a date (YYYY-MM-DD)." };
    const s = state(caseData);
    const id = `K${s.contacts.reduce((m, c) => Math.max(m, Number(String(c.id).slice(1)) || 0), 0) + 1}`;
    const c = { id, on: str(on), how, who: str(who).slice(0, 120), said: str(said).slice(0, 1000), promised: str(promised).slice(0, 400), followUpOn: str(followUpOn), done: false };
    s.contacts.push(c);
    s.contacts.sort((a, b) => a.on.localeCompare(b.on));
    return { contact: c };
  }
  function markDone(caseData, id, done = true) {
    const c = state(caseData).contacts.find(x => x.id === id);
    if (!c) return { error: `No contact ${id}.` };
    c.done = !!done;
    return { contact: c };
  }

  /** Damages from the Damages table: { principal, lines } */
  function damages(caseData) {
    const D = Damages();
    if (!caseData.damages) return { principal: 0, lines: [] };
    const lines = D.kept(caseData);
    return { principal: lines.reduce((t, l) => t + l.amount, 0), lines };
  }

  /** The earliest unfiled last day to sue from Time limits to file, if any */
  function timeLimit(caseData, { today = todayIso() } = {}) {
    const L = Limitations();
    if (!L || !Array.isArray(caseData.counts) || !caseData.counts.length) return "";
    try { return L.all(caseData, { now: Date.parse(`${today}T12:00:00Z`) }).filter(r => r.lastDay && !r.filed).map(r => r.lastDay).sort()[0] || ""; } catch { return ""; }
  }

  const demandDue = s => (ISO.test(str(s.demandSentOn)) ? addDays(s.demandSentOn, s.demandDays || 30) : "");

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), out = [], dmg = damages(caseData);
    if (!s.claimNumber) out.push("Report the claim and write down the claim number and the adjuster's name, phone and email.");
    if (s.whose === "theirs") out.push("You don't have to give the other driver's insurer a recorded statement; you can answer in writing. Stick to facts and don't guess about injuries or fault.");
    const open = s.contacts.filter(c => c.followUpOn && !c.done);
    open.filter(c => c.followUpOn < today).forEach(c => out.push(`Follow up: ${c.who || "the adjuster"} promised "${c.promised || c.said}" (${longDate(c.on)}); due ${longDate(c.followUpOn)}.`));
    if (s.contacts.some(c => c.how === "phone") && !s.contacts.some(c => c.how === "email" || c.how === "letter")) out.push("Confirm phone calls in an email the same day (\"As we discussed…\") so there's a written record.");
    if (!dmg.lines.length) out.push("Add repair estimates, medical bills, rental car, lost wages and other losses in Damages so the demand adds them up.");
    const ask = s.demandAmount || dmg.principal;
    if (s.limit && ask > s.limit) out.push(`What you're asking (${money(ask)}) is more than the policy limit (${money(s.limit)}). A clear, time-limited demand for the limit, with the proof attached, can matter later in some states if the insurer refuses a reasonable chance to settle; the rules vary by state.`);
    const due = demandDue(s);
    if (due) out.push(due >= today ? `They should answer the demand by ${longDate(due)}.` : `The demand's answer date passed on ${longDate(due)}${(Settlement().offers(caseData) || []).some(o => o.from === "them" && o.date >= s.demandSentOn) ? "" : " with no offer logged"}.`);
    const lim = timeLimit(caseData, { today });
    out.push(lim ? `Talking to an insurer doesn't stop the time limit to sue: the earliest listed last day to file is ${longDate(lim)}.` : "Talking to an insurer doesn't stop the time limit to sue. Add your claims and check Time limits to file.");
    return out;
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), dmg = damages(caseData), D = Damages();
    const ask = s.demandAmount || dmg.principal, days = s.demandDays || 30;
    const cell = "border: 1px solid #000; padding: 3px 6px;";
    const p = x => `<p>${x}</p>`;
    return [
      p(esc(longDate(today))), p(`To: ${esc(s.adjuster ? `${s.adjuster}, ` : "")}${esc(s.insurer || "[insurance company]")}`),
      p(`<strong>Re: Claim ${esc(s.claimNumber || "[claim number]")}${s.policyNumber ? `, policy ${esc(s.policyNumber)}` : ""}${s.lossOn ? `; date of loss ${esc(longDate(s.lossOn))}` : ""}</strong>`),
      p(`I write about my claim for the ${esc((KINDS[s.kind] || "loss").toLowerCase())}${s.lossOn ? ` on ${esc(longDate(s.lossOn))}` : ""}. ${s.whose === "theirs" ? "Your insured is responsible for my losses." : "My losses are covered under the policy."}`),
      dmg.lines.length ? `<table style="width: 100%; border-collapse: collapse; font-size: 11pt;"><tr><th style="${cell}">Loss</th><th style="${cell}">Date</th><th style="${cell}">Amount</th><th style="${cell}">Proof</th></tr>${dmg.lines.map(l => `<tr><td style="${cell}">${esc(l.description || l.category)}</td><td style="${cell}">${esc(longDate(l.date))}</td><td style="${cell} text-align: right;">${D.money(l.amount)}</td><td style="${cell}">${esc(l.cite)}</td></tr>`).join("")}<tr><td style="${cell}" colspan="2"><strong>Total</strong></td><td style="${cell} text-align: right;"><strong>${D.money(dmg.principal)}</strong></td><td style="${cell}"></td></tr></table>` : p("[List each loss with its amount and proof.]"),
      p(`I demand ${money(ask)} to resolve this claim${s.limit && ask >= s.limit ? ", the limit of the policy" : ""}. Please respond in writing within ${days} days of this letter. Copies of the bills, estimates and records are enclosed.`),
      p(`Sincerely,<br><br>${esc(name || "[your name]")}`)
    ].join("");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), out = [];
    const due = demandDue(s);
    if (due && due >= addDays(today, -14)) out.push({ id: "insurance-demand", type: "watch", kind: "insurance-demand", title: `${s.insurer || "Insurer"}: answer to the demand due`, due, rule: `${s.demandDays || 30} days stated in the demand letter`, steps: ["Log their answer or offer.", "If none, follow up in writing."], servedOn: s.demandSentOn, method: "", count: 1, done: false });
    s.contacts.filter(c => c.followUpOn && !c.done).forEach(c => out.push({ id: `insurance-${c.id}`, type: "watch", kind: "insurance-followup", title: `Follow up with ${c.who || s.adjuster || "the adjuster"}: ${(c.promised || c.said).slice(0, 60)}`, due: c.followUpOn, rule: `Promised ${longDate(c.on)}`, steps: ["Call or email and note the answer in the contact log."], servedOn: c.on, method: "", count: 1, done: false }));
    return out;
  }

  return { KINDS, HOW, money, state, read, set, logContact, markDone, damages, timeLimit, demandDue, warnings, demandHtml, deadlineEntries };
});
