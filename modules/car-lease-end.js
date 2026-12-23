// Car lease end charges (#1021): at lease end, lessors bill excess wear and use, excess miles, a disposition fee and
// missing items, often from an inspection the customer never saw. Keeps the lease (lessor, VIN, allowed miles and the
// rate per mile, start and return odometer), the return and inspection, and the final bill line by line (C1..) with
// whether each wear item is within the lessor's own wear guide and has a photo, plus documents (exhibits). Flags mileage
// math that doesn't match the odometer, normal wear billed, wear charges with no inspection report or photo, and a
// disposition fee when the customer bought or leased again. Drafts a line-by-line dispute, a request for the inspection
// report and photos, and a state attorney general complaint.
//
//   caseData.carLeaseEnd = { lessor, vin, allowedMiles, perMile, startMiles, returnMiles, returnedOn, inspectedOn,
//     gotReport, stayed, billOn, disputeOn, charges: [{ id, kind, item, amount, inGuide, photo, status }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.CarLeaseEnd) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CarLeaseEnd = factory();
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
  const miles = v => { const n = Number(str(v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0; };
  const yes = v => v === true || v === "true" || v === "yes";

  const KINDS = { mileage: "Excess miles", wear: "Excess wear and use", disposition: "Disposition or turn-in fee", missing: "Missing item (key, manual, mat)", other: "Other" };
  const IN_GUIDE = { "": "Not checked", yes: "Within guide (normal)", no: "Beyond guide" };
  const STATUS = { open: "Disputed or unpaid", waived: "Waived or removed", paid: "Paid" };
  const DISPUTE_DAYS = 30, REPLY_DAYS = 30;
  const TAG = "car-lease-end";
  const DATES = ["returnedOn", "inspectedOn", "billOn", "disputeOn"];

  function read(caseData) {
    const t = caseData && caseData.carLeaseEnd && typeof caseData.carLeaseEnd === "object" ? caseData.carLeaseEnd : {};
    return { lessor: str(t.lessor), vin: str(t.vin).toUpperCase(), allowedMiles: miles(t.allowedMiles), perMile: stored(t.perMile), startMiles: miles(t.startMiles), returnMiles: miles(t.returnMiles),
      returnedOn: date(t.returnedOn), inspectedOn: date(t.inspectedOn), gotReport: t.gotReport === true, stayed: t.stayed === true, billOn: date(t.billOn), disputeOn: date(t.disputeOn),
      charges: (Array.isArray(t.charges) ? t.charges : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", item: str(x.item), amount: stored(x.amount),
        inGuide: IN_GUIDE[x.inGuide] ? x.inGuide : "", photo: x.photo === true, status: STATUS[x.status] ? x.status : "open" })),
      docs: uids(t.docs) };
  }
  const save = (caseData, t) => { caseData.carLeaseEnd = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const k of ["lessor", "vin", ...DATES]) if (k in f) t[k] = k === "vin" ? str(f[k]).toUpperCase() : str(f[k]);
    for (const k of ["allowedMiles", "startMiles", "returnMiles"]) if (k in f) t[k] = miles(f[k]);
    if ("perMile" in f) t.perMile = dollars(f.perMile);
    for (const k of ["gotReport", "stayed"]) if (k in f) t[k] = yes(f[k]);
    return { record: save(caseData, t) };
  }
  function check(f) {
    if ("kind" in f && str(f.kind) && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("inGuide" in f && str(f.inGuide) && !IN_GUIDE[f.inGuide]) return "inGuide is yes, no or blank.";
    if ("status" in f && str(f.status) && !STATUS[f.status]) return `status is one of ${Object.keys(STATUS).join(", ")}.`;
    return "";
  }
  function apply(x, f) {
    if ("kind" in f) x.kind = str(f.kind) || "other";
    for (const k of ["item", "inGuide"]) if (k in f) x[k] = str(f[k]);
    if ("status" in f) x.status = str(f.status) || "open";
    if ("amount" in f) x.amount = dollars(f.amount);
    if ("photo" in f) x.photo = yes(f.photo);
  }
  function addCharge(caseData, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    if (!dollars(f.amount)) return { error: "Enter the amount charged." };
    const t = read(caseData), x = { id: `C${t.charges.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, kind: "wear", item: "", amount: 0, inGuide: "", photo: false, status: "open" };
    apply(x, f); t.charges.push(x); save(caseData, t); return { item: x };
  }
  function updateCharge(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.charges.find(y => y.id === id); if (!x) return { error: `No charge ${id}.` };
    apply(x, f); save(caseData, t); return { item: x };
  }
  function removeCharge(caseData, id) {
    const t = read(caseData), n = t.charges.length;
    t.charges = t.charges.filter(y => y.id !== id);
    if (t.charges.length === n) return { error: `No charge ${id}.` };
    save(caseData, t); return { ok: true };
  }
  function attachDocs(caseData, list) { const t = read(caseData); t.docs = uids([...t.docs, ...(list || [])]); save(caseData, t); return t.docs; }

  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), open = t.charges.filter(x => x.status === "open");
    const driven = t.returnMiles > t.startMiles ? t.returnMiles - t.startMiles : 0;
    const known = !!(t.returnMiles && t.allowedMiles && t.perMile);
    const overMiles = known ? Math.max(0, driven - t.allowedMiles) : 0, mileageDue = overMiles * t.perMile;
    const mileageBilled = t.charges.filter(x => x.kind === "mileage" && x.status !== "waived").reduce((s, x) => s + x.amount, 0);
    const wear = open.filter(x => x.kind === "wear");
    return { driven, overMiles, mileageDue, mileageBilled, mileageOver: known && mileageBilled > mileageDue + 100 ? mileageBilled - mileageDue : 0,
      normalWear: wear.filter(x => x.inGuide === "yes").map(x => x.id), noPhoto: wear.filter(x => !x.photo).map(x => x.id),
      noReport: wear.length > 0 && !t.gotReport, dispoWaive: t.stayed ? open.filter(x => x.kind === "disposition").map(x => x.id) : [],
      billed: t.charges.reduce((s, x) => s + x.amount, 0), disputed: open.reduce((s, x) => s + x.amount, 0),
      disputeBy: t.billOn ? addDays(t.billOn, DISPUTE_DAYS) : "", replyBy: t.disputeOn ? addDays(t.disputeOn, REPLY_DAYS) : "",
      overdue: !!t.disputeOn && open.length > 0 && today > addDays(t.disputeOn, REPLY_DAYS),
      near: !t.disputeOn && !!t.billOn && open.length > 0 && today <= addDays(t.billOn, DISPUTE_DAYS) && today >= addDays(t.billOn, DISPUTE_DAYS - 10) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.charges.length) out.push("Add each line of the final bill: excess miles, each wear item, the disposition fee and anything missing.");
    if (!t.inspectedOn) out.push("Before you return a leased car, ask for a free pre-return inspection and keep the report; take dated photos and video of every panel, wheel, tire and the interior at turn-in.");
    if (A.mileageOver) out.push(`Mileage billed is ${money(A.mileageOver)} more than the odometer supports: ${A.driven.toLocaleString("en-US")} miles driven, ${t.allowedMiles.toLocaleString("en-US")} allowed, ${A.overMiles.toLocaleString("en-US")} over at ${money(t.perMile)} = ${money(A.mileageDue)}.`);
    if (A.normalWear.length) out.push(`${A.normalWear.join(", ")}: within the lessor's own wear guide. Ask that ${A.normalWear.length === 1 ? "it be" : "they be"} removed as normal wear and tear.`);
    if (A.noReport) out.push("Wear charges without a copy of the inspection report. Ask for the report, the photos and the repair estimates behind each charge.");
    if (A.noPhoto.length) out.push(`${A.noPhoto.join(", ")}: no photo of the damage. Ask for one; a charge you can't see is hard to check.`);
    if (A.dispoWaive.length) out.push(`${A.dispoWaive.join(", ")}: you bought the car or leased again with the same lessor, and many lessors waive the disposition fee then. Ask for it to be removed.`);
    if (A.near) out.push(`Dispute in writing by ${longDate(A.disputeBy)}; many lessors give about 30 days from the bill.`);
    if (A.overdue) out.push(`No answer ${REPLY_DAYS} days after your dispute. Follow up, and complain to your state attorney general if it's still unresolved. Ask the lessor not to send the disputed amount to collections or report it while it's in dispute.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email, account number]")}`);
  const head = (t, today, re) => p(longDate(today)) + p(`To: ${esc(t.lessor) || "[lessor]"}, lease-end department`) + p(`Re: ${re}${t.vin ? `, VIN ${esc(t.vin)}` : ""}`);
  function reasons(t, A, x) {
    const r = [];
    if (x.kind === "mileage" && A.mileageOver) r.push(`the odometer shows ${A.overMiles.toLocaleString("en-US")} miles over, which is ${money(A.mileageDue)}`);
    if (A.normalWear.includes(x.id)) r.push("this is normal wear under your own wear guide");
    if (x.kind === "wear" && A.noReport) r.push("I was not given the inspection report");
    if (A.noPhoto.includes(x.id)) r.push("no photo was provided");
    if (A.dispoWaive.includes(x.id)) r.push("I bought the vehicle or leased again with you");
    return r;
  }
  function disputeHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = t.charges.filter(x => x.status === "open");
    return head(t, today, `Dispute of lease-end charges${t.billOn ? ` billed ${longDate(t.billOn)}` : ""}`)
      + p(`I returned the vehicle${t.returnedOn ? ` on ${longDate(t.returnedOn)}` : ""}${t.returnMiles ? ` with ${t.returnMiles.toLocaleString("en-US")} miles` : ""}. I dispute these charges:`)
      + ul(list.length ? list.map(x => { const r = reasons(t, A, x); return `${esc(KINDS[x.kind])}${x.item ? `: ${esc(x.item)}` : ""}, ${money(x.amount)}${r.length ? `. ${r.join("; ")}` : ""}`; }) : ["[charges]"])
      + p(`Total disputed: ${money(A.disputed)}. Please remove these charges, send the inspection report, photos and repair estimates behind any you keep, and don't send the disputed amount to collections or report it while it is in dispute.`) + sign(name);
  }
  function reportHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Request for the turn-in inspection report and photos")
      + p(`Please send me the complete turn-in inspection report${t.inspectedOn ? ` from ${longDate(t.inspectedOn)}` : ""}, every photo, the odometer reading recorded at turn-in, the wear-and-use guide that applies to my lease, and any repair estimates or invoices behind the charges on my final bill.`)
      + p("Please hold the account from collections until I've had a chance to review them.") + sign(name);
  }
  function agHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), list = t.charges.filter(x => x.status === "open");
    return p(longDate(today)) + p("To: State Attorney General, consumer protection division") + p(`Re: ${esc(t.lessor) || "[lessor]"}: lease-end charges`)
      + p(`I leased a vehicle from ${esc(t.lessor) || "[lessor]"}${t.vin ? ` (VIN ${esc(t.vin)})` : ""} and returned it${t.returnedOn ? ` on ${longDate(t.returnedOn)}` : ""}. The lessor billed charges I dispute:`)
      + ul(list.length ? list.map(x => `${esc(KINDS[x.kind])}${x.item ? `: ${esc(x.item)}` : ""}, ${money(x.amount)}`) : ["[charges]"])
      + p(`${t.disputeOn ? `I disputed them on ${longDate(t.disputeOn)} and they have not been resolved. ` : ""}I ask for help getting the charges reviewed and removed.`) + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [], open = t.charges.some(x => x.status === "open");
    if (open && t.billOn && !t.disputeOn) out.push({ id: "cln-dispute", type: "deadline", kind: "car-lease-end", title: `Dispute lease-end charges with ${t.lessor || "the lessor"}`, due: A.disputeBy, rule: "About 30 days from the bill; check your lease and the bill", steps: ["Send the dispute in writing; ask for the inspection report and photos."], servedOn: t.billOn, method: "", count: 1, done: false });
    if (open && t.disputeOn) out.push({ id: "cln-reply", type: "deadline", kind: "car-lease-end", title: `${t.lessor || "Lessor"} answer on lease-end dispute`, due: A.replyBy, rule: `${REPLY_DAYS} days after the dispute`, steps: ["Follow up; complain to the state attorney general if unresolved."], servedOn: t.disputeOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, IN_GUIDE, STATUS, TAG, read, set, addCharge, updateCharge, removeCharge, attachDocs, analysis, warnings, disputeHtml, reportHtml, agHtml, deadlineEntries, money };
});
