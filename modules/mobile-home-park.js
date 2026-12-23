// Mobile home park (#999): someone owns a manufactured or mobile home but rents the lot it sits on. Most states have a
// separate mobile home park law with longer notice for lot-rent increases and rule changes, limits on fees and on why
// the park can evict (moving the home is costly), rules about billing utilities, and a right to sell the home in place.
// Keeps the lot lease, rent changes, rule changes and other notices N1.., utility bills U1.. (charged versus what the
// park's master bill supports), park problems P1.., documents (exhibits), and drafts an objection to a notice, a
// repair demand, a records request and a complaint to the state agency.
//
//   caseData.mobileHomePark = { park, manager, lot, state, owner, leaseKind, leaseEnds, rent, noticeDays,
//     notices: [{ id, kind, receivedOn, effectiveOn, what, amount }], bills: [{ id, month, charged, basis }],
//     problems: [{ id, what, since, reportedOn, fixedOn }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.MobileHomePark) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MobileHomePark = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH = /^\d{4}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const nextId = (list, p) => `${p}${list.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`;

  const LEASES = { fixed: "Written lease for a term", monthly: "Month to month", none: "No written lease", unsure: "Not sure" };
  const NOTICES = { rent: "Lot rent increase", rule: "New or changed park rule", fee: "New fee or charge", eviction: "Eviction or termination notice", sale: "Park sale or closure", other: "Other notice" };
  const TEXT = ["park", "manager", "lot", "state", "owner"];
  const TAG = "mobile-home-park";

  function read(caseData) {
    const t = caseData && caseData.mobileHomePark && typeof caseData.mobileHomePark === "object" ? caseData.mobileHomePark : {};
    const arr = k => (Array.isArray(t[k]) ? t[k] : []).filter(x => x && x.id);
    const out = { leaseKind: LEASES[t.leaseKind] ? t.leaseKind : "unsure", leaseEnds: date(t.leaseEnds), rent: stored(t.rent),
      noticeDays: Number.isInteger(t.noticeDays) && t.noticeDays > 0 ? t.noticeDays : 0,
      notices: arr("notices").map(x => ({ id: str(x.id), kind: NOTICES[x.kind] ? x.kind : "other", receivedOn: date(x.receivedOn), effectiveOn: date(x.effectiveOn), what: str(x.what), amount: stored(x.amount) })),
      bills: arr("bills").map(x => ({ id: str(x.id), month: MONTH.test(str(x.month)) ? str(x.month) : "", charged: stored(x.charged), basis: stored(x.basis) })),
      problems: arr("problems").map(x => ({ id: str(x.id), what: str(x.what), since: date(x.since), reportedOn: date(x.reportedOn), fixedOn: date(x.fixedOn) })), docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.mobileHomePark = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("leaseEnds" in f && str(f.leaseEnds) && !ISO.test(str(f.leaseEnds))) return { error: "leaseEnds should be YYYY-MM-DD." };
    if ("leaseKind" in f && !LEASES[f.leaseKind]) return { error: `leaseKind is one of ${Object.keys(LEASES).join(", ")}.` };
    if ("noticeDays" in f) { if (str(f.noticeDays) === "") t.noticeDays = 0; else { const n = Number(f.noticeDays); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: "noticeDays is a whole number of days." }; t.noticeDays = n; } }
    for (const k of [...TEXT, "leaseKind", "leaseEnds"]) if (k in f) t[k] = str(f[k]);
    if ("rent" in f) t.rent = dollars(f.rent);
    return { record: save(caseData, t) };
  }
  function addNotice(caseData, f = {}) {
    if (!NOTICES[f.kind]) return { error: `kind is one of ${Object.keys(NOTICES).join(", ")}.` };
    if (!ISO.test(str(f.receivedOn))) return { error: "receivedOn should be YYYY-MM-DD." };
    if (str(f.effectiveOn) && !ISO.test(str(f.effectiveOn))) return { error: "effectiveOn should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: nextId(t.notices, "N"), kind: f.kind, receivedOn: str(f.receivedOn), effectiveOn: str(f.effectiveOn), what: str(f.what), amount: dollars(f.amount) };
    t.notices.push(x); t.notices.sort((a, b) => a.receivedOn.localeCompare(b.receivedOn)); save(caseData, t); return { item: x };
  }
  function addBill(caseData, f = {}) {
    if (!MONTH.test(str(f.month))) return { error: "month should be YYYY-MM." };
    const charged = dollars(f.charged); if (!charged) return { error: "Enter what the park charged." };
    const t = read(caseData), x = { id: nextId(t.bills, "U"), month: str(f.month), charged, basis: dollars(f.basis) };
    t.bills.push(x); t.bills.sort((a, b) => a.month.localeCompare(b.month)); save(caseData, t); return { item: x };
  }
  function addProblem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Describe the problem." };
    for (const k of ["since", "reportedOn", "fixedOn"]) if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const t = read(caseData), x = { id: nextId(t.problems, "P"), what: str(f.what), since: str(f.since), reportedOn: str(f.reportedOn), fixedOn: str(f.fixedOn) };
    t.problems.push(x); save(caseData, t); return { item: x };
  }
  function updateProblem(caseData, id, f = {}) {
    const t = read(caseData), x = t.problems.find(y => y.id === id); if (!x) return { error: `No problem ${id}.` };
    for (const k of ["since", "reportedOn", "fixedOn"]) if (k in f) { if (str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` }; x[k] = str(f[k]); }
    if ("what" in f && str(f.what)) x.what = str(f.what);
    save(caseData, t); return { item: x };
  }
  function remove(caseData, id) {
    const t = read(caseData), key = { N: "notices", U: "bills", P: "problems" }[str(id)[0]];
    if (!key) return { error: `No item ${id}.` };
    const n = t[key].length; t[key] = t[key].filter(x => x.id !== id); if (n === t[key].length) return { error: `No item ${id}.` };
    save(caseData, t); return { removed: id };
  }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const short = t.noticeDays ? t.notices.filter(x => (x.kind === "rent" || x.kind === "rule" || x.kind === "fee") && x.effectiveOn && x.effectiveOn < addDays(x.receivedOn, t.noticeDays)).map(x => x.id) : [];
    const over = t.bills.filter(x => x.basis && x.charged > x.basis);
    const overTotal = over.reduce((s, x) => s + x.charged - x.basis, 0);
    const open = t.problems.filter(x => !x.fixedOn);
    const longOpen = open.filter(x => x.reportedOn && daysBetween(x.reportedOn, today) > 30).map(x => x.id);
    const eviction = t.notices.filter(x => x.kind === "eviction");
    const sale = t.notices.some(x => x.kind === "sale");
    const rentNotices = t.notices.filter(x => x.kind === "rent" && x.amount);
    const latest = rentNotices.length ? rentNotices[rentNotices.length - 1] : null;
    const raise = latest && t.rent && latest.amount > t.rent ? latest.amount - t.rent : 0;
    return { short, over: over.map(x => x.id), overTotal, open: open.map(x => x.id), longOpen, eviction: eviction.map(x => x.id), sale, raise, raisePct: raise ? Math.round(raise / t.rent * 1000) / 10 : 0 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    out.push("Most states have a separate law for mobile and manufactured home parks (often called a Mobile Home Residency Law or Manufactured Housing Act), with rules different from regular rentals. Look up your state's and keep a copy.");
    if (!t.noticeDays) out.push("Enter the notice period your state's park law requires for rent increases and rule changes (often 60 or 90 days); many states require longer notice for parks than for apartments.");
    if (A.short.length) out.push(`Notice ${A.short.join(", ")} takes effect sooner than the ${t.noticeDays} days you entered.`);
    if (A.raise) out.push(`The lot rent goes up ${money(A.raise)} a month (${A.raisePct}%). Some states and cities cap park rent increases or require the park to justify them.`);
    if (A.over.length) out.push(`Utility bills ${A.over.join(", ")} charge ${money(A.overTotal)} more than the basis you entered. Many states bar parks from marking up utilities above what the utility charges them; ask for the master bill.`);
    if (A.longOpen.length) out.push(`Problems ${A.longOpen.join(", ")} were reported more than 30 days ago and aren't fixed. Parks usually must maintain roads, common areas, and water, sewer and electric lines up to the lot.`);
    if (A.eviction.length) out.push("Eviction notices: many states allow a park to end a tenancy only for listed reasons (unpaid rent, serious rule violations, change of land use) and with long notice. Don't ignore it, keep paying rent, and get help quickly: moving a home is costly and sometimes impossible. See Being evicted.");
    if (A.sale) out.push("When a park is sold or closed, some states give residents notice, relocation money or a right to buy the park as a group. Ask the state agency.");
    out.push("Get every rule change, fee and notice in writing, and keep receipts for lot rent. You usually have a right to sell your home in place; the park may screen the buyer but often can't unreasonably refuse.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = (name, t) => p(`${esc(name) || "[your name]"}<br>${t.lot ? `Lot ${esc(t.lot)}, ` : ""}${esc(t.park) || "[park]"}<br>[phone, email]`);
  const to = t => p(`To: ${esc(t.manager || t.owner || t.park) || "[park manager or owner]"}`);
  function objectionHtml(caseData, { name = "", today = todayIso(), notice = "" } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), n = t.notices.find(x => x.id === notice) || t.notices.filter(x => x.kind !== "eviction").at(-1);
    return p(longDate(today)) + to(t)
      + p(`Re: ${n ? `${esc(NOTICES[n.kind])} received ${longDate(n.receivedOn)}` : "Your notice"}${t.lot ? `, Lot ${esc(t.lot)}` : ""}`)
      + p(`I received your notice${n && n.what ? ` (${esc(n.what)})` : ""}${n && n.effectiveOn ? `, effective ${longDate(n.effectiveOn)}` : ""}.`)
      + (n && A.short.includes(n.id) ? p(`It does not give the ${t.noticeDays} days' notice the law requires, so it can't take effect before ${longDate(addDays(n.receivedOn, t.noticeDays))}.`) : "")
      + (n && n.kind === "rent" && A.raise ? p(`The increase is ${money(A.raise)} a month (${A.raisePct}%). Please explain how it was calculated and what it pays for.`) : "")
      + p("I object to the change and ask you to withdraw it or confirm in writing that it complies with the state's mobile home park law and my lease. Until then I will keep paying my current lot rent on time and following the existing rules.")
      + sign(name, t);
  }
  function repairHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), open = t.problems.filter(x => !x.fixedOn);
    return p(longDate(today)) + to(t) + p(`Re: Repairs needed${t.lot ? `, Lot ${esc(t.lot)}` : ""}`)
      + p("The following problems are the park's responsibility and are not fixed:")
      + `<ul>${(open.length ? open : [{ what: "[problem]" }]).map(x => `<li>${esc(x.what)}${x.since ? `, since ${esc(longDate(x.since))}` : ""}${x.reportedOn ? `, reported ${esc(longDate(x.reportedOn))}` : ""}</li>`).join("")}</ul>`
      + p("Please fix them within 14 days and tell me in writing when the work will be done. Photos are attached.")
      + sign(name, t);
  }
  function recordsHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return p(longDate(today)) + to(t) + p(`Re: Request for park records${t.lot ? `, Lot ${esc(t.lot)}` : ""}`)
      + p("Please give me copies of:") + `<ol><li>My signed lot lease or rental agreement, and the park rules in effect now.</li><li>Every rule change and fee notice sent to residents in the past two years.</li><li>The master utility bills for the park for the months I was billed${t.bills.length ? ` (${esc(t.bills.map(x => x.month).join(", "))})` : ""}, and how my share was calculated.</li><li>My payment ledger.</li></ol>`
      + p("If state law gives residents a right to these records, I ask for them within the time it sets.") + sign(name, t);
  }
  function agencyHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    const items = [
      ...t.notices.map(x => `${NOTICES[x.kind]} received ${longDate(x.receivedOn)}${x.effectiveOn ? `, effective ${longDate(x.effectiveOn)}` : ""}${x.what ? `: ${x.what}` : ""}${A.short.includes(x.id) ? " (short notice)" : ""}`),
      ...(A.over.length ? [`Utility charges above the park's cost: ${money(A.overTotal)} over ${A.over.length} month${A.over.length === 1 ? "" : "s"}`] : []),
      ...t.problems.filter(x => !x.fixedOn).map(x => `Unrepaired: ${x.what}${x.reportedOn ? ` (reported ${longDate(x.reportedOn)})` : ""}`)];
    return p(longDate(today)) + p("To: [state agency for manufactured housing or mobile home parks, or the attorney general's consumer office]")
      + p(`Re: Complaint about ${esc(t.park) || "[park name]"}${t.state ? `, ${esc(t.state)}` : ""}`)
      + p(`I own my home and rent Lot ${esc(t.lot) || "[number]"} at ${esc(t.park) || "[park]"}, managed by ${esc(t.manager || t.owner) || "[manager or owner]"}.${t.rent ? ` My lot rent is ${money(t.rent)} a month.` : ""}`)
      + (items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "")
      + p("I ask the agency to look into these practices. Copies of the notices, bills and photos are attached.") + sign(name, t);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), out = [];
    for (const x of t.notices) if (x.effectiveOn) out.push({ id: `mhp-${x.id}`, type: "deadline", kind: "mobile-home-park", title: `${NOTICES[x.kind]} takes effect (their date)`, due: x.effectiveOn, rule: "Date in the park's notice", steps: [x.kind === "eviction" ? "Get help now; see Being evicted." : "Object in writing before this date."], servedOn: x.receivedOn, method: "", count: 1, done: false });
    if (t.leaseKind === "fixed" && t.leaseEnds) out.push({ id: "mhp-lease", type: "deadline", kind: "mobile-home-park", title: "Lot lease ends", due: t.leaseEnds, rule: "Lease end date", steps: ["Check renewal terms."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { LEASES, NOTICES, TAG, read, set, addNotice, addBill, addProblem, updateProblem, remove, attachDocs, analysis, warnings, objectionHtml, repairHtml, recordsHtml, agencyHtml, deadlineEntries, money };
});
