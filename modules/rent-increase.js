// Rent increase notice (#998): a tenant gets notice that the rent is going up. Whether it holds depends on the lease
// (most fixed-term leases bar an increase until they end), the notice period (state law, often 30, 60 or 90 days, and
// longer for large increases in some states), local rent control or stabilization and state caps, and anti-retaliation
// laws (an increase soon after a repair request or complaint). Keeps the notice, old and new rent, lease dates, whether
// a cap covers the unit, repair requests or complaints R1.., documents (exhibits), and drafts a letter asking to
// correct or withdraw it, a complaint to the rent board and a payment-under-protest letter.
//
//   caseData.rentIncrease = { landlord, address, state, noticeOn, delivered, oldRent, newRent, effectiveOn, leaseKind,
//     leaseEnds, noticeDays, capped, capPct, complaints: [{ id: R1, date, what }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.RentIncrease) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RentIncrease = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const DELIVERED = { hand: "Handed to me", mail: "Mailed", posted: "Posted on the door", email: "Email or text", portal: "Tenant portal", other: "Other" };
  const LEASES = { fixed: "Fixed-term lease", monthly: "Month to month", unsure: "Not sure" };
  const CAPPED = { no: "No cap that I know of", yes: "Rent control, rent stabilization or a state cap applies", unsure: "Not sure" };
  const DATES = ["noticeOn", "effectiveOn", "leaseEnds"];
  const TEXT = ["landlord", "address", "state"];
  const RETALIATION_DAYS = 180; // many state laws presume retaliation within 90 days to 1 year; 6 months is a common middle
  const TAG = "rent-increase";

  function read(caseData) {
    const t = caseData && caseData.rentIncrease && typeof caseData.rentIncrease === "object" ? caseData.rentIncrease : {};
    const out = { delivered: DELIVERED[t.delivered] ? t.delivered : "", leaseKind: LEASES[t.leaseKind] ? t.leaseKind : "unsure", capped: CAPPED[t.capped] ? t.capped : "unsure",
      oldRent: stored(t.oldRent), newRent: stored(t.newRent), noticeDays: Number.isInteger(t.noticeDays) && t.noticeDays > 0 ? t.noticeDays : 0,
      capPct: typeof t.capPct === "number" && t.capPct > 0 ? t.capPct : 0,
      complaints: (Array.isArray(t.complaints) ? t.complaints : []).filter(x => x && x.id).map(x => ({ id: str(x.id), date: date(x.date), what: str(x.what) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.rentIncrease = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of [["delivered", DELIVERED], ["leaseKind", LEASES], ["capped", CAPPED]]) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of ${Object.keys(map).join(", ")}.` };
    if ("noticeDays" in f) { if (str(f.noticeDays) === "") t.noticeDays = 0; else { const n = Number(f.noticeDays); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: "noticeDays is a whole number of days." }; t.noticeDays = n; } }
    if ("capPct" in f) { if (str(f.capPct) === "") t.capPct = 0; else { const n = Number(String(f.capPct).replace("%", "")); if (!Number.isFinite(n) || n <= 0 || n > 100) return { error: "capPct is a percent, like 5." }; t.capPct = n; } }
    for (const k of [...TEXT, ...DATES, "delivered", "leaseKind", "capped"]) if (k in f) t[k] = str(f[k]);
    for (const k of ["oldRent", "newRent"]) if (k in f) t[k] = dollars(f[k]);
    return { record: save(caseData, t) };
  }
  function addComplaint(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    if (!str(f.what)) return { error: "Say what you asked for or reported." };
    const t = read(caseData), x = { id: `R${t.complaints.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, date: str(f.date), what: str(f.what) };
    t.complaints.push(x); t.complaints.sort((a, b) => a.date.localeCompare(b.date)); save(caseData, t); return { item: x };
  }
  function removeComplaint(caseData, id) { const t = read(caseData), n = t.complaints.length; t.complaints = t.complaints.filter(x => x.id !== id); if (n === t.complaints.length) return { error: `No request ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData) {
    const t = read(caseData), raise = t.newRent > t.oldRent && t.oldRent ? t.newRent - t.oldRent : 0;
    const pct = raise ? Math.round((raise / t.oldRent) * 1000) / 10 : 0;
    const given = t.noticeOn && t.effectiveOn ? daysBetween(t.noticeOn, t.effectiveOn) : null;
    const earliest = t.noticeOn && t.noticeDays ? addDays(t.noticeOn, t.noticeDays) : "";
    const short = !!earliest && !!t.effectiveOn && t.effectiveOn < earliest;
    const duringLease = t.leaseKind === "fixed" && !!t.leaseEnds && !!t.effectiveOn && t.effectiveOn <= t.leaseEnds;
    const overCap = !!(t.capPct && pct > t.capPct);
    const recent = t.noticeOn ? t.complaints.filter(x => x.date <= t.noticeOn && daysBetween(x.date, t.noticeOn) <= RETALIATION_DAYS) : [];
    return { raise, raiseYear: raise * 12, pct, given, earliest, short, duringLease, overCap, recent: recent.map(x => x.id) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (!t.noticeOn) out.push("Enter the date you got the notice and how it was delivered; the notice period usually runs from the day you received it, and mailing can add days.");
    if (!t.noticeDays) out.push("Enter the notice period your state or city requires (often 30 days, sometimes 60 or 90 for larger increases or longer tenancies); look it up in the state's landlord-tenant law or ask a tenant hotline.");
    if (A.short) out.push(`The notice gives ${A.given} days, but the period you entered is ${t.noticeDays}: the increase can't take effect before about ${A.earliest}.`);
    if (A.duringLease) out.push(`The increase starts before your lease ends (${t.leaseEnds}). Most fixed-term leases don't allow a mid-lease increase unless the lease says so; read the rent clause.`);
    if (t.capped === "yes") out.push(A.overCap ? `The increase is ${A.pct}%, above the ${t.capPct}% cap you entered. Check the current allowed amount with the rent board or the state.` : "A cap applies: check the current allowed percentage and any registration or filing the landlord must do, with the rent board or the state.");
    if (t.capped === "unsure") out.push("Check whether your city or state limits increases (rent control, rent stabilization or a statewide cap, often with exemptions for newer buildings and single-family homes).");
    if (A.recent.length) out.push(`The notice came within ${RETALIATION_DAYS} days of a repair request or complaint (${A.recent.join(", ")}). Many states treat an increase soon after a tenant's complaint as possible retaliation; keep proof of the request.`);
    if (A.raise) out.push(`The increase is ${money(A.raise)} a month (${A.pct}%), ${money(A.raiseYear)} a year.`);
    if (t.effectiveOn && today < t.effectiveOn) out.push("Paying the new amount can be taken as agreeing to it; if you dispute it, say so in writing, and if you pay, pay \"under protest\".");
    out.push("Keep paying at least the old rent on time while you dispute it; falling behind can lead to an eviction case. Discrimination is a separate issue: see Fair housing.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  function reasons(t, A) {
    const r = [];
    if (A.short) r.push(`The notice gives ${A.given} days; the law requires at least ${t.noticeDays} days, so the increase can't take effect before ${longDate(A.earliest)}.`);
    if (A.duringLease) r.push(`My lease runs until ${longDate(t.leaseEnds)}, and the rent stays as written until then.`);
    if (A.overCap) r.push(`The increase is ${A.pct}%, above the ${t.capPct}% allowed for this unit.`);
    if (A.recent.length) r.push("The notice came shortly after I asked for repairs or made a complaint, which the law protects.");
    return r;
  }
  function correctHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), r = reasons(t, A);
    return p(longDate(today)) + p(`To: ${esc(t.landlord) || "[landlord or property manager]"}`)
      + p(`Re: Rent increase notice${t.noticeOn ? ` dated ${longDate(t.noticeOn)}` : ""}${t.address ? `, ${esc(t.address)}` : ""}`)
      + p(`I received your notice raising my rent${t.oldRent ? ` from ${money(t.oldRent)}` : ""}${t.newRent ? ` to ${money(t.newRent)}` : ""}${t.effectiveOn ? ` as of ${longDate(t.effectiveOn)}` : ""}.`)
      + (r.length ? p("I don't believe the increase is valid as given:") + `<ul>${r.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : p("Please explain the basis for the increase and confirm that it complies with the notice and any limits that apply to this unit."))
      + p(`Please withdraw or correct the notice in writing. Until then I will continue to pay ${t.oldRent ? money(t.oldRent) : "the current rent"} on time.`)
      + sign(name);
  }
  function boardHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), r = reasons(t, A);
    return p(longDate(today)) + p("To: [rent board, housing department or state agency]")
      + p(`Re: Complaint about a rent increase${t.address ? ` at ${esc(t.address)}` : ""}`)
      + p(`I rent ${esc(t.address) || "[address]"} from ${esc(t.landlord) || "[landlord]"}. On ${longDate(t.noticeOn) || "[date]"} I received notice${t.delivered ? ` (${esc(DELIVERED[t.delivered].toLowerCase())})` : ""} raising the rent${t.oldRent ? ` from ${money(t.oldRent)}` : ""}${t.newRent ? ` to ${money(t.newRent)}` : ""}${A.pct ? ` (${A.pct}%)` : ""}${t.effectiveOn ? `, effective ${longDate(t.effectiveOn)}` : ""}.`)
      + (r.length ? `<ul>${r.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "")
      + (t.complaints.length ? p("Earlier requests and complaints:") + `<ul>${t.complaints.map(x => `<li>${esc(longDate(x.date))}: ${esc(x.what)}</li>`).join("")}</ul>` : "")
      + p("I ask the agency to review the increase and tell me whether it is allowed. Copies of the notice and my lease are attached.")
      + sign(name);
  }
  function protestHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + p(`To: ${esc(t.landlord) || "[landlord or property manager]"}`)
      + p(`Re: Rent payment under protest${t.address ? `, ${esc(t.address)}` : ""}`)
      + p(`I am paying ${t.newRent ? money(t.newRent) : "the increased rent"} under protest and with a full reservation of my rights. Paying it is not agreement that the increase${t.noticeOn ? ` in your notice of ${longDate(t.noticeOn)}` : ""} is valid, and I may ask for the difference back.`)
      + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (t.effectiveOn) out.push({ id: "rin-effective", type: "deadline", kind: "rent-increase", title: "Rent increase takes effect (their date)", due: t.effectiveOn, rule: "Date in the notice", steps: ["Dispute it in writing before this date, or pay under protest."], servedOn: t.noticeOn, method: "", count: 1, done: false });
    if (A.short) out.push({ id: "rin-earliest", type: "deadline", kind: "rent-increase", title: "Earliest date the increase can take effect", due: A.earliest, rule: `${t.noticeDays} days after the notice (period you entered)`, steps: [], servedOn: t.noticeOn, method: "", count: 1, done: false });
    if (t.leaseKind === "fixed" && t.leaseEnds) out.push({ id: "rin-lease", type: "deadline", kind: "rent-increase", title: "Lease ends", due: t.leaseEnds, rule: "Lease end date", steps: ["Check the lease for renewal and notice terms."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { DELIVERED, LEASES, CAPPED, TAG, RETALIATION_DAYS, read, set, addComplaint, removeComplaint, attachDocs, analysis, warnings, correctHtml, boardHtml, protestHtml, deadlineEntries, money };
});
