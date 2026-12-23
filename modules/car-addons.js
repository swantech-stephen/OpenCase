// Car add-on refunds (#1002): GAP coverage, vehicle service contracts ("extended warranties"), tire and wheel, key,
// paint and theft-protection plans are usually sold with the car and rolled into the loan. When the loan is paid off
// early, the car is traded, totaled or repossessed, or the buyer cancels, the unused part is usually refundable (most
// contracts say pro rata by time or miles, minus a cancellation fee), and add-ons the buyer never agreed to can be
// challenged in full. Keeps the deal, why it ended, each add-on A1.. with price, term, start, fee and whether the buyer
// signed for it, the refund request and what was paid, documents (exhibits), and estimates each refund. Drafts a
// cancellation and refund request, a follow-up and an attorney general complaint.
//
//   caseData.carAddons = { dealer, lender, car, state, boughtOn, endedOn, endReason, requestedOn, waitDays,
//     addons: [{ id, kind, name, administrator, price, months, startOn, fee, agreed, refunded, refundedOn }], docs: [uid] }
//
// Pure logic with no DOM code, shared by the browser (window.CarAddons) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CarAddons = factory();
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

  const KINDS = { gap: "GAP coverage", service: "Service contract or extended warranty", tire: "Tire and wheel", key: "Key replacement", appearance: "Paint, interior or dent protection", theft: "Theft or etch protection", maintenance: "Prepaid maintenance", life: "Credit life or disability insurance", other: "Other add-on" };
  const ENDS = { payoff: "Paid off early or refinanced", trade: "Traded in or sold", total: "Totaled or stolen", repo: "Repossessed", cancel: "Cancelling, still own the car" };
  const AGREED = { yes: "Signed for it", no: "Never agreed to it", unsure: "Not sure" };
  const DAY_MONTH = 30.4375;
  const DATES = ["boughtOn", "endedOn", "requestedOn"];
  const TEXT = ["dealer", "lender", "car", "state"];
  const TAG = "car-addons";

  function read(caseData) {
    const t = caseData && caseData.carAddons && typeof caseData.carAddons === "object" ? caseData.carAddons : {};
    const out = { endReason: ENDS[t.endReason] ? t.endReason : "", waitDays: Number.isInteger(t.waitDays) && t.waitDays > 0 ? t.waitDays : 30,
      addons: (Array.isArray(t.addons) ? t.addons : []).filter(x => x && x.id).map(x => ({ id: str(x.id), kind: KINDS[x.kind] ? x.kind : "other", name: str(x.name), administrator: str(x.administrator),
        price: stored(x.price), months: Number.isInteger(x.months) && x.months > 0 ? x.months : 0, startOn: date(x.startOn), fee: stored(x.fee), agreed: AGREED[x.agreed] ? x.agreed : "unsure", refunded: stored(x.refunded), refundedOn: date(x.refundedOn) })),
      docs: uids(t.docs) };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.carAddons = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("endReason" in f && str(f.endReason) && !ENDS[f.endReason]) return { error: `endReason is one of ${Object.keys(ENDS).join(", ")}.` };
    if ("waitDays" in f) { const n = Number(str(f.waitDays) || 30); if (!Number.isInteger(n) || n < 1 || n > 365) return { error: "waitDays is a whole number of days." }; t.waitDays = n; }
    for (const k of [...TEXT, ...DATES, "endReason"]) if (k in f) t[k] = str(f[k]);
    return { record: save(caseData, t) };
  }
  function check(f) {
    if ("kind" in f && !KINDS[f.kind]) return `kind is one of ${Object.keys(KINDS).join(", ")}.`;
    if ("agreed" in f && str(f.agreed) && !AGREED[f.agreed]) return "agreed is yes, no or unsure.";
    for (const k of ["startOn", "refundedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("months" in f && str(f.months) !== "") { const n = Number(f.months); if (!Number.isInteger(n) || n < 1 || n > 240) return "months is the term in whole months."; }
    return "";
  }
  function apply(x, f) {
    for (const k of ["kind", "name", "administrator", "startOn", "refundedOn", "agreed"]) if (k in f) x[k] = str(f[k]) || (k === "agreed" ? "unsure" : "");
    for (const k of ["price", "fee", "refunded"]) if (k in f) x[k] = dollars(f[k]);
    if ("months" in f) x.months = str(f.months) === "" ? 0 : Number(f.months);
  }
  function addAddon(caseData, f = {}) {
    const bad = check({ kind: "other", ...f }); if (bad) return { error: bad };
    if (!dollars(f.price)) return { error: "Enter the price charged for it." };
    const t = read(caseData), x = { id: `A${t.addons.reduce((m, y) => Math.max(m, Number(y.id.slice(1)) || 0), 0) + 1}`, kind: "other", name: "", administrator: "", price: 0, months: 0, startOn: t.boughtOn, fee: 0, agreed: "unsure", refunded: 0, refundedOn: "" };
    apply(x, { kind: "other", ...f }); t.addons.push(x); save(caseData, t); return { item: x };
  }
  function updateAddon(caseData, id, f = {}) {
    const bad = check(f); if (bad) return { error: bad };
    const t = read(caseData), x = t.addons.find(y => y.id === id); if (!x) return { error: `No add-on ${id}.` };
    apply(x, f); save(caseData, t); return { item: x };
  }
  function removeAddon(caseData, id) { const t = read(caseData), n = t.addons.length; t.addons = t.addons.filter(x => x.id !== id); if (n === t.addons.length) return { error: `No add-on ${id}.` }; save(caseData, t); return { removed: id }; }
  function attachDocs(caseData, list = []) { const t = read(caseData); t.docs = uids([...t.docs, ...list]); save(caseData, t); return { docs: t.docs }; }

  // Pro rata by time: price × unused months ÷ term, less the fee. A product never agreed to: the full price.
  function estimate(t, x) {
    if (x.agreed === "no") return { due: x.price, basis: "full price, not agreed to" };
    if ((x.kind === "gap" || x.kind === "life") && t.endReason === "total") return { due: 0, basis: "may have paid out on the loss; check" };
    const end = t.endedOn, start = x.startOn || t.boughtOn;
    if (!end || !start || !x.months) return { due: 0, basis: "needs start, end and term" };
    const used = Math.max(0, daysBetween(start, end) / DAY_MONTH), left = Math.max(0, x.months - used);
    return { due: Math.max(0, Math.round(x.price * left / x.months) - x.fee), basis: `${Math.round(left)} of ${x.months} months unused, pro rata${x.fee ? `, less ${money(x.fee)} fee` : ""}` };
  }
  function analysis(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const rows = t.addons.map(x => { const e = estimate(t, x); return { id: x.id, due: e.due, basis: e.basis, refunded: x.refunded, short: Math.max(0, e.due - x.refunded) }; });
    const due = rows.reduce((s, x) => s + x.due, 0), refunded = rows.reduce((s, x) => s + x.refunded, 0), short = rows.reduce((s, x) => s + x.short, 0);
    const waitUntil = t.requestedOn ? addDays(t.requestedOn, t.waitDays) : "";
    const pending = t.addons.filter(x => !x.refundedOn && rows.find(y => y.id === x.id).due > 0).map(x => x.id);
    return { rows, due, refunded, short, waitUntil, overdue: !!waitUntil && today > waitUntil && pending.length > 0, pending, notAgreed: t.addons.filter(x => x.agreed === "no").map(x => x.id) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), out = [];
    if (!t.addons.length) out.push("List each add-on from the buyer's order and the retail installment contract (the itemization of amount financed shows each one and its price). Ask the dealer for copies of each add-on's own contract.");
    if (!t.endReason || !t.endedOn) out.push("Enter when and how the loan or the contract ended (payoff, trade, total loss, repossession, or cancelling while you still own the car); refunds count from that date.");
    if (A.notAgreed.length) out.push(`You say you never agreed to ${A.notAgreed.join(", ")}. Compare the signed papers with what you were told; add-ons slipped in without consent can be challenged for the full price, and the FTC and state attorneys general pursue dealers for this.`);
    if (t.endReason === "total") out.push("After a total loss, GAP may have paid part of the loan; any service contract, tire, key or appearance plan is usually still refundable.");
    if (t.endReason === "repo") out.push("After a repossession, unused add-ons should be refunded and credited to what you owe; check the lender's deficiency notice for those credits.");
    if (t.endReason === "payoff" || t.endReason === "trade") out.push("When the loan is paid off or the car is traded, the add-ons don't cancel on their own in most cases: you have to ask, often the dealer and the administrator named in each contract.");
    if (A.due) out.push(`Estimated refunds: ${money(A.due)}${A.refunded ? `; ${money(A.refunded)} paid so far, ${money(A.short)} still due` : ""}. The contract's own formula controls (some use miles, or a front-loaded \"rule of 78\"); this is an estimate.`);
    if (t.lender) out.push("If the loan is still open, the refund usually goes to the lender to lower the balance; ask for a payoff letter showing it. If it's paid off, the refund comes to you.");
    if (A.overdue) out.push(`It has been more than ${t.waitDays} days since you asked (${t.requestedOn}) and ${A.pending.join(", ")} ${A.pending.length === 1 ? "hasn't" : "haven't"} been refunded. Send a follow-up and complain to the state attorney general; some states set a deadline for these refunds.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}<br>${esc("[address, phone, email]")}`);
  const ul = list => `<ul>${list.map(x => `<li>${x}</li>`).join("")}</ul>`;
  function addonLines(t, A) {
    return t.addons.map(x => { const r = A.rows.find(y => y.id === x.id); return `${esc(x.name || KINDS[x.kind])}${x.administrator ? ` (${esc(x.administrator)})` : ""}: ${money(x.price)}${x.months ? `, ${x.months}-month term` : ""}${x.agreed === "no" ? ", which I never agreed to" : ""}${r && r.due ? `; refund due about ${money(r.due)}` : ""}`; });
  }
  function cancelHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: ${esc(t.dealer) || "[dealer]"} and the administrator of each contract below${t.lender ? `; copy to ${esc(t.lender)}` : ""}`)
      + p(`Re: Cancellation and refund of add-on products${t.car ? `, ${esc(t.car)}` : ""}${t.boughtOn ? `, bought ${longDate(t.boughtOn)}` : ""}`)
      + p(`${t.endReason && t.endedOn ? `On ${longDate(t.endedOn)} my loan or contract ended (${esc(ENDS[t.endReason].toLowerCase())}). ` : ""}I cancel these products and ask for a refund of the unused part, as each contract provides:`)
      + ul(addonLines(t, A).length ? addonLines(t, A) : ["[product, price, term]"])
      + (A.notAgreed.length ? p("I did not agree to the products marked above and ask for a refund of their full price.") : "")
      + p(`Please send the refunds${t.lender && t.endReason !== "payoff" && t.endReason !== "trade" ? ` to ${esc(t.lender)} to credit my account, with a statement showing the credit` : " to me"} within ${t.waitDays} days, with a written calculation for each.`)
      + sign(name);
  }
  function followupHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today }), pend = t.addons.filter(x => A.pending.includes(x.id));
    return p(longDate(today)) + p(`To: ${esc(t.dealer) || "[dealer]"}`) + p("Re: Add-on refunds not yet paid")
      + p(`On ${longDate(t.requestedOn) || "[date]"} I asked for refunds of these products and have not received them:`)
      + ul((pend.length ? addonLines({ ...t, addons: pend }, A) : ["[product]"]))
      + p("Please pay them within 10 days or explain in writing why not. If I don't hear back, I will file a complaint with the state attorney general.") + sign(name);
  }
  function agHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData, { today });
    return p(longDate(today)) + p(`To: Office of the Attorney General${t.state ? ` of ${esc(t.state)}` : ""}, Consumer Protection`)
      + p(`Re: Complaint about ${esc(t.dealer) || "[dealer]"}: car add-on refunds`)
      + p(`I bought ${esc(t.car) || "a vehicle"} from ${esc(t.dealer) || "[dealer]"}${t.boughtOn ? ` on ${longDate(t.boughtOn)}` : ""}${t.lender ? `, financed by ${esc(t.lender)}` : ""}.${t.endReason && t.endedOn ? ` On ${longDate(t.endedOn)} the loan or contract ended (${esc(ENDS[t.endReason].toLowerCase())}).` : ""}`)
      + ul(addonLines(t, A).length ? addonLines(t, A) : ["[product, price]"])
      + p(`${t.requestedOn ? `I asked for refunds on ${longDate(t.requestedOn)}. ` : ""}${A.refunded ? `I received ${money(A.refunded)}; about ${money(A.short)} is still owed.` : "I have not been refunded."} I ask your office to help me recover the refunds.`)
      + sign(name);
  }

  function deadlineEntries(caseData) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (A.waitUntil && A.pending.length) out.push({ id: "cad-refund", type: "deadline", kind: "car-addons", title: "Add-on refunds expected (your request)", due: A.waitUntil, rule: `${t.waitDays} days after the refund request`, steps: ["If not paid, send the follow-up and complain to the attorney general."], servedOn: t.requestedOn, method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, ENDS, AGREED, TAG, read, set, addAddon, updateAddon, removeAddon, attachDocs, estimate, analysis, warnings, cancelHtml, followupHtml, agHtml, deadlineEntries, money };
});
