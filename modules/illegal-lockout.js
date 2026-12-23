// Illegal lockout (#872). A tenant whose landlord changed the locks, removed their things, or shut off water, power or
// heat to force them out without a court order. In most states only a court order carried out by a sheriff, marshal
// or constable can remove a tenant; "self-help" eviction can make the landlord pay damages. Keeps what happened, the
// calls made (police, utility), the demand, an emergency hearing and the losses, and drafts a demand to restore
// access, an emergency motion worksheet and a damages list. Kept as:
//
//   caseData.lockout = { happenedOn, landlord, address, locks, belongings, utilities, threats (true/false), shutOff,
//     taken, courtOrder: ""|none|yes|unsure, policeCalledOn, policeReport, utilityCalledOn, demandSentOn, demandHours,
//     hearingOn, restoredOn, stayingAt, notes, losses: [{ id, what, amount (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.IllegalLockout) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IllegalLockout = factory();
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
  const truthy = v => v === true || v === "true" || v === "on";
  const num = (v, d, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 && n <= max ? n : d; };

  // What some states say. Short summaries: read the statute.
  const STATES = {
    CA: { cite: "Cal. Civ. Code § 789.3", text: "A landlord may not change locks, remove doors or windows, remove belongings or shut off utilities to force a tenant out. The tenant can recover actual damages plus up to $100 for each day (at least $250 for each violation)." },
    TX: { cite: "Tex. Prop. Code §§ 92.0081, 92.008, 92.0091", text: "A landlord may change locks only in narrow cases for unpaid rent, with advance notice, and must give a new key right away at any hour. A tenant locked out can ask the justice court for a writ of restoration, and can recover actual damages, one month's rent plus $1,000, and fees." },
    FL: { cite: "Fla. Stat. §§ 83.67, 83.59", text: "A landlord may not cut off utilities, change locks or remove belongings to force a tenant out. The tenant can recover actual and consequential damages or three months' rent, whichever is more, plus costs and fees." },
    NY: { cite: "N.Y. RPAPL §§ 768, 713(10)", text: "Removing a lawful occupant without a court order (changing locks, removing belongings, cutting essential services) is unlawful eviction, with civil penalties. The occupant can bring a proceeding to be restored to possession." },
    VA: { cite: "Va. Code § 55.1-1243.1", text: "A landlord may not remove or exclude a tenant, or interrupt essential services, without a court order. The tenant can ask the general district court to restore possession or service and recover damages and fees." },
    GA: { cite: "O.C.G.A. §§ 44-7-50, 44-7-14.1", text: "A landlord must use a dispossessory proceeding in court to remove a tenant. A tenant locked out or whose belongings were removed without a writ may sue for damages." }
  };
  const ORDER = { none: "No court order", yes: "There is a court order", unsure: "Not sure" };
  const TEXT = ["landlord", "address", "shutOff", "taken", "policeReport", "stayingAt", "notes"];
  const DATES = ["happenedOn", "policeCalledOn", "utilityCalledOn", "demandSentOn", "hearingOn", "restoredOn"];
  const FLAGS = ["locks", "belongings", "utilities", "threats"];

  function read(caseData) {
    const t = caseData && caseData.lockout && typeof caseData.lockout === "object" ? caseData.lockout : {};
    const out = { demandHours: num(t.demandHours, 24, 240), courtOrder: ORDER[t.courtOrder] ? t.courtOrder : "",
      losses: (Array.isArray(t.losses) ? t.losses : []).filter(x => x && typeof x === "object" && str(x.what)).map(x => ({ id: str(x.id), what: str(x.what), amount: amount(x.amount) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    FLAGS.forEach(k => { out[k] = t[k] === true; });
    return out;
  }
  const save = (caseData, t) => { caseData.lockout = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("courtOrder" in f && str(f.courtOrder) && !ORDER[f.courtOrder]) return { error: `courtOrder is one of: ${Object.keys(ORDER).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    FLAGS.forEach(k => { if (k in f) t[k] = truthy(f[k]); });
    if ("courtOrder" in f) t.courtOrder = str(f.courtOrder);
    if ("demandHours" in f) t.demandHours = num(f.demandHours, 24, 240);
    save(caseData, t);
    return { record: t };
  }
  /** amount is in dollars */
  function addLoss(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the loss is (for example, spoiled food, a hotel, a damaged TV)." };
    const t = read(caseData), x = { id: id(), what: str(f.what).slice(0, 300), amount: dollars(f.amount) };
    t.losses.push(x);
    save(caseData, t);
    return { loss: x };
  }
  function removeLoss(caseData, lid) {
    const t = read(caseData), n = t.losses.length;
    t.losses = t.losses.filter(x => x.id !== lid);
    if (t.losses.length === n) return { error: `No loss ${lid}.` };
    save(caseData, t);
    return { removed: lid };
  }
  const total = caseData => read(caseData).losses.reduce((s, x) => s + x.amount, 0);

  function dates(caseData) {
    const t = read(caseData);
    return { demandAnswerBy: t.demandSentOn ? addDays(t.demandSentOn, Math.max(1, Math.ceil(t.demandHours / 24))) : "", hearingOn: t.hearingOn };
  }

  function state(caseData) {
    const j = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() || "GA";
    return STATES[j] ? { id: j, ...STATES[j] } : null;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), st = state(caseData), d = dates(caseData), out = [];
    if (t.threats) out.push("If you are in danger, call 911.");
    if (t.courtOrder === "yes") out.push("If a court ordered the eviction and a sheriff, marshal or constable carried it out, it is not a lockout by the landlord. Read the order and ask the court clerk about any time to appeal, to get belongings, or to ask for more time.");
    else out.push("In most states only a court order carried out by a sheriff, marshal or constable can remove a tenant. Changing the locks, removing belongings or shutting off utilities to force a tenant out (\"self-help\" eviction) is generally not allowed, even if rent is late.");
    if (st) out.push(`${st.text} (${st.cite}; check the statute.)`);
    else out.push("Look up your state's landlord-tenant law for \"self-help eviction\" or \"unlawful lockout\"; many states set a penalty.");
    if (!t.policeCalledOn) out.push("Call the police non-emergency line, explain that you are a tenant locked out without a court order, and show your lease, mail or ID with the address. Get the officer's name and a report number. Some officers will tell the landlord to let you back in; some will say it's a civil matter.");
    if (t.utilities && !t.utilityCalledOn) out.push("Call the utility company: many won't cut off service at a landlord's request when a tenant lives there, and some will restore it in your name. Ask for the shutoff record.");
    if (t.belongings) out.push("List everything taken or thrown out, with photos, receipts or estimates. Ask in writing where the belongings are and when you can get them; don't break in to get them.");
    out.push("Document everything: photos of the new lock or the empty unit, texts and notices from the landlord, and the times you were kept out. Keep every receipt for a hotel, food and storage.");
    if (!t.demandSentOn) out.push(`Send the landlord a written demand to restore access${t.utilities ? " and service" : ""} right away (text and email as well as paper).`);
    else if (d.demandAnswerBy && !t.restoredOn) out.push(d.demandAnswerBy <= today ? `The time in your demand (${d.demandAnswerBy}) has come. Consider asking the court for an emergency order to get back in; see Emergency relief.` : `You asked for access back by ${d.demandAnswerBy}.`);
    if (!t.restoredOn && !t.hearingOn) out.push("Courts can act fast on lockouts: ask the clerk of the court that hears evictions (justice, magistrate or general district court) about an emergency motion or petition to be put back in. See Emergency relief.");
    if (t.hearingOn) out.push(t.hearingOn < today ? `The hearing was ${t.hearingOn}. Record the result.` : `Hearing on ${t.hearingOn}: bring the lease, rent receipts, photos, texts, the police report number and the list of losses.`);
    if (t.restoredOn) out.push(`Access restored ${t.restoredOn}. Losses can still be claimed; the damages list can go into small claims.`);
    out.push("Find free help fast: legal aid or a tenant hotline. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const what = t => [t.locks && "changed the locks or kept me out", t.belongings && "removed my belongings", t.utilities && `shut off ${t.shutOff || "utilities"}`].filter(Boolean).join(", ");
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Phone and email]`);
  const lossTable = t => (t.losses.length ? `<table style="border-collapse: collapse; width: 100%; margin: 0 0 12pt;"><tbody>${t.losses.map(x => `<tr><td style="border: 1px solid #000; padding: 4px;">${esc(x.what)}</td><td style="border: 1px solid #000; padding: 4px; text-align: right;">${x.amount ? money(x.amount) : "[amount]"}</td></tr>`).join("")}<tr><td style="border: 1px solid #000; padding: 4px;"><strong>Total</strong></td><td style="border: 1px solid #000; padding: 4px; text-align: right;"><strong>${money(t.losses.reduce((s, x) => s + x.amount, 0))}</strong></td></tr></tbody></table>` : p("[List each loss and its amount.]"));

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), st = state(caseData);
    return p(esc(longDate(today))) + p(`${esc(t.landlord || "[Landlord]")}<br>[Address]`) +
      p(`<strong>Re: Demand to restore access${t.utilities ? " and service" : ""}: ${esc(t.address || "[rental address]")}</strong>`) +
      p(`I am your tenant at ${esc(t.address || "[address]")}. On ${t.happenedOn ? esc(longDate(t.happenedOn)) : "[date]"}, you ${esc(what(t) || "kept me out of my home")} without a court order.`) +
      p(`Only a court can order a tenant removed${st ? ` (${esc(st.cite)})` : ""}. I demand that you ${[t.locks && "give me a key and let me back in", t.belongings && "return my belongings", t.utilities && "restore the service"].filter(Boolean).join(", ") || "restore my access"} within ${t.demandHours} hours.`) +
      p(`If you do not, I will ask the court for an emergency order and seek all damages the law allows.${t.policeReport ? ` Police report: ${esc(t.policeReport)}.` : ""}`) + sign(name);
  }

  function motionHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), st = state(caseData);
    return p("<strong>Worksheet: emergency motion or petition to restore possession</strong>") +
      p("Ask the clerk of the court that hears evictions for its form; many courts have one. This gathers what it asks.") +
      p(`<strong>Tenant:</strong> ${esc(name || "[name]")}. <strong>Landlord:</strong> ${esc(t.landlord || "[name]")}. <strong>Address:</strong> ${esc(t.address || "[address]")}.`) +
      p(`<strong>What happened:</strong> On ${t.happenedOn ? esc(longDate(t.happenedOn)) : "[date]"}, the landlord ${esc(what(t) || "[what the landlord did]")}. There is ${t.courtOrder === "none" ? "no" : "[no]"} court order for my eviction.${t.taken ? ` Taken: ${esc(t.taken)}.` : ""}`) +
      p(`<strong>Harm if not fixed now:</strong> ${esc(t.stayingAt ? `I am staying at ${t.stayingAt}` : "[where you are staying, children, medicine, work]")}.`) +
      p(`<strong>Steps taken:</strong> ${[t.policeCalledOn && `called the police on ${longDate(t.policeCalledOn)}${t.policeReport ? ` (report ${t.policeReport})` : ""}`, t.utilityCalledOn && `called the utility on ${longDate(t.utilityCalledOn)}`, t.demandSentOn && `sent a written demand on ${longDate(t.demandSentOn)}`].filter(Boolean).map(esc).join("; ") || "[police, utility, demand]"}.`) +
      p(`<strong>Asking the court to:</strong> order the landlord to let me back in and give me a key${t.utilities ? ", restore the service" : ""}${t.belongings ? ", return my belongings" : ""}, and not interfere again${st ? `; and award damages under ${esc(st.cite)}` : ""}.`) +
      p("<strong>Bring:</strong> the lease or proof of address, rent receipts, photos, texts and notices, the police report number, and the list of losses.");
  }

  function damagesHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), st = state(caseData);
    return p("<strong>Losses from the lockout</strong>") +
      p(`${esc(name || "[Tenant]")} v. ${esc(t.landlord || "[Landlord]")}: ${esc(t.address || "[address]")}, locked out ${t.happenedOn ? esc(longDate(t.happenedOn)) : "[date]"}${t.restoredOn ? ` to ${esc(longDate(t.restoredOn))}` : ""}.`) +
      lossTable(t) + (st ? p(`The law may also allow a statutory amount (${esc(st.cite)}): ${esc(st.text)}`) : "") +
      p("Attach receipts, photos and estimates for each item.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, type = "filing") => { if (due && due >= today) out.push({ id: eid, type, kind: "illegal-lockout", title, due, rule, steps: [], servedOn: t.happenedOn, method: "", count: 1, done: false }); };
    if (!t.restoredOn) push("ilk-demand", "Landlord's time to restore access ends", d.demandAnswerBy, `${t.demandHours} hours from the demand`);
    push("ilk-hearing", "Lockout hearing", t.hearingOn, "Bring the lease, photos, texts, the police report number and the list of losses", "event");
    return out;
  }

  return { STATES, ORDER, read, set, addLoss, removeLoss, total, dates, state, warnings, demandHtml, motionHtml, damagesHtml, deadlineEntries, money };
});
