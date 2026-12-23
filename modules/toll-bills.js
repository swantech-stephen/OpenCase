// Toll bills and violation fees (#1008): toll agencies and rental companies send violation notices with stacked fees
// for tolls that were already paid by transponder, belong to a car the user had already sold, returned or reported
// stolen, or were mailed to an old address. Keeps the car (plate, transponder account, date it left the user's hands),
// each notice N1.. with agency, notice number, travel date, plaza, toll, fees, due date, whether the transponder paid it
// and its status, documents (exhibits), and drafts a dispute to the agency, a request to pay the toll and waive the
// fees, and a dispute to the rental company.
//
//   caseData.tollBills = { plate, state, transponder, rental, goneOn, goneWhy, movedOn,
//     notices: [{ id, agency, number, travelOn, plaza, toll, fees, dueOn, tag, status, disputedOn }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.TollBills) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TollBills = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];

  const GONE = { sold: "Sold or traded", returned: "Rental returned", stolen: "Stolen", plates: "Plates turned in", other: "Other" };
  const TAG_PAID = { yes: "Transponder paid it", no: "No transponder charge", unsure: "Not sure" };
  const STATUS = { open: "Open", disputed: "Disputed", paid: "Paid", dismissed: "Dismissed" };
  const SOON_DAYS = 14;
  const DATES = ["goneOn", "movedOn"];
  const TEXT = ["plate", "state", "transponder", "rental"];
  const TAG = "toll-bills";

  function read(caseData) {
    const t = caseData && caseData.tollBills && typeof caseData.tollBills === "object" ? caseData.tollBills : {};
    const out = { goneWhy: GONE[t.goneWhy] ? t.goneWhy : "",
      notices: (Array.isArray(t.notices) ? t.notices : []).filter(x => x && x.id).map(x => ({ id: str(x.id), agency: str(x.agency), number: str(x.number), travelOn: date(x.travelOn), plaza: str(x.plaza),
        toll: stored(x.toll), fees: stored(x.fees), dueOn: date(x.dueOn), tag: TAG_PAID[x.tag] ? x.tag : "unsure", status: STATUS[x.status] ? x.status : "open", disputedOn: date(x.disputedOn) }))
        .sort((a, b) => (a.travelOn || "9999").localeCompare(b.travelOn || "9999") || a.id.localeCompare(b.id, undefined, { numeric: true })),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.tollBills = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("goneWhy" in f && str(f.goneWhy) && !GONE[f.goneWhy]) return { error: `goneWhy is one of ${Object.keys(GONE).join(", ")}.` };
    for (const k of [...TEXT, ...DATES, "goneWhy"]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function check(f) {
    for (const k of ["travelOn", "dueOn", "disputedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("tag" in f && str(f.tag) && !TAG_PAID[f.tag]) return "tag is yes, no or unsure.";
    if ("status" in f && str(f.status) && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    return "";
  }
  function apply(x, f) {
    for (const k of ["agency", "number", "travelOn", "plaza", "dueOn", "disputedOn"]) if (k in f) x[k] = str(f[k]);
    for (const k of ["toll", "fees"]) if (k in f) x[k] = dollars(f[k]);
    if ("tag" in f) x.tag = str(f.tag) || "unsure";
    if ("status" in f) x.status = str(f.status) || "open";
    if (x.status === "disputed" && !x.disputedOn && f.today) x.disputedOn = f.today;
  }
  function addNotice(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!str(f.travelOn)) return { error: "Enter the date of travel on the notice." };
    if (!dollars(f.toll) && !dollars(f.fees)) return { error: "Enter the toll or the fees on the notice." };
    const t = read(caseData);
    if (str(f.number) && t.notices.some(y => y.number && y.number === str(f.number))) return { error: `Notice ${str(f.number)} is already listed.` };
    const x = { id: `N${t.notices.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, agency: "", number: "", travelOn: "", plaza: "", toll: 0, fees: 0, dueOn: "", tag: "unsure", status: "open", disputedOn: "" };
    apply(x, f); t.notices.push(x); save(caseData, t); return { item: x };
  }
  function updateNotice(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.notices.find(y => y.id === id); if (!x) return { error: `No notice ${id}.` };
    apply(x, { ...f, today: todayIso() }); save(caseData, t); return { item: x };
  }
  function removeNotice(caseData, id) {
    const t = read(caseData), n = t.notices.length;
    t.notices = t.notices.filter(y => y.id !== id);
    if (t.notices.length === n) return { error: `No notice ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  /** Why each notice can be disputed, and the amount in question */
  function reasons(t, x) {
    const r = [];
    if (t.goneOn && x.travelOn && x.travelOn > t.goneOn) r.push({ key: "gone", text: `travel after the car was ${(GONE[t.goneWhy] || "gone").toLowerCase()} on ${t.goneOn}`, amount: x.toll + x.fees });
    if (x.tag === "yes") r.push({ key: "tag", text: "the transponder already paid this toll", amount: x.toll + x.fees });
    if (t.movedOn && x.travelOn && x.travelOn > t.movedOn && x.fees) r.push({ key: "moved", text: "notices may have gone to the old address", amount: x.fees });
    if (x.fees > x.toll && x.toll) r.push({ key: "fees", text: `fees (${money(x.fees)}) larger than the toll (${money(x.toll)})`, amount: x.fees });
    return r;
  }
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.notices.map(x => { const r = reasons(t, x), open = x.status === "open" || x.status === "disputed";
      return { id: x.id, reasons: r, disputable: open ? Math.max(0, ...r.map(y => y.amount)) : 0, open,
        overdue: open && x.status === "open" && !!x.dueOn && x.dueOn < today, soon: open && x.status === "open" && !!x.dueOn && x.dueOn >= today && x.dueOn <= addDays(today, SOON_DAYS) }; });
    const open = t.notices.filter(x => x.status === "open" || x.status === "disputed");
    return { rows, tolls: open.reduce((s, x) => s + x.toll, 0), fees: open.reduce((s, x) => s + x.fees, 0),
      disputable: rows.reduce((s, x) => s + x.disputable, 0), afterGone: rows.filter(x => x.open && x.reasons.some(y => y.key === "gone")).map(x => x.id),
      onTag: rows.filter(x => x.open && x.reasons.some(y => y.key === "tag")).map(x => x.id), overdue: rows.filter(x => x.overdue).map(x => x.id), soon: rows.filter(x => x.soon).map(x => x.id) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.notices.length) out.push("Add each notice: agency, notice number, date of travel, plaza or road, the toll, the fees and the due date.");
    if (!t.plate) out.push("Enter the plate the notices name; check it matches your car (misread plates are common).");
    if (A.afterGone.length) out.push(`${A.afterGone.join(", ")} ${A.afterGone.length === 1 ? "is" : "are"} for travel after the car left your hands. Send the bill of sale, rental return receipt, plate surrender or police report with the dispute.`);
    if (A.onTag.length) out.push(`${A.onTag.join(", ")} ${A.onTag.length === 1 ? "shows" : "show"} the transponder paid. Send the transponder statement with the matching charge; check the plate is listed on the account.`);
    if (A.fees > A.tolls && A.tolls) out.push(`Fees (${money(A.fees)}) are more than the tolls (${money(A.tolls)}). Many agencies waive fees for a first notice or when the toll is paid now; ask.`);
    if (A.overdue.length) out.push(`${A.overdue.join(", ")} ${A.overdue.length === 1 ? "is" : "are"} past due. Unpaid notices can go to collections or lead to a registration hold; dispute in writing now and keep proof of sending.`);
    else if (A.soon.length) out.push(`${A.soon.join(", ")} ${A.soon.length === 1 ? "is" : "are"} due within ${SOON_DAYS} days. Dispute before the due date; many agencies pause fees while a dispute is open.`);
    if (t.rental) out.push(`For a rental car, ${t.rental} may charge its own fee per toll on top of the toll. Compare its charges with the agency's and dispute any toll after the return time.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  function lines(t, A, pick = () => true) {
    return t.notices.filter(x => (x.status === "open" || x.status === "disputed") && pick(x)).map(x => { const r = A.rows.find(y => y.id === x.id).reasons;
      return `Notice ${esc(x.number) || esc(x.id)}${x.agency ? ` (${esc(x.agency)})` : ""}: travel ${longDate(x.travelOn)}${x.plaza ? ` at ${esc(x.plaza)}` : ""}, toll ${money(x.toll)}, fees ${money(x.fees)}${r.length ? `; ${r.map(y => esc(y.text)).join("; ")}` : ""}`; });
  }
  const carLine = t => `${t.plate ? `plate ${esc(t.plate)}${t.state ? ` (${esc(t.state)})` : ""}` : "[plate]"}${t.transponder ? `, transponder account ${esc(t.transponder)}` : ""}`;
  function disputeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), agency = [...new Set(t.notices.map(x => x.agency).filter(Boolean))].join(", ");
    return p(longDate(today)) + p(`To: ${esc(agency) || "[toll agency]"}, violations and disputes`) + p(`Re: Dispute of toll notices, ${carLine(t)}`)
      + p("I dispute these notices:") + ul(lines(t, A).length ? lines(t, A) : ["[notice number, travel date, amount]"])
      + (t.goneOn ? p(`The vehicle was ${esc((GONE[t.goneWhy] || "no longer mine").toLowerCase())} on ${longDate(t.goneOn)}; I enclose proof. I was not responsible for it after that date.`) : "")
      + (A.onTag.length ? p("For the notices marked, my transponder account was charged for the same trip; I enclose the statement.") : "")
      + p("Please dismiss the notices, remove any fees and confirm in writing. Please hold collection and registration action while this dispute is open.") + sign(name);
  }
  function waiveHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), agency = [...new Set(t.notices.map(x => x.agency).filter(Boolean))].join(", ");
    return p(longDate(today)) + p(`To: ${esc(agency) || "[toll agency]"}`) + p(`Re: Request to pay tolls and waive fees, ${carLine(t)}`)
      + p("I am ready to pay the tolls on these notices and ask you to waive the fees:") + ul(lines(t, A).length ? lines(t, A) : ["[notice]"])
      + p(`The tolls total ${money(A.tolls)}; the fees add ${money(A.fees)}.${t.movedOn ? ` I moved on ${longDate(t.movedOn)} and did not receive earlier notices.` : ""} Please confirm the amount to pay to close them.`) + sign(name);
  }
  function rentalHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(t.rental) || "[rental company]"}, customer service and billing`) + p(`Re: Toll charges after rental${t.plate ? `, plate ${esc(t.plate)}` : ""}`)
      + p(`${t.goneOn ? `I returned the car on ${longDate(t.goneOn)}. ` : ""}I dispute these toll charges and fees:`) + ul(lines(t, A).length ? lines(t, A) : ["[charge]"])
      + p("Please reverse the charges and any administrative fees, and send an itemized statement of the tolls you were billed.") + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), out = [];
    for (const x of t.notices) if (x.status === "open" && x.dueOn) out.push({ id: `tol-${x.id}`, type: "deadline", kind: "toll-bills", title: `Toll notice ${x.number || x.id} due`, due: x.dueOn, rule: "Due date on the notice", steps: ["Pay or dispute in writing before this date."], servedOn: x.travelOn, method: "", count: 1, done: false });
    return out;
  }

  return { GONE, TAG_PAID, STATUS, TAG, read, set, addNotice, updateNotice, removeNotice, attachDocs, reasons, analysis, warnings, disputeHtml, waiveHtml, rentalHtml, deadlineEntries, money };
});
