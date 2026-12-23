// Auto repair shop dispute (#912). A shop charged more than the estimate, did work nobody approved, didn't do the work,
// did it badly, won't return the old parts, or holds the car until the bill is paid. Records the estimate, each charge and
// who approved it, and the contacts; flags charges above the written estimate with no recorded OK. Many states require a
// written estimate and consent for extra work (for example California's Automotive Repair Act, Bus. & Prof. Code § 9884.9),
// and most let a shop keep the car under a repair lien until paid, so paying "under protest" gets the car back while the
// dispute goes on. Kept as:
//
//   caseData.autoRepair = { shop, address, state, car, estimate (cents), estimateWritten, estimateOn, paidOn, paidBy: card|cash|check|other|"",
//     paidUnderProtest, carHeld, demandSentOn, demandDays, problems: [keys], notes,
//     lines: [{ id, desc, amount (cents), approved: written|verbal|none, approvedOn }],
//     events: [{ id, date, kind: call|visit|letter|email|other, who, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.AutoRepair) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AutoRepair = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const PROBLEMS = {
    overcharge: "Charged more than the estimate",
    unauthorized: "Work I didn't approve",
    notdone: "Work charged but not done",
    poor: "Work done badly; the problem is still there or got worse",
    parts: "Won't return the old parts, or used parts sold as new",
    held: "Holding my car until I pay",
    damage: "The car was damaged at the shop",
    other: "Something else"
  };
  const APPROVED = { written: "Approved in writing", verbal: "Approved by phone or in person", none: "Not approved" };
  const PAID = { card: "Credit or debit card", cash: "Cash", check: "Check", other: "Other" };
  const EVENT = { call: "Call", visit: "Visit", letter: "Letter", email: "Email or text", other: "Other" };
  const CARD_DISPUTE_DAYS = 60;
  const DATES = ["estimateOn", "paidOn", "demandSentOn"];
  const TEXT = ["shop", "address", "car", "notes"];

  function read(caseData) {
    const t = caseData && caseData.autoRepair && typeof caseData.autoRepair === "object" ? caseData.autoRepair : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), estimate: amount(t.estimate), estimateWritten: t.estimateWritten === true,
      paidBy: PAID[t.paidBy] ? t.paidBy : "", paidUnderProtest: t.paidUnderProtest === true, carHeld: t.carHeld === true,
      demandDays: Number(t.demandDays) > 0 ? Math.min(90, Math.round(Number(t.demandDays))) : 14,
      problems: (Array.isArray(t.problems) ? t.problems : []).filter(k => PROBLEMS[k]),
      lines: (Array.isArray(t.lines) ? t.lines : []).filter(x => x && typeof x === "object" && str(x.desc)).map(x => ({ id: str(x.id), desc: str(x.desc), amount: amount(x.amount), approved: APPROVED[x.approved] ? x.approved : "none", approvedOn: ISO.test(str(x.approvedOn)) ? str(x.approvedOn) : "" })),
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), kind: EVENT[x.kind] ? x.kind : "other", who: str(x.who), said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.autoRepair = t; return t; };

  /** Money in dollars; problems is a list of keys. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("paidBy" in f && str(f.paidBy) && !PAID[f.paidBy]) return { error: `paidBy is one of: ${Object.keys(PAID).join(", ")}.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    if ("problems" in f) { const bad = (Array.isArray(f.problems) ? f.problems : []).find(k => !PROBLEMS[k]); if (bad) return { error: `problems are: ${Object.keys(PROBLEMS).join(", ")}.` }; t.problems = [...new Set(f.problems)]; }
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("estimate" in f) t.estimate = dollars(f.estimate);
    if ("paidBy" in f) t.paidBy = str(f.paidBy);
    ["estimateWritten", "paidUnderProtest", "carHeld"].forEach(k => { if (k in f) t[k] = f[k] === true || f[k] === "true"; });
    if ("demandDays" in f) t.demandDays = Number(f.demandDays) > 0 ? Math.min(90, Math.round(Number(f.demandDays))) : 14;
    return { record: save(caseData, t) };
  }
  function toggleProblem(caseData, key, on) {
    if (!PROBLEMS[key]) return { error: `No problem ${key}.` };
    const t = read(caseData), has = t.problems.includes(key), want = on === undefined ? !has : !!on;
    return set(caseData, { problems: want ? [...t.problems, key] : t.problems.filter(k => k !== key) });
  }
  /** A charge on the invoice: { desc, amount (dollars), approved, approvedOn } */
  function addLine(caseData, f = {}) {
    if (!str(f.desc)) return { error: "Describe the charge." };
    if (!dollars(f.amount)) return { error: "Give the amount charged." };
    if (str(f.approved) && !APPROVED[f.approved]) return { error: `approved is one of: ${Object.keys(APPROVED).join(", ")}.` };
    if (str(f.approvedOn) && !ISO.test(str(f.approvedOn))) return { error: "approvedOn should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: id(), desc: str(f.desc), amount: dollars(f.amount), approved: str(f.approved) || "none", approvedOn: str(f.approvedOn) };
    t.lines.push(x); save(caseData, t);
    return { line: x };
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (str(f.kind) && !EVENT[f.kind]) return { error: `kind is one of: ${Object.keys(EVENT).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), kind: str(f.kind) || "call", who: str(f.who), said: str(f.said) };
    t.events.push(x); save(caseData, t);
    return { event: x };
  }
  function remove(caseData, rid) {
    const t = read(caseData), n = t.lines.length + t.events.length;
    t.lines = t.lines.filter(x => x.id !== rid); t.events = t.events.filter(x => x.id !== rid);
    if (t.lines.length + t.events.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** Totals of the charges, and how far they go past the estimate */
  function totals(caseData) {
    const t = read(caseData), sum = a => a.reduce((s, x) => s + x.amount, 0);
    const charged = sum(t.lines), notApproved = sum(t.lines.filter(x => x.approved === "none")), verbal = sum(t.lines.filter(x => x.approved === "verbal"));
    return { charged, notApproved, verbal, overEstimate: t.estimate && charged > t.estimate ? charged - t.estimate : 0 };
  }
  function dates(caseData) {
    const t = read(caseData);
    return { cardDisputeBy: t.paidBy === "card" && t.paidOn ? addDays(t.paidOn, CARD_DISPUTE_DAYS) : "", demandAnswerBy: t.demandSentOn ? addDays(t.demandSentOn, t.demandDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = totals(caseData), d = dates(caseData), has = k => t.problems.includes(k), out = [];
    if (!t.problems.length) out.push("Tick what went wrong with the repair.");
    if (s.overEstimate) out.push(`The charges are ${money(s.overEstimate)} over the ${money(t.estimate)} estimate.${t.estimateWritten ? " Many states require your OK before a shop goes over a written estimate; ask the shop to show when you approved the extra." : ""}`);
    if (s.notApproved) out.push(`${money(s.notApproved)} of the charges have no approval recorded. Ask the shop for its record of your authorization (date, time, who, how).`);
    if (s.verbal) out.push(`${money(s.verbal)} was approved by phone or in person. Write down when, who you spoke with and what was said while you remember.`);
    if (!t.estimateWritten) out.push("No written estimate? Many states require one before work starts when you ask for it; check your state's auto repair rules.");
    if (t.carHeld || has("held")) out.push("Most states let a repair shop keep the car until the bill is paid (a repair lien). You can pay to get the car back and write \"paid under protest\" on the receipt or payment, then keep disputing the charges.");
    if (has("parts")) out.push("Ask in writing for the replaced parts back; many states require the shop to return them when asked before the work.");
    if (has("poor") || has("damage")) out.push("Get a second shop's written diagnosis and photos before more work is done. Ask whether the repair has a warranty.");
    if (t.paidBy === "card") out.push(`Paid by card: a billing error dispute generally must reach the card issuer within ${CARD_DISPUTE_DAYS} days after the statement with the charge${d.cardDisputeBy ? ` (to be safe, by ${d.cardDisputeBy})` : ""}.`);
    if (d.demandAnswerBy && d.demandAnswerBy < today) out.push(`The shop's ${t.demandDays} days to answer ended ${d.demandAnswerBy}. Consider a complaint to the state's auto repair or consumer agency, and small claims.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Email or phone]`);
  const carLine = t => `${esc(t.car) || "[year, make and model]"}`;
  const problemList = t => `<ul>${t.problems.map(k => `<li>${esc(PROBLEMS[k])}</li>`).join("") || "<li>[What went wrong]</li>"}</ul>`;
  const lineTable = t => (t.lines.length ? `<table border="1" cellpadding="4" style="border-collapse: collapse;"><tr><th>Charge</th><th>Amount</th><th>Approval</th></tr>${t.lines.map(x => `<tr><td>${esc(x.desc)}</td><td>${money(x.amount)}</td><td>${esc(APPROVED[x.approved])}${x.approvedOn ? `, ${longDate(x.approvedOn)}` : ""}</td></tr>`).join("")}</table>` : "");
  const history = t => (t.events.length ? `${p("Contacts so far:")}<ul>${t.events.map(x => `<li>${longDate(x.date)}, ${EVENT[x.kind].toLowerCase()}${x.who ? ` with ${esc(x.who)}` : ""}${x.said ? `: ${esc(x.said)}` : ""}</li>`).join("")}</ul>` : "");
  const asks = (t, s) => { const a = [];
    if (s.notApproved) a.push(`refund ${money(s.notApproved)} for work I did not approve`);
    else if (s.overEstimate) a.push(`refund ${money(s.overEstimate)} charged over the estimate`);
    if (t.problems.includes("notdone")) a.push("refund the charges for work not done");
    if (t.problems.includes("poor")) a.push("redo the repair at no charge or refund it");
    if (t.problems.includes("damage")) a.push("pay to repair the damage done at the shop");
    if (t.problems.includes("parts")) a.push("return the replaced parts");
    if (t.carHeld && !t.paidUnderProtest) a.push("release my car");
    return a.length ? a : ["make this right"]; };

  function disputeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.shop) || "[Shop]"}<br>${esc(t.address) || "[Address]"}`)}${p(`Re: Repair of my ${carLine(t)}${t.estimateOn ? `, estimate of ${longDate(t.estimateOn)}` : ""}`)}`
      + p("To the shop:")
      + p(`${t.estimate ? `Your ${t.estimateWritten ? "written " : ""}estimate was ${money(t.estimate)}. ` : ""}${s.charged ? `You charged ${money(s.charged)}.` : ""}${t.paidUnderProtest ? " I paid under protest to get my car back and reserve all my rights." : ""}`.trim() || "[Estimate and charges]")
      + p("I dispute the following:") + problemList(t) + lineTable(t) + history(t)
      + p(`Within ${t.demandDays} days, please ${asks(t, s).join("; ")}.`)
      + p("If this isn't resolved, I will file a complaint with the state's consumer protection or auto repair agency and pursue my claim in small claims court.")
      + sign(name);
  }
  function partsHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.shop) || "[Shop]"}<br>${esc(t.address) || "[Address]"}`)}${p(`Re: Records for the repair of my ${carLine(t)}`)}`
      + p("To the shop:")
      + p("Please send me, within 10 days:") + "<ul><li>An itemized invoice listing each part (new, used or rebuilt) and the labor hours for each job</li><li>The written estimate and any record of my authorization for added work: the date, time, the person I spoke with and how</li><li>The parts that were replaced, or a written explanation of why they can't be returned</li><li>Any warranty on the parts and labor</li></ul>"
      + sign(name);
  }
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData);
    return p("<strong>Complaint summary for the state consumer protection or auto repair agency</strong>")
      + `<ul><li>Filed by: ${esc(name) || "[your name]"}</li><li>Shop: ${esc(t.shop) || "[shop]"}${t.address ? `, ${esc(t.address)}` : ""}</li><li>Car: ${carLine(t)}</li>`
      + `<li>Estimate: ${t.estimate ? `${money(t.estimate)}${t.estimateWritten ? " (written)" : ""}` : "[none / amount]"}</li><li>Charged: ${s.charged ? money(s.charged) : "[amount]"}${t.paidUnderProtest ? " (paid under protest)" : ""}</li></ul>`
      + p("What went wrong:") + problemList(t) + lineTable(t) + history(t)
      + p(`What I want: ${asks(t, s).join("; ")}.`) + p("Copies of the estimate, the invoice and my letters are attached.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.autoRepair) return [];
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "auto-repair", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    push("arp-card", `Card dispute for the repair${t.shop ? `: ${t.shop}` : ""}`, d.cardDisputeBy, `${CARD_DISPUTE_DAYS} days after the statement (counted from the payment date to be safe; 15 U.S.C. § 1666)`, ["Send the dispute to the card issuer in writing."]);
    push("arp-demand", `Shop's answer to the dispute is due${t.shop ? `: ${t.shop}` : ""}`, d.demandAnswerBy, `${t.demandDays} days in the letter`, ["If no answer, file the complaint and consider small claims."]);
    return out;
  }

  return { PROBLEMS, APPROVED, PAID, EVENT, read, set, toggleProblem, addLine, addEvent, remove, totals, dates, warnings, disputeHtml, partsHtml, complaintHtml, deadlineEntries, money };
});
