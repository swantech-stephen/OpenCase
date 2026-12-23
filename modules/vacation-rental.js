// Vacation rental or hotel stay gone wrong (#979): the host or hotel cancelled, the place didn't match the listing,
// or it was unsafe or dirty. Booking platforms usually require the problem to be reported quickly (often within 24 to
// 72 hours of check-in or of finding it) to qualify for a refund or rebooking. Keeps the booking, the problems P1..,
// when each was reported, money paid and extra costs, documents (exhibits), and drafts a platform claim and a demand
// to the host or hotel. A card dispute goes through Card billing dispute.
//
//   caseData.vacationRental = { place, host, platform, listingUrl, bookedOn, checkIn, checkOut, total, method,
//     problem, problems: [{ id: P1, on, what }], hostToldOn, platformToldOn, windowHours, refund, extraCosts,
//     demandSentOn, responseDays, answer, docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.VacationRental) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VacationRental = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const PLATFORMS = { airbnb: "Airbnb", vrbo: "Vrbo", booking: "Booking.com", expedia: "Expedia or another travel site", hotel: "Booked with the hotel", direct: "Booked directly with the owner", other: "Other" };
  const PROBLEMS = { cancelled: "Cancelled on me", notListed: "Not as the listing described", unsafe: "Unsafe (no heat, broken lock, hazard)", dirty: "Dirty or pests", locked: "Couldn't get in", other: "Other" };
  const METHODS = { card: "Credit card", debit: "Debit card", other: "Other" };
  const DEFAULT_WINDOW_HOURS = 72, DEFAULT_RESPONSE_DAYS = 14, CHARGEBACK_DAYS = 120;
  const DATES = ["bookedOn", "checkIn", "checkOut", "hostToldOn", "platformToldOn", "demandSentOn"];
  const TEXT = ["place", "host", "listingUrl", "answer"];
  const MONEY = ["total", "refund", "extraCosts"];
  const TAG = "vacation-rental";
  const viaPlatform = t => !["hotel", "direct"].includes(t.platform);

  function read(caseData) {
    const t = caseData && caseData.vacationRental && typeof caseData.vacationRental === "object" ? caseData.vacationRental : {};
    const out = { platform: PLATFORMS[t.platform] ? t.platform : "airbnb", problem: PROBLEMS[t.problem] ? t.problem : "notListed", method: METHODS[t.method] ? t.method : "card",
      windowHours: Number.isInteger(t.windowHours) && t.windowHours > 0 ? t.windowHours : DEFAULT_WINDOW_HOURS,
      responseDays: Number.isInteger(t.responseDays) && t.responseDays > 0 ? t.responseDays : DEFAULT_RESPONSE_DAYS,
      problems: (Array.isArray(t.problems) ? t.problems : []).filter(x => x && x.id).map(x => ({ id: str(x.id), on: date(x.on), what: str(x.what) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.vacationRental = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["platform", PLATFORMS], ["problem", PROBLEMS], ["method", METHODS]]) if (k in f && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("windowHours" in f) { const n = Number(f.windowHours); if (!Number.isInteger(n) || n < 1 || n > 720) return { error: "windowHours is a whole number of hours." }; t.windowHours = n; }
    if ("responseDays" in f) { const n = Number(f.responseDays); if (!Number.isInteger(n) || n < 1 || n > 90) return { error: "responseDays is a whole number from 1 to 90." }; t.responseDays = n; }
    for (const k of [...TEXT, ...DATES, "platform", "problem", "method"]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addProblem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe the problem." };
    if (str(f.on) && !ISO.test(str(f.on))) return { error: "on should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: `P${t.problems.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, on: date(f.on), what: str(f.what) };
    t.problems.push(x); save(caseData, t); return { item: x };
  }
  function removeProblem(caseData, id) { const t = read(caseData), n = t.problems.length; t.problems = t.problems.filter(x => x.id !== id); if (n === t.problems.length) return { error: `No problem ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData);
    const found = t.problems.map(x => x.on).filter(Boolean).sort()[0] || t.checkIn;
    const reportBy = found && viaPlatform(t) ? addDays(found, Math.ceil(t.windowHours / 24)) : "";
    return { found, reportBy, reportedLate: !!(reportBy && t.platformToldOn && t.platformToldOn > reportBy),
      owed: Math.max(0, t.total + t.extraCosts - t.refund), respondBy: t.demandSentOn ? addDays(t.demandSentOn, t.responseDays) : "",
      chargebackBy: t.method === "card" && (t.checkOut || t.checkIn) ? addDays(t.checkOut || t.checkIn, CHARGEBACK_DAYS) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (viaPlatform(t)) {
      if (!t.platformToldOn) out.push(`Report it to ${PLATFORMS[t.platform]} through its app or help center${A.reportBy ? ` by ${A.reportBy}` : ""}, with photos. Platforms often require a report within ${t.windowHours} hours to qualify for a refund or rebooking; check its guest refund policy.`);
      if (A.reportedLate) out.push(`It was reported to the platform after ${A.reportBy}; explain why if it took longer (for example, the problem appeared later).`);
      out.push("Keep talking with the host inside the platform's messages so there's a record the platform can see.");
    } else if (!t.hostToldOn) out.push(`Tell ${t.platform === "hotel" ? "the front desk or manager" : "the owner"} right away, in writing if you can, and give them a chance to fix it.`);
    if (!t.listingUrl) out.push("Save the listing (Web capture) before it changes; it's the best proof of what you were promised.");
    if (t.problem === "unsafe") out.push("If anything is a danger (gas smell, no smoke detector, broken lock, no heat), leave, take photos, and keep receipts for wherever you stay instead.");
    if (t.extraCosts) out.push(`Replacement lodging and other costs (${money(t.extraCosts)}) can be part of the claim; keep the receipts.`);
    if (A.chargebackBy && t.refund < t.total && today <= A.chargebackBy) out.push(`If the platform or host won't refund, a credit card dispute is often possible until about ${A.chargebackBy}; see Card billing dispute.`);
    if (A.respondBy && !t.answer && today > A.respondBy) out.push(`No answer by ${A.respondBy}: consider a card dispute or small claims.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>[phone, email]`);
  const stay = t => `${esc(t.place) || "[place]"}${t.checkIn ? `, ${longDate(t.checkIn)}${t.checkOut ? ` to ${longDate(t.checkOut)}` : ""}` : ""}`;
  const list = t => (t.problems.length ? `<ol>${t.problems.map(x => `<li>${x.on ? `${longDate(x.on)}: ` : ""}${esc(x.what)}</li>`).join("")}</ol>` : "");
  function claimHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(PLATFORMS[t.platform])} guest support`) + p(`Re: Reservation at ${stay(t)}${t.host ? `, host ${esc(t.host)}` : ""}`)
      + p(`The stay was ${esc(PROBLEMS[t.problem].toLowerCase())}.${t.platformToldOn ? ` I reported it to you on ${longDate(t.platformToldOn)}.` : ""}${t.hostToldOn ? ` I told the host on ${longDate(t.hostToldOn)}.` : ""}`) + list(t)
      + p(`I paid ${t.total ? money(t.total) : "[amount]"}${t.extraCosts ? ` and spent ${money(t.extraCosts)} on other lodging and costs` : ""}${t.refund ? `, and have been refunded ${money(t.refund)}` : ""}. Under your guest refund policy I ask for ${A.owed ? money(A.owed) : "[amount]"}.`)
      + (t.docs.length ? p("Attached:") + `<ul>${t.docs.map(u => `<li>${esc(label(u))}</li>`).join("")}</ul>` : "") + sign(name);
  }
  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.host) || (t.platform === "hotel" ? "[hotel manager]" : "[host or owner]")}`) + p(`Re: ${stay(t)}`)
      + p(`My stay was ${esc(PROBLEMS[t.problem].toLowerCase())}${t.listingUrl ? `, unlike what the listing (${esc(t.listingUrl)}) described` : ""}.`) + list(t)
      + p(`I ask you to pay ${A.owed ? money(A.owed) : "[amount]"} by ${longDate(addDays(today, t.responseDays))}. If not, I plan to dispute the charge and may file in small claims court.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    const e = (id, title, due, rule, step, from) => out.push({ id, type: "deadline", kind: "vacation-rental", title, due, rule, steps: [step], servedOn: from, method: "", count: 1, done: false });
    if (A.reportBy && !t.platformToldOn) e("vrs-report", `Report the problem to ${PLATFORMS[t.platform]}`, A.reportBy, `${t.windowHours} hours after finding it (check the policy)`, "Report in the app with photos.", A.found);
    if (A.respondBy && !t.answer) e("vrs-respond", `Answer due from ${t.host || "the host"}`, A.respondBy, `${t.responseDays} days after the demand`, "If no answer, dispute the charge or file in small claims.", t.demandSentOn);
    if (A.chargebackBy && t.refund < t.total) e("vrs-chargeback", "Last day for a card dispute (estimate)", A.chargebackBy, `about ${CHARGEBACK_DAYS} days after the stay`, "Check with your card issuer.", t.checkOut || t.checkIn);
    return out;
  }

  return { PLATFORMS, PROBLEMS, METHODS, TAG, read, set, addProblem, removeProblem, attachDocs, analysis, warnings, claimHtml, demandHtml, deadlineEntries, money };
});
