// Pre-suit notices (issue #668): some claims fail unless a notice went out before suit, or an affidavit was filed with
// the complaint. Georgia's ante litem notice to a city (O.C.G.A. § 36-33-5, six months) or county (§ 36-11-1, twelve
// months); the Georgia Tort Claims Act notice to the state (§ 50-21-26, twelve months, then 90 days before suit);
// the federal administrative claim under the FTCA (28 U.S.C. §§ 2401(b), 2675); and the expert affidavit with a
// professional malpractice complaint (§ 9-11-9.1). Says which may apply, the dates, and drafts the notice.
// Pure logic shared with the tests.
//
//   caseData.presuit = [{ id: "PN1", rule, recipient, incidentOn, sentOn, method, receivedOn, deniedOn, place, injury, amount, done }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PresuitNotices = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  function addMonths(d, n) {
    const [y, m, day] = d.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(day, last));
    return t.toISOString().slice(0, 10);
  }
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

  // months: time to give notice from the incident; waitDays: days after the notice before suit may be filed
  const RULES = {
    "ga-city": { label: "Ante litem notice to a Georgia city", cite: "O.C.G.A. § 36-33-5", months: 6, waitDays: 30, law: "GA",
      content: "the time, place and extent of the injury, the negligence that caused it, and the specific amount of money damages sought",
      howToSend: "Present it in writing to the mayor or the city council (governing authority), and keep proof of delivery.",
      waitNote: "Suit may be filed after the city acts on the claim or 30 days pass." },
    "ga-county": { label: "Notice of claim to a Georgia county", cite: "O.C.G.A. § 36-11-1", months: 12, waitDays: 0, law: "GA",
      content: "the claim and the amount, with the facts it rests on",
      howToSend: "Present it in writing to the county governing authority (the board of commissioners), and keep proof of delivery.",
      waitNote: "" },
    "ga-state": { label: "Georgia Tort Claims Act notice to the State", cite: "O.C.G.A. § 50-21-26", months: 12, waitDays: 90, law: "GA",
      content: "the name of the state agency, the time, place and nature of the loss, the acts or omissions that caused it, the nature of the loss, and the amount of the loss claimed",
      howToSend: "Deliver it by certified mail, return receipt requested, or by hand (with a receipt) to the Risk Management Division of the Department of Administrative Services, with a copy to the state agency involved.",
      waitNote: "Suit may not be filed until the claim is denied or 90 days pass after the notice, whichever comes first." },
    "ftca": { label: "Federal administrative claim (FTCA, Standard Form 95)", cite: "28 U.S.C. §§ 2401(b), 2675(a)", months: 24, waitDays: 183, law: "US",
      content: "the facts of the incident, the injury or loss, and a sum certain in damages",
      howToSend: "Send Standard Form 95 (or another written notice with a sum certain) to the federal agency whose employee was involved, and keep proof of receipt.",
      waitNote: "Suit may be filed after the agency denies the claim in writing, or after six months with no decision; after a denial, suit must be filed within six months." },
    "expert-affidavit": { label: "Expert affidavit with a professional malpractice complaint", cite: "O.C.G.A. § 9-11-9.1", months: 0, waitDays: 0, law: "GA",
      content: "at least one negligent act or omission claimed to exist and the factual basis for each claim, by an expert competent to testify",
      howToSend: "File the affidavit with the complaint. If the limitations period ends within 10 days and the affidavit can't be prepared in time, the complaint must say so, and the affidavit is due within 45 days.",
      waitNote: "" }
  };

  const GOV = [
    { rx: /\bcity of\b|\btown of\b|\bmunicipal|\bpolice department\b/i, rule: "ga-city" },
    { rx: /\bcounty\b|board of commissioners|sheriff/i, rule: "ga-county" },
    { rx: /\bstate of georgia\b|georgia department|department of (transportation|corrections|human services)|\bboard of regents\b|georgia (state )?patrol/i, rule: "ga-state" },
    { rx: /\bunited states\b|\bu\.?s\.? (postal|army|navy|air force|department)|veterans affairs|\bVA medical|federal (agency|employee|government)/i, rule: "ftca" }
  ];
  const MALPRACTICE = /malpractice|professional negligence|standard of care|medical negligence|legal malpractice|negligent (treatment|diagnosis|surgery)|architect|engineer|accountant|nurse|physician|surgeon|dentist/i;

  /** Which rules may apply, from the defendant's name and the counts: [{ rule, why }] */
  function suggestions(caseData) {
    const info = caseData.caseInfo || {};
    const names = [str(info.defendant), ...(Array.isArray(caseData.people) ? caseData.people.filter(p => p && /defendant|opposing/i.test(str(p.role))).map(p => str(p.name)) : [])].join(" ; ");
    const out = [];
    for (const g of GOV) if (g.rx.test(names)) {
      if (g.rule.startsWith("ga-") && str(info.jurisdiction) && !["GA", "US"].includes(str(info.jurisdiction).toUpperCase())) continue;
      out.push({ rule: g.rule, why: `A defendant looks like ${g.rule === "ftca" ? "the federal government or its agency" : g.rule === "ga-state" ? "the State or a state agency" : g.rule === "ga-county" ? "a county" : "a city"}: ${names.match(g.rx)[0]}.` });
    }
    const counts = (Array.isArray(caseData.counts) ? caseData.counts : []).map(c => `${str(c && c.title)} ${str(c && c.description)}`).join(" ");
    if (MALPRACTICE.test(counts) && (!str(info.jurisdiction) || str(info.jurisdiction).toUpperCase() === "GA")) out.push({ rule: "expert-affidavit", why: `A count reads like professional malpractice (${counts.match(MALPRACTICE)[0]}).` });
    return out;
  }

  const list = caseData => (Array.isArray(caseData.presuit) ? caseData.presuit : (caseData.presuit = []));
  const find = (caseData, id) => list(caseData).find(n => str(n.id).toLowerCase() === str(id).trim().toLowerCase()) || null;
  function add(caseData, f = {}) {
    if (!RULES[f.rule]) return { error: `Pick which notice: ${Object.keys(RULES).join(", ")}.` };
    const n = list(caseData).reduce((m, x) => Math.max(m, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1;
    const notice = { id: `PN${n}`, rule: f.rule, recipient: "", incidentOn: "", sentOn: "", method: "", receivedOn: "", deniedOn: "", place: "", injury: "", amount: 0, done: false };
    list(caseData).push(notice);
    return edit(caseData, notice.id, f);
  }
  function edit(caseData, id, f = {}) {
    const n = find(caseData, id);
    if (!n) return { error: `No notice ${id}.` };
    if ("rule" in f && RULES[f.rule]) n.rule = f.rule;
    for (const k of ["incidentOn", "sentOn", "receivedOn", "deniedOn"]) if (k in f) n[k] = iso(f[k]);
    for (const k of ["recipient", "method", "place"]) if (k in f) n[k] = str(f[k]).trim().slice(0, 300);
    if ("injury" in f) n.injury = str(f.injury).trim().slice(0, 3000);
    if ("amount" in f) { const a = Number(str(f.amount).replace(/[$,\s]/g, "")); n.amount = a > 0 ? Math.round(a * 100) / 100 : 0; }
    if ("done" in f) n.done = f.done === true || f.done === "true" || f.done === "on";
    return { notice: n };
  }

  /** { noticeBy, suitFrom, suitBy } for a notice */
  function dates(n) {
    const r = RULES[n.rule];
    if (!r) return { noticeBy: "", suitFrom: "", suitBy: "" };
    const noticeBy = r.months && n.incidentOn ? addMonths(n.incidentOn, r.months) : "";
    const presented = n.receivedOn || n.sentOn;
    let suitFrom = presented && r.waitDays ? addDays(presented, r.waitDays) : "";
    if (n.deniedOn && (!suitFrom || n.deniedOn < suitFrom)) suitFrom = n.deniedOn;
    const suitBy = n.rule === "ftca" && n.deniedOn ? addMonths(n.deniedOn, 6) : "";
    return { noticeBy, suitFrom, suitBy };
  }

  function missing(n, { today = todayIso() } = {}) {
    const r = RULES[n.rule], d = dates(n), out = [];
    if (!r) return ["Pick which notice."];
    if (n.rule === "expert-affidavit") {
      if (!n.done) out.push("Get an affidavit from a qualified expert to file with the complaint.");
      return out;
    }
    if (!n.incidentOn) out.push("Enter the date of the incident; the time to give notice runs from it.");
    if (!n.recipient) out.push("Who receives it? " + r.howToSend);
    if (!n.injury) out.push(`Describe ${r.content}.`);
    if (!n.amount && n.rule !== "ga-county") out.push(`State a specific amount${n.rule === "ftca" ? " (a sum certain)" : ""}; a notice without one can be held insufficient.`);
    if (!n.sentOn && d.noticeBy && today > d.noticeBy) out.push(`The time to give notice ended ${long(d.noticeBy)} (${r.cite}).`);
    if (n.sentOn && !n.receivedOn && !/certified|hand|receipt/i.test(n.method)) out.push("Keep proof of delivery (certified mail return receipt or a signed receipt).");
    return out;
  }

  /** The notice letter */
  function noticeHtml(caseData, id, { claimant = "", address = "", today = todayIso() } = {}) {
    const n = find(caseData, id);
    if (!n) return "";
    const r = RULES[n.rule];
    const p = t => `<p style="margin: 0 0 12px;">${t}</p>`;
    const money = n.amount ? `$${n.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "[a specific amount]";
    return [
      p(esc(long(today))),
      p(`<strong>${n.rule === "ftca" ? "CLAIM FOR DAMAGE, INJURY, OR DEATH" : "NOTICE OF CLAIM"}</strong><br>${esc(r.cite)}`),
      p(`To: ${esc(n.recipient) || "[recipient]"}`),
      p(`${esc(claimant) || "[Claimant]"}${address ? `, of ${esc(address)},` : ""} gives notice of the following claim under ${esc(r.cite)}.`),
      p(`<strong>Time:</strong> ${esc(long(n.incidentOn)) || "[date]"}.`),
      p(`<strong>Place:</strong> ${esc(n.place) || "[place]"}.`),
      p(`<strong>What happened and the injury or loss:</strong> ${esc(n.injury) || "[describe what happened, what caused it, and the injury or loss]"}`),
      p(`<strong>Amount claimed:</strong> ${money}.`),
      n.rule === "ftca" ? p("Standard Form 95 is attached. Please acknowledge receipt.") : p("Please acknowledge receipt of this notice."),
      `<p style="margin: 36px 0 0;">______________________________<br>${esc(claimant) || "[Claimant]"}</p>`
    ].join("");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    for (const n of Array.isArray(caseData.presuit) ? caseData.presuit : []) {
      if (!n || n.done || !RULES[n.rule]) continue;
      const r = RULES[n.rule], d = dates(n);
      if (!n.sentOn && d.noticeBy && d.noticeBy >= today) out.push({ id: `presuit-${n.id}`, type: "event", kind: "presuit-notice", title: `Give notice: ${r.label}`, due: d.noticeBy,
        rule: `${r.months} months from the incident (${r.cite})`, steps: [r.howToSend], servedOn: n.incidentOn, method: "", count: 1, done: false });
      if (d.suitFrom && d.suitFrom >= today) out.push({ id: `presuit-wait-${n.id}`, type: "event", kind: "presuit-wait", title: `Earliest day to file suit (${r.label})`, due: d.suitFrom,
        rule: r.waitNote, steps: ["Don't file before this date."], servedOn: n.receivedOn || n.sentOn, method: "", count: 1, done: false });
      if (d.suitBy && d.suitBy >= today) out.push({ id: `presuit-suit-${n.id}`, type: "event", kind: "presuit-suit", title: "Last day to sue after the FTCA denial", due: d.suitBy,
        rule: "Six months from the mailing of the denial (28 U.S.C. § 2401(b))", steps: ["File suit in federal district court."], servedOn: n.deniedOn, method: "", count: 1, done: false });
    }
    return out;
  }

  return { RULES, suggestions, list, find, add, edit, dates, missing, noticeHtml, deadlineEntries };
});
