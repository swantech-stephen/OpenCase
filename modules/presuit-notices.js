// Pre-suit notices (issue #668): some claims fail unless a notice went out before suit, or an affidavit was filed with
// the complaint. Georgia's ante litem notice to a city (O.C.G.A. § 36-33-5, six months) or county (§ 36-11-1, twelve
// months); the Georgia Tort Claims Act notice to the state (§ 50-21-26, twelve months, then 90 days before suit);
// the federal administrative claim under the FTCA (28 U.S.C. §§ 2401(b), 2675); and the expert affidavit with a
// professional malpractice complaint (§ 9-11-9.1). Says which may apply, the dates, and drafts the notice.
// Issue #869 adds the notice-of-claim rules of other states (California, New York, Texas, Florida, New Jersey,
// Arizona, Massachusetts, Pennsylvania, Oregon, Colorado, Utah, Minnesota, Virginia) and picks them by the case's
// jurisdiction. Each is a short summary: the statute, a city charter or an ordinance can set other limits.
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
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

  // months or days: time to give notice from the incident; waitDays or waitMonths: time after the notice before suit
  // may be filed; suitMonthsAfterDenial: time to sue after a written denial; suitAfterIncident: { months, days } to sue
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
      waitNote: "" },
    "ca-public": { label: "Government claim to a California public entity", cite: "Cal. Gov. Code §§ 911.2, 912.4, 945.4, 945.6", months: 6, waitDays: 45, suitMonthsAfterDenial: 6, law: "CA",
      content: "the claimant's name and address, the date, place and circumstances of the occurrence, the injury or loss, the names of the public employees who caused it if known, and the amount claimed (or, over $10,000, whether it is a limited civil case)",
      howToSend: "Use the entity's claim form if it has one and deliver or mail it to the clerk, secretary or board of the city, county or agency. Claims for injury to person or crops are due in six months; most others in one year.",
      waitNote: "Suit may be filed after the claim is rejected or 45 days pass with no action; after a written rejection, suit must be filed within six months." },
    "ny-local": { label: "Notice of claim to a New York city, county, town or other local public body", cite: "N.Y. Gen. Mun. Law §§ 50-e, 50-i", days: 90, waitDays: 30, suitAfterIncident: { months: 12, days: 90 }, law: "NY",
      content: "the claimant's name and address, the nature of the claim, the time when, the place where and the manner in which the claim arose, and the items of damage or injuries claimed",
      howToSend: "Serve it, sworn, on the public body by personal delivery or by registered or certified mail (for New York City, it can also be filed online with the Comptroller). The public body may demand an oral examination (a 50-h hearing) before suit.",
      waitNote: "Suit may be filed 30 days after the notice if the claim isn't paid, and must be filed within one year and 90 days of the incident." },
    "ny-state": { label: "Claim or notice of intention against the State of New York (Court of Claims)", cite: "N.Y. Court of Claims Act §§ 10, 11", days: 90, waitDays: 0, law: "NY",
      content: "the time when and the place where the claim arose, the nature of the claim, the items of damage or injuries claimed, and (on a claim) the total sum claimed",
      howToSend: "File the claim with the Clerk of the Court of Claims and serve the Attorney General personally or by certified mail, return receipt requested, within 90 days. A notice of intention served in that time extends the time to file the claim.",
      waitNote: "" },
    "tx-gov": { label: "Notice of claim to a Texas governmental unit", cite: "Tex. Civ. Prac. & Rem. Code § 101.101", months: 6, waitDays: 0, law: "TX",
      content: "the damage or injury claimed, the time and manner of the incident, and the place of the incident",
      howToSend: "Give written notice to the governmental unit. A city charter or ordinance may require notice sooner than six months; check it. Actual knowledge of the injury by the unit can replace formal notice, but don't count on it.",
      waitNote: "" },
    "fl-gov": { label: "Notice of claim to a Florida state agency or subdivision", cite: "Fla. Stat. § 768.28(6)", months: 36, waitMonths: 6, law: "FL",
      content: "the claim in writing, with the claimant's date and place of birth and Social Security number (or federal ID) and any unpaid adjudicated claims over $200 owed to the State",
      howToSend: "Present the claim in writing to the agency; for a claim against the State or one of its agencies, also to the Department of Financial Services. A claim against a city or county needs only the city or county.",
      waitNote: "Suit may be filed after the claim is denied in writing or six months pass with no final action." },
    "nj-public": { label: "Notice of claim to a New Jersey public entity", cite: "N.J.S.A. 59:8-8, 59:8-4", days: 90, waitMonths: 6, suitAfterIncident: { months: 24, days: 0 }, law: "NJ",
      content: "the claimant's name and address, the date, place and circumstances of the occurrence, the injury or loss, the public employees involved if known, and the amount claimed",
      howToSend: "File it with the public entity (for the State, with the Attorney General or the agency), on the entity's form if it has one, and keep proof of delivery. Late notice within a year needs court permission.",
      waitNote: "Suit may not be filed until six months after the entity receives the notice, and must be filed within two years of the incident." },
    "az-public": { label: "Notice of claim to an Arizona public entity or employee", cite: "A.R.S. §§ 12-821.01, 12-821", days: 180, waitDays: 60, suitAfterIncident: { months: 12, days: 0 }, law: "AZ",
      content: "facts sufficient for the entity to understand the basis of liability, a specific amount for which the claim can be settled, and the facts supporting that amount",
      howToSend: "Serve it on the person authorized to accept service for the entity (for example the city clerk or the clerk of the board of supervisors), and on each employee named.",
      waitNote: "The claim is denied if not answered in 60 days; suit must be filed within one year of the incident." },
    "ma-public": { label: "Presentment of a claim to a Massachusetts public employer", cite: "M.G.L. c. 258, § 4", months: 24, waitMonths: 6, suitAfterIncident: { months: 36, days: 0 }, law: "MA",
      content: "the claim in writing, with the facts, the injury and the amount",
      howToSend: "Present it in writing to the executive officer of the public employer (for a city, the mayor or city manager; for the Commonwealth, the Attorney General), and keep proof of delivery.",
      waitNote: "Suit may be filed after the claim is denied in writing or six months pass; it must be filed within three years of the incident." },
    "pa-local": { label: "Notice to a Pennsylvania government unit", cite: "42 Pa.C.S. § 5522", months: 6, waitDays: 0, law: "PA",
      content: "the name and address of the claimant and of the attorney, the date and hour of the accident, the approximate location, the name and address of any attending doctor, and the injury",
      howToSend: "File the written statement in the office of the government unit (and with the Attorney General for a Commonwealth agency).",
      waitNote: "" },
    "or-public": { label: "Tort claim notice to an Oregon public body", cite: "ORS 30.275", days: 180, waitDays: 0, law: "OR",
      content: "a description of the time, place and circumstances giving rise to the claim, and the claimant's name and address",
      howToSend: "Deliver it to the public body's chief administrative officer, an attorney or insurer for it, or (for the State) the Director of the Oregon Department of Administrative Services. Wrongful death claims have one year.",
      waitNote: "" },
    "co-public": { label: "Notice of claim to a Colorado public entity", cite: "C.R.S. § 24-10-109", days: 182, waitDays: 90, law: "CO",
      content: "the claimant's name and address, a concise statement of the factual basis of the claim, the name and address of any public employee involved, the nature and extent of the injury, and the amount of money damages requested",
      howToSend: "File it with the governing body or its attorney (for the State, the Attorney General), by certified mail, return receipt requested, or by personal service.",
      waitNote: "Suit may be filed after the claim is denied or 90 days pass after the notice." },
    "ut-gov": { label: "Notice of claim to a Utah governmental entity", cite: "Utah Code §§ 63G-7-401, -402, -403", months: 12, waitDays: 60, law: "UT",
      content: "a brief statement of the facts, the nature of the claim, the damages incurred so far, and the name of any employee involved",
      howToSend: "Deliver it by hand or by mail to the entity's agent listed on the state's governmental immunity database (for the State, the Attorney General and the agency).",
      waitNote: "Suit may be filed after the claim is denied or 60 days pass; then within two years." },
    "mn-local": { label: "Notice of claim to a Minnesota municipality", cite: "Minn. Stat. § 466.05", days: 180, waitDays: 0, law: "MN",
      content: "the time, place and circumstances of the loss, and the amount of compensation or other relief demanded",
      howToSend: "Present it to the governing body of the city, county, town or school district. Wrongful death claims have one year.",
      waitNote: "" },
    "va-local": { label: "Notice of claim to a Virginia county, city or town", cite: "Va. Code § 15.2-209", months: 6, waitDays: 0, law: "VA",
      content: "the nature of the claim and the time and place the injury is alleged to have occurred",
      howToSend: "Give written notice to the county, city or town attorney, or to the chief executive or mayor, by hand, certified mail, return receipt requested, or overnight delivery.",
      waitNote: "" },
    "va-state": { label: "Notice of claim to the Commonwealth of Virginia", cite: "Va. Code §§ 8.01-195.6, 8.01-195.7", months: 12, waitMonths: 6, law: "VA",
      content: "the nature of the claim and the time and place the injury is alleged to have occurred, and the agency involved",
      howToSend: "File it with the Director of the Division of Risk Management or the Attorney General, by hand, certified mail, return receipt requested, or overnight delivery.",
      waitNote: "Suit may be filed after the claim is denied or six months pass." }
  };
  // Which rule a city, county or state defendant points to, by the case's jurisdiction.
  const BY_STATE = {
    CA: { city: "ca-public", county: "ca-public", state: "ca-public" },
    NY: { city: "ny-local", county: "ny-local", state: "ny-state" },
    TX: { city: "tx-gov", county: "tx-gov", state: "tx-gov" },
    FL: { city: "fl-gov", county: "fl-gov", state: "fl-gov" },
    NJ: { city: "nj-public", county: "nj-public", state: "nj-public" },
    AZ: { city: "az-public", county: "az-public", state: "az-public" },
    MA: { city: "ma-public", county: "ma-public", state: "ma-public" },
    PA: { city: "pa-local", county: "pa-local" },
    OR: { city: "or-public", county: "or-public", state: "or-public" },
    CO: { city: "co-public", county: "co-public", state: "co-public" },
    UT: { city: "ut-gov", county: "ut-gov", state: "ut-gov" },
    MN: { city: "mn-local", county: "mn-local" },
    VA: { city: "va-local", county: "va-local", state: "va-state" }
  };
  const period = r => (r.days ? `${r.days} days` : r.months % 12 === 0 && r.months >= 24 ? `${r.months / 12} years` : `${r.months} months`);
  const noticeDeadline = (r, inc) => (!inc ? "" : r.days ? addDays(inc, r.days) : r.months ? addMonths(inc, r.months) : "");

  const GOV = [
    { rx: /\bcity of\b|\btown of\b|\bvillage of\b|\bborough of\b|\bmunicipal|\bpolice department\b|school district|transit authority|housing authority/i, rule: "ga-city", kind: "city" },
    { rx: /\bcounty\b|board of commissioners|board of supervisors|sheriff/i, rule: "ga-county", kind: "county" },
    { rx: /\bstate of georgia\b|georgia department|department of (transportation|corrections|human services)|\bboard of regents\b|georgia (state )?patrol/i, rule: "ga-state", kind: "state" },
    { rx: /\bstate of (?!georgia)[a-z]+(?: [a-z]+)?|\bcommonwealth of\b|\bdepartment of (transportation|corrections|human services|public safety|motor vehicles)|\b(state|highway) patrol\b|state university|\bboard of regents\b/i, rule: "", kind: "state" },
    { rx: /\bunited states\b|\bu\.?s\.? (postal|army|navy|air force|department)|veterans affairs|\bVA medical|federal (agency|employee|government)/i, rule: "ftca", kind: "federal" }
  ];
  const GA_ONLY = /school district|transit authority|housing authority|\bvillage of\b|\bborough of\b|board of supervisors/i;
  const MALPRACTICE = /malpractice|professional negligence|standard of care|medical negligence|legal malpractice|negligent (treatment|diagnosis|surgery)|architect|engineer|accountant|nurse|physician|surgeon|dentist/i;

  /** Which rules may apply, from the defendant's name and the counts: [{ rule, why }] */
  function suggestions(caseData) {
    const info = caseData.caseInfo || {};
    const names = [str(info.defendant), ...(Array.isArray(caseData.people) ? caseData.people.filter(p => p && /defendant|opposing/i.test(str(p.role))).map(p => str(p.name)) : [])].join(" ; ");
    const out = [];
    const juris = str(info.jurisdiction).toUpperCase() || "GA";
    const what = { federal: "the federal government or its agency", state: "the State or a state agency", county: "a county", city: "a city or other local public body" };
    for (const g of GOV) {
      const m = names.match(g.rx);
      if (!m) continue;
      let rule = "";
      if (g.kind === "federal") rule = "ftca";
      else if (juris === "GA" || juris === "US") rule = g.rule && !GA_ONLY.test(m[0]) ? g.rule : "";
      else rule = (BY_STATE[juris] || {})[g.kind] || "";
      if (!rule || out.some(o => o.rule === rule)) continue;
      out.push({ rule, why: `A defendant looks like ${what[g.kind]}: ${m[0]}.` });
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
    const noticeBy = noticeDeadline(r, n.incidentOn);
    const presented = n.receivedOn || n.sentOn;
    let suitFrom = !presented ? "" : r.waitDays ? addDays(presented, r.waitDays) : r.waitMonths ? addMonths(presented, r.waitMonths) : "";
    if (n.deniedOn && (!suitFrom || n.deniedOn < suitFrom)) suitFrom = n.deniedOn;
    const afterDenial = n.rule === "ftca" ? 6 : r.suitMonthsAfterDenial || 0;
    const byDenial = afterDenial && n.deniedOn ? addMonths(n.deniedOn, afterDenial) : "";
    const byIncident = r.suitAfterIncident && n.incidentOn ? addDays(addMonths(n.incidentOn, r.suitAfterIncident.months), r.suitAfterIncident.days) : "";
    const suitBy = [byDenial, byIncident].filter(Boolean).sort()[0] || "";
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
    if (!n.amount && !["ga-county", "tx-gov", "or-public", "pa-local", "va-local", "va-state", "ut-gov"].includes(n.rule)) out.push(`State a specific amount${n.rule === "ftca" ? " (a sum certain)" : ""}; a notice without one can be held insufficient.`);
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
        rule: `${period(r)} from the incident (${r.cite})`, steps: [r.howToSend], servedOn: n.incidentOn, method: "", count: 1, done: false });
      if (d.suitFrom && d.suitFrom >= today) out.push({ id: `presuit-wait-${n.id}`, type: "event", kind: "presuit-wait", title: `Earliest day to file suit (${r.label})`, due: d.suitFrom,
        rule: r.waitNote, steps: ["Don't file before this date."], servedOn: n.receivedOn || n.sentOn, method: "", count: 1, done: false });
      if (d.suitBy && d.suitBy >= today) out.push({ id: `presuit-suit-${n.id}`, type: "event", kind: "presuit-suit", title: n.rule === "ftca" ? "Last day to sue after the FTCA denial" : `Last day to sue (${r.label})`, due: d.suitBy,
        rule: n.rule === "ftca" ? "Six months from the mailing of the denial (28 U.S.C. § 2401(b))" : `${r.waitNote} (${r.cite})`, steps: [n.rule === "ftca" ? "File suit in federal district court." : "File suit in the court that hears the claim."], servedOn: n.deniedOn || n.incidentOn, method: "", count: 1, done: false });
    }
    return out;
  }

  const NOTE = "These are short summaries. Read the statute, and any city charter or ordinance, for the exact time, content and who must receive the notice; a missed or defective notice can end the claim. Information, not legal advice.";
  return { RULES, BY_STATE, NOTE, period, suggestions, list, find, add, edit, dates, missing, noticeHtml, deadlineEntries };
});
