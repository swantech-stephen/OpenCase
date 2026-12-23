// Servicemember protections (#873). A servicemember (or a dependent) facing a lawsuit, a default judgment, an
// eviction, a foreclosure, a lease they need to end, or high interest on a debt from before active duty. The
// Servicemembers Civil Relief Act (50 U.S.C. §§ 3901-4043) gives protections that mostly have to be asked for in
// writing. Keeps the service dates and each matter, works out the dates that matter, and drafts the requests. Kept as:
//
//   caseData.scra = { member, branch, status: active|reserve|guard|dependent|veteran, activeFrom, activeTo, ordersOn,
//     dmdcCheckedOn, rentDay, notes, matters: [{ id, kind, party, detail, rate, before (true/false), sentOn, done }] }
//
// Pure logic with no DOM code, shared by the browser (window.Scra) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Scra = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd, 12)); if (x.getUTCDate() !== dd) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);
  const truthy = v => v === true || v === "true" || v === "on";

  const STATUS = { active: "Active duty", reserve: "Reserve, called to active duty", guard: "National Guard, federal orders over 30 days", dependent: "Dependent of a servicemember", veteran: "Left service" };
  const BRANCHES = ["Army", "Navy", "Air Force", "Marine Corps", "Space Force", "Coast Guard", "NOAA Corps", "Public Health Service"];
  // What each kind of matter is, the section of the law and what to ask for. Short summaries: read the statute.
  const KINDS = {
    lawsuit: { label: "A lawsuit or court case", cite: "50 U.S.C. § 3932", text: "A court must stay (pause) a civil case for at least 90 days if the servicemember asks in writing, explains how military duties keep them from appearing and when they can, and includes a letter from the commanding officer saying leave isn't authorized now." },
    default: { label: "A default judgment, or a case where I haven't answered", cite: "50 U.S.C. § 3931", text: "Before a default judgment, the other side must file an affidavit saying whether the defendant is in military service. A court may set aside a default judgment entered during service, or within 60 days after, if the servicemember was hurt by being in service and has a defense; ask within 90 days after leaving service." },
    interest: { label: "Interest on a debt from before service", cite: "50 U.S.C. § 3937", text: "Interest (including most fees) on a debt taken out before active duty is capped at 6% a year during service (and one year after for a mortgage). The interest above 6% is forgiven, not deferred. Ask the creditor in writing, with a copy of the orders, no later than 180 days after leaving service." },
    eviction: { label: "An eviction", cite: "50 U.S.C. § 3951", text: "A landlord can't evict a servicemember or their dependents from a home during service without a court order, for rent below a yearly limit the government sets. The court can stay the eviction for 90 days or adjust the lease." },
    foreclosure: { label: "A foreclosure on a mortgage from before service", cite: "50 U.S.C. § 3953", text: "A mortgage taken out before service can't be foreclosed (sold or seized) during service or for one year after without a court order. The court can stay the case or adjust the loan." },
    lease: { label: "A lease I need to end because of orders", cite: "50 U.S.C. § 3955", text: "A servicemember can end a home lease signed before active duty, or during service if they get PCS orders or deployment orders of 90 days or more, by written notice with a copy of the orders. A monthly lease ends 30 days after the next rent due date after the notice. Vehicle leases can be ended in some cases too." },
    repo: { label: "A car or other property being repossessed", cite: "50 U.S.C. § 3952", text: "If a purchase or lease was started and a deposit or payment made before service, the property can't be repossessed during service for a missed payment without a court order." },
    other: { label: "Something else", cite: "50 U.S.C. §§ 3901-4043", text: "The Act also covers things like cell phone and auto lease termination, insurance and taxes. Ask a military legal assistance office." }
  };
  const TEXT = ["member", "branch", "notes"];
  const DATES = ["activeFrom", "activeTo", "ordersOn", "dmdcCheckedOn"];

  function read(caseData) {
    const t = caseData && caseData.scra && typeof caseData.scra === "object" ? caseData.scra : {};
    const out = { status: STATUS[t.status] ? t.status : "", rentDay: Math.min(28, Math.max(1, Math.floor(Number(t.rentDay)) || 1)),
      matters: (Array.isArray(t.matters) ? t.matters : []).filter(x => x && typeof x === "object" && KINDS[x.kind]).map(x => ({
        id: str(x.id), kind: x.kind, party: str(x.party), detail: str(x.detail), rate: str(x.rate), before: x.before === true,
        sentOn: ISO.test(str(x.sentOn)) ? str(x.sentOn) : "", done: x.done === true })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.scra = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("status" in f && str(f.status) && !STATUS[f.status]) return { error: `status is one of: ${Object.keys(STATUS).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("status" in f) t.status = str(f.status);
    if ("rentDay" in f) t.rentDay = Math.min(28, Math.max(1, Math.floor(Number(f.rentDay)) || 1));
    if (t.activeFrom && t.activeTo && t.activeTo < t.activeFrom) return { error: "activeTo is before activeFrom." };
    save(caseData, t);
    return { record: t };
  }

  function addMatter(caseData, f = {}) {
    if (!KINDS[f.kind]) return { error: `kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    if (str(f.sentOn) && !ISO.test(str(f.sentOn))) return { error: "sentOn should be YYYY-MM-DD." };
    const t = read(caseData);
    const x = { id: id(), kind: f.kind, party: str(f.party).slice(0, 300), detail: str(f.detail).slice(0, 2000), rate: str(f.rate).slice(0, 20), before: truthy(f.before), sentOn: str(f.sentOn), done: truthy(f.done) };
    t.matters.push(x);
    save(caseData, t);
    return { matter: x };
  }
  function updateMatter(caseData, mid, f = {}) {
    const t = read(caseData), x = t.matters.find(m => m.id === mid);
    if (!x) return { error: `No matter ${mid}.` };
    if ("kind" in f && !KINDS[f.kind]) return { error: `kind is one of: ${Object.keys(KINDS).join(", ")}.` };
    if ("sentOn" in f && str(f.sentOn) && !ISO.test(str(f.sentOn))) return { error: "sentOn should be YYYY-MM-DD." };
    ["kind", "party", "detail", "rate", "sentOn"].forEach(k => { if (k in f) x[k] = str(f[k]); });
    ["before", "done"].forEach(k => { if (k in f) x[k] = truthy(f[k]); });
    save(caseData, t);
    return { matter: x };
  }
  function removeMatter(caseData, mid) {
    const t = read(caseData), n = t.matters.length;
    t.matters = t.matters.filter(x => x.id !== mid);
    if (t.matters.length === n) return { error: `No matter ${mid}.` };
    save(caseData, t);
    return { removed: mid };
  }

  /** The date a monthly lease ends after notice on noticeOn: 30 days after the next rent due date */
  function leaseEnds(noticeOn, rentDay = 1) {
    if (!ISO.test(str(noticeOn))) return "";
    const [y, m, d] = noticeOn.split("-").map(Number);
    const due = d < rentDay ? new Date(Date.UTC(y, m - 1, rentDay, 12)) : new Date(Date.UTC(y, m, rentDay, 12));
    return addDays(due.toISOString().slice(0, 10), 30);
  }

  function dates(caseData) {
    const t = read(caseData), lease = t.matters.find(x => x.kind === "lease" && x.sentOn);
    return {
      interestBy: t.activeTo ? addDays(t.activeTo, 180) : "",
      reopenDefaultBy: t.activeTo ? addDays(t.activeTo, 90) : "",
      foreclosureUntil: t.activeTo ? addYears(t.activeTo, 1) : "",
      leaseEnds: lease ? leaseEnds(lease.sentOn, t.rentDay) : ""
    };
  }

  function inService(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    if (t.status === "veteran") return false;
    return !!t.activeFrom && t.activeFrom <= today && (!t.activeTo || t.activeTo >= today);
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [], kinds = new Set(t.matters.map(x => x.kind));
    out.push("A military legal assistance office (JAG) on any installation helps servicemembers and dependents with these for free. Information, not legal advice.");
    if (!t.activeFrom) out.push("Add the date active duty started: most protections run from then, and the interest cap covers only debts from before it.");
    if (!t.dmdcCheckedOn) out.push("Get a status report from the Defense Manpower Data Center SCRA website (scra.dmdc.osd.mil). Creditors and courts use it; a copy shows your dates of active duty.");
    if (t.status === "dependent") out.push("Dependents get some protections directly (eviction, some leases) and others only through the servicemember. Many requests need the servicemember's orders.");
    for (const k of kinds) out.push(`${KINDS[k].label}: ${KINDS[k].text} (${KINDS[k].cite}; check the statute.)`);
    const interest = t.matters.filter(x => x.kind === "interest" && !x.done);
    if (interest.some(x => !x.before)) out.push("The 6% cap covers only debts taken out before active duty started. Debts from during service aren't covered (some lenders reduce them anyway; ask).");
    if (interest.some(x => !x.sentOn) && d.interestBy) out.push(d.interestBy < today ? `The 180 days after leaving service to ask for the 6% cap ended ${d.interestBy}. Some creditors still apply it; ask anyway.` : `Ask each creditor for the 6% cap by ${d.interestBy} (180 days after leaving service). Send the request with a copy of the orders.`);
    if (kinds.has("default") && d.reopenDefaultBy) out.push(d.reopenDefaultBy < today ? `The 90 days after leaving service to ask the court to reopen a default judgment ended ${d.reopenDefaultBy}. Other ways to set aside a judgment may still exist; see Set aside a default.` : `Ask the court to reopen a default judgment by ${d.reopenDefaultBy} (90 days after leaving service).`);
    if (kinds.has("lawsuit")) out.push("For a stay, the request needs two things: a letter from you on how duties keep you from appearing and when you can, and a letter from your commanding officer that leave isn't authorized now. Asking for a stay doesn't waive any defense.");
    if (kinds.has("foreclosure") && d.foreclosureUntil) out.push(`Foreclosure protection on a pre-service mortgage runs through ${d.foreclosureUntil} (one year after leaving service).`);
    if (d.leaseEnds) out.push(`With notice delivered on the date entered, the lease ends ${d.leaseEnds} (30 days after the next rent due date). Rent paid for after that should be refunded within 30 days; the landlord can't charge an early-termination fee.`);
    out.push("Keep copies of the orders, each request, how and when it was sent, and every answer. Some agreements to give up these protections must be in writing and signed separately to count.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const who = (t, name) => esc(t.member || name || "[Servicemember's name]");
  const service = t => `${t.branch ? esc(t.branch) : "[branch]"}${t.activeFrom ? `, on active duty since ${esc(longDate(t.activeFrom))}` : ", on active duty since [date]"}${t.activeTo ? ` (release date ${esc(longDate(t.activeTo))})` : ""}`;
  const sign = (t, name) => p("Sincerely,") + p(`${who(t, name)}<br>[Address, phone and email]`);
  const pick = (t, kind, mid) => (mid ? t.matters.find(x => x.id === mid) : null) || t.matters.find(x => x.kind === kind) || { party: "", detail: "", rate: "" };

  function interestHtml(caseData, { name = "", today = todayIso(), matterId = "" } = {}) {
    const t = read(caseData), m = pick(t, "interest", matterId);
    return p(esc(longDate(today))) + p(`${esc(m.party || "[Creditor]")}<br>[Address]`) +
      p(`<strong>Re: Request for 6% interest rate under the Servicemembers Civil Relief Act, 50 U.S.C. § 3937${m.detail ? `: ${esc(m.detail)}` : ": account [number]"}</strong>`) +
      p(`I am a servicemember in the ${service(t)}. This account was opened before my active duty began${m.rate ? `, and its current rate is ${esc(m.rate)}` : ""}.`) +
      p("Under 50 U.S.C. § 3937, I ask that you reduce the interest rate, including fees and other charges, to no more than 6% a year for the period of my military service (and one year after, for a mortgage), back to the date my active duty began, and forgive the interest above 6%. A copy of my orders is enclosed.") +
      p("Please confirm in writing that the rate has been reduced and send an adjusted statement.") + sign(t, name) + p("Enclosure: copy of military orders");
  }

  function leaseHtml(caseData, { name = "", today = todayIso(), matterId = "" } = {}) {
    const t = read(caseData), m = pick(t, "lease", matterId), ends = leaseEnds(m.sentOn || today, t.rentDay);
    return p(esc(longDate(today))) + p(`${esc(m.party || "[Landlord]")}<br>[Address]`) +
      p(`<strong>Re: Notice of lease termination under the Servicemembers Civil Relief Act, 50 U.S.C. § 3955${m.detail ? `: ${esc(m.detail)}` : ": [rental address]"}</strong>`) +
      p(`I am a servicemember in the ${service(t)}.${t.ordersOn ? ` I received orders on ${esc(longDate(t.ordersOn))}.` : " I have received [permanent change of station / deployment] orders."} A copy is enclosed.`) +
      p(`Under 50 U.S.C. § 3955, I am ending the lease. Because rent is due monthly, the lease ends 30 days after the next rent due date after this notice is delivered${ends ? `, which is ${esc(longDate(ends))}` : ""}.`) +
      p("Please refund any rent paid in advance for the time after that date and the security deposit as the law requires. No early-termination fee may be charged.") + sign(t, name) + p("Enclosure: copy of military orders");
  }

  function stayHtml(caseData, { name = "", today = todayIso(), matterId = "" } = {}) {
    const t = read(caseData), m = pick(t, "lawsuit", matterId);
    return p(esc(longDate(today))) + p(`Clerk of Court<br>${esc(m.party || "[Court]")}`) +
      p(`<strong>Re: ${esc(m.detail || "[Case name and number]")}: request for a stay under the Servicemembers Civil Relief Act, 50 U.S.C. § 3932</strong>`) +
      p(`I am a party in this case and a servicemember in the ${service(t)}. I ask the court to stay this case for at least 90 days.`) +
      p("1. How my duties keep me from appearing now: [describe the orders, location and duties].") +
      p("2. When I will be able to appear: [date or estimate].") +
      p("3. A letter from my commanding officer stating that my current duty prevents my appearance and that military leave is not authorized for me at this time is attached.") +
      p("This request is not an appearance for any other purpose and does not waive any defense, including lack of personal jurisdiction (50 U.S.C. § 3932(c)).") +
      p("I ask that a copy be sent to the other parties. [Add a certificate of service.]") + sign(t, name) + p("Attachments: commanding officer's letter; copy of orders");
  }

  function defaultHtml(caseData, { name = "", today = todayIso(), matterId = "" } = {}) {
    const t = read(caseData), m = pick(t, "default", matterId);
    return p(esc(longDate(today))) + p(`Clerk of Court<br>${esc(m.party || "[Court]")}`) +
      p(`<strong>Re: ${esc(m.detail || "[Case name and number]")}: servicemember defendant; default judgment (50 U.S.C. § 3931)</strong>`) +
      p(`I am the defendant in this case and a servicemember in the ${service(t)}. I did not appear because of my military service.`) +
      p("Before a default judgment, the plaintiff must file an affidavit stating whether the defendant is in military service, and the court must appoint an attorney for a servicemember defendant. [If no judgment has been entered:] I ask that no default judgment be entered and that the case be stayed under 50 U.S.C. § 3932.") +
      p(`[If a judgment was entered:] Under 50 U.S.C. § 3931(g), I ask the court to reopen the judgment. My military service materially affected my ability to defend, and I have a meritorious defense: [state the defense briefly]. This request is made within 90 days after my release from service${t.activeTo ? ` on ${esc(longDate(t.activeTo))}` : ""}.`) +
      p("[Add a certificate of service. Many courts want this as a motion; ask the clerk.]") + sign(t, name) + p("Attachments: copy of orders; status report from scra.dmdc.osd.mil");
  }

  const DRAFTS = { interest: ["letter", "Request for 6% interest rate (SCRA)", interestHtml], lease: ["letter", "Notice of lease termination (SCRA)", leaseHtml], stay: ["motion", "Request for a stay (SCRA)", stayHtml], default: ["motion", "Letter about a default judgment (SCRA)", defaultHtml] };

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, type = "filing") => { if (due && due >= today) out.push({ id: eid, type, kind: "scra", title, due, rule, steps: [], servedOn: t.activeTo, method: "", count: 1, done: false }); };
    if (t.matters.some(x => x.kind === "interest" && !x.done && !x.sentOn)) push("scra-interest", "Last day to ask creditors for the 6% interest cap", d.interestBy, "180 days after leaving service (50 U.S.C. § 3937)");
    if (t.matters.some(x => x.kind === "default" && !x.done)) push("scra-reopen", "Last day to ask to reopen a default judgment", d.reopenDefaultBy, "90 days after leaving service (50 U.S.C. § 3931(g))");
    push("scra-lease", "Lease ends (SCRA notice)", d.leaseEnds, "30 days after the next rent due date after notice (50 U.S.C. § 3955)", "event");
    return out;
  }

  return { STATUS, BRANCHES, KINDS, DRAFTS, read, set, addMatter, updateMatter, removeMatter, leaseEnds, dates, inService, warnings, interestHtml, leaseHtml, stayHtml, defaultHtml, deadlineEntries };
});
