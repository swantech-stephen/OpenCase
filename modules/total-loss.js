// Car total-loss offer (#960). When an insurer totals a car, its offer comes from a valuation report. Errors in trim,
// options, mileage or condition, and comparable cars that don't match, are common; many policies have an appraisal
// clause, and many states set rules for total-loss payments (including sales tax and title fees). This keeps the
// claim and the car, the person's own comparable listings with the median against the offer, each error in the
// report with proof (exhibits), and drafts a counteroffer, an appraisal demand and an insurance department complaint.
//
//   caseData.totalLoss = { insurer, claimNo, policyNo, state, lossOn, offerOn, offer (cents), deductible (cents),
//     taxRate (percent), fees (cents), taxIncluded, feesIncluded, loanPayoff (cents), year, make, model, trim,
//     mileage, condition, options, respondBy, counterSentOn, appraisalDemandedOn, settledOn, settledAmount (cents),
//     comps: [{ id, desc, price (cents), mileage, distance, source, listedOn, url }],
//     errors: [{ id, what, theirs, actual, docs: [uid] }], notes }
//
// Pure logic with no DOM code, shared by the browser (window.TotalLoss) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TotalLoss = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const stored = v => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
  const count = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const uids = v => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
  const median = list => { const s = [...list].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)) : 0; };

  const DATES = ["lossOn", "offerOn", "respondBy", "counterSentOn", "appraisalDemandedOn", "settledOn"];
  const TEXT = ["insurer", "claimNo", "policyNo", "year", "make", "model", "trim", "condition", "options", "notes"];
  const MONEY = ["offer", "deductible", "fees", "loanPayoff", "settledAmount"];
  const FOLLOW_UP_DAYS = 30;

  const readComp = x => ({ id: str(x.id), desc: str(x.desc), price: stored(x.price), mileage: count(x.mileage), distance: count(x.distance), source: str(x.source), listedOn: date(x.listedOn), url: str(x.url) });
  const readError = x => ({ id: str(x.id), what: str(x.what), theirs: str(x.theirs), actual: str(x.actual), docs: uids(x.docs) });
  function read(caseData) {
    const t = caseData && caseData.totalLoss && typeof caseData.totalLoss === "object" ? caseData.totalLoss : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), mileage: count(t.mileage), taxRate: Number.isFinite(Number(t.taxRate)) && Number(t.taxRate) >= 0 ? Number(t.taxRate) : 0, taxIncluded: !!t.taxIncluded, feesIncluded: !!t.feesIncluded };
    TEXT.forEach(k => { out[k] = str(t[k]); }); DATES.forEach(k => { out[k] = date(t[k]); }); MONEY.forEach(k => { out[k] = stored(t[k]); });
    out.comps = (Array.isArray(t.comps) ? t.comps : []).filter(x => x && str(x.id) && stored(x.price)).map(readComp);
    out.errors = (Array.isArray(t.errors) ? t.errors : []).filter(x => x && str(x.id) && str(x.what)).map(readError);
    return out;
  }
  const save = (caseData, t) => { caseData.totalLoss = t; return t; };
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(x.id.slice(1)) || 0), 0) + 1}`;

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f) { const s = str(f.state).toUpperCase(); if (s && !/^[A-Z]{2}$/.test(s)) return { error: "state is a two-letter code." }; t.state = s; }
    if ("taxRate" in f) { const n = Number(str(f.taxRate).replace("%", "")); if (str(f.taxRate) && (!Number.isFinite(n) || n < 0 || n > 20)) return { error: "taxRate is a percent, like 6.5." }; t.taxRate = str(f.taxRate) ? n : 0; }
    for (const k of [...TEXT, ...DATES]) if (k in f) t[k] = str(f[k]);
    for (const k of MONEY) if (k in f) t[k] = dollars(f[k]);
    if ("mileage" in f) t.mileage = count(f.mileage);
    for (const k of ["taxIncluded", "feesIncluded"]) if (k in f) t[k] = f[k] === true || f[k] === "true";
    return { record: save(caseData, t) };
  }
  function addComp(caseData, f = {}) {
    if (!dollars(f.price)) return { error: "Add the asking price of the comparable car." };
    if ("listedOn" in f && str(f.listedOn) && !ISO.test(str(f.listedOn))) return { error: "listedOn should be YYYY-MM-DD." };
    const t = read(caseData), x = readComp({ ...f, id: nextId(t.comps, "C"), price: dollars(f.price) });
    t.comps.push(x); save(caseData, t); return { comp: x };
  }
  function updateComp(caseData, id, f = {}) {
    const t = read(caseData), i = t.comps.findIndex(x => x.id === id);
    if (i < 0) return { error: `No comparable ${id}.` };
    if ("price" in f && !dollars(f.price)) return { error: "A comparable needs a price." };
    if ("listedOn" in f && str(f.listedOn) && !ISO.test(str(f.listedOn))) return { error: "listedOn should be YYYY-MM-DD." };
    const x = { ...t.comps[i], ...f }; if ("price" in f) x.price = dollars(f.price);
    t.comps[i] = readComp(x); save(caseData, t); return { comp: t.comps[i] };
  }
  function removeComp(caseData, id) {
    const t = read(caseData), n = t.comps.length; t.comps = t.comps.filter(x => x.id !== id);
    if (t.comps.length === n) return { error: `No comparable ${id}.` }; save(caseData, t); return { removed: id };
  }
  function addError(caseData, f = {}) {
    if (!str(f.what)) return { error: "What is wrong in the valuation report?" };
    const t = read(caseData), x = readError({ ...f, id: nextId(t.errors, "E"), docs: [] });
    t.errors.push(x); save(caseData, t); return { error_item: x };
  }
  function updateError(caseData, id, f = {}) {
    const t = read(caseData), i = t.errors.findIndex(x => x.id === id);
    if (i < 0) return { error: `No report error ${id}.` };
    if ("what" in f && !str(f.what)) return { error: "Say what is wrong." };
    t.errors[i] = readError({ ...t.errors[i], ...f, docs: t.errors[i].docs }); save(caseData, t); return { error_item: t.errors[i] };
  }
  function removeError(caseData, id) {
    const t = read(caseData), n = t.errors.length; t.errors = t.errors.filter(x => x.id !== id);
    if (t.errors.length === n) return { error: `No report error ${id}.` }; save(caseData, t); return { removed: id };
  }
  function attachDocs(caseData, id, list = []) {
    const t = read(caseData), x = t.errors.find(e => e.id === id);
    if (!x) return { error: `No report error ${id}.` };
    x.docs = uids([...x.docs, ...list]); save(caseData, t); return { error_item: x };
  }
  const tagOf = x => `total-loss-${x.id}`;

  /** The comparables' median price against the offer, and what a payment would come to with tax and fees, less the deductible */
  function analysis(caseData) {
    const t = read(caseData), m = median(t.comps.map(c => c.price));
    const value = m || t.offer;
    const tax = t.taxIncluded ? 0 : Math.round(value * t.taxRate / 100), fees = t.feesIncluded ? 0 : t.fees;
    const ask = value + tax + fees - t.deductible;
    return { comps: t.comps.length, median: m, offer: t.offer, gap: m && t.offer ? m - t.offer : 0, gapPct: m && t.offer ? Math.round((m - t.offer) / t.offer * 1000) / 10 : 0,
      tax, fees, deductible: t.deductible, ask: Math.max(0, ask), underwater: t.loanPayoff && t.offer ? Math.max(0, t.loanPayoff - (t.offer - t.deductible)) : 0 };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), A = analysis(caseData), out = [];
    if (!t.offer) out.push("Add the offer and ask the insurer for the full valuation report, with its comparables and every adjustment.");
    if (t.comps.length < 3) out.push(`Add at least 3 comparable cars for sale near you (same year, make, model, trim, close in miles); ${t.comps.length} so far.`);
    if (A.median && A.gap > 0) out.push(`Your comparables' median is ${money(A.median)}, ${money(A.gap)} (${A.gapPct}%) above the offer.`);
    if (A.median && A.gap <= 0) out.push("Your comparables' median isn't above the offer. Look for errors in trim, options or condition instead, or check the comparables are a fair match.");
    if (t.mileage) t.comps.filter(c => c.mileage && Math.abs(c.mileage - t.mileage) / t.mileage > 0.25).forEach(c => out.push(`${c.id} (${c.desc || "comparable"}): ${c.mileage.toLocaleString("en-US")} miles is more than 25% off your ${t.mileage.toLocaleString("en-US")}; the insurer may discount it.`));
    t.comps.filter(c => c.listedOn && daysBetween(c.listedOn, t.lossOn || today) > 90).forEach(c => out.push(`${c.id}: listed more than 90 days before the loss; a closer date is stronger.`));
    t.errors.filter(e => !e.docs.length).forEach(e => out.push(`${e.what}: add proof (window sticker, build sheet, receipts, photos).`));
    if (!t.taxIncluded && !t.taxRate) out.push("Ask whether the offer includes sales tax and title and registration fees. Many states require them in a total-loss payment.");
    if (t.respondBy && !t.settledOn && today <= t.respondBy) out.push(`The insurer asked for an answer by ${t.respondBy} (${daysBetween(today, t.respondBy)} days left).`);
    if (t.counterSentOn && !t.settledOn && daysBetween(t.counterSentOn, today) >= FOLLOW_UP_DAYS) out.push(`No settlement ${daysBetween(t.counterSentOn, today)} days after your counteroffer. If the policy has an appraisal clause, you can demand appraisal; you can also complain to your state insurance department.`);
    if (A.underwater) out.push(`You owe ${money(A.underwater)} more on the loan than the offer pays after the deductible. Check for gap insurance through the lender or dealer.`);
    out.push("Don't sign the title or a release until you agree on the amount; ask that any undisputed amount be paid now.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const car = t => esc([t.year, t.make, t.model, t.trim].filter(Boolean).join(" ")) || "[year make model trim]";
  const head = (t, today, re, to) => p(longDate(today)) + p(`To: ${to || esc(t.insurer) || "[insurance company]"}`)
    + p(`Re: ${re}${t.claimNo ? `, claim ${esc(t.claimNo)}` : ""}${t.lossOn ? `, loss of ${longDate(t.lossOn)}` : ""}<br>Vehicle: ${car(t)}${t.mileage ? `, ${t.mileage.toLocaleString("en-US")} miles` : ""}`);
  const sign = name => p(`${esc(name) || "[your name]"}<br>[address, phone, email]`);
  const compTable = (t, label) => t.comps.length ? `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr><th>Comparable</th><th>Price</th><th>Miles</th><th>Distance</th><th>Source</th></tr>${t.comps.map(c => `<tr><td>${esc(c.desc) || c.id}</td><td>${money(c.price)}</td><td>${c.mileage ? c.mileage.toLocaleString("en-US") : ""}</td><td>${c.distance ? `${c.distance} mi` : ""}</td><td>${esc(c.source)}${c.listedOn ? `, ${c.listedOn}` : ""}</td></tr>`).join("")}</table>` : p("[comparable cars]");
  const errorList = (t, label) => t.errors.length ? `<ul>${t.errors.map(e => `<li>${esc(e.what)}${e.theirs ? `: report says ${esc(e.theirs)}` : ""}${e.actual ? `; actually ${esc(e.actual)}` : ""}${e.docs.length ? ` (see ${e.docs.map(u => esc(label(u))).join(", ")})` : ""}</li>`).join("")}</ul>` : "";

  function counterHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return head(t, today, "Total-loss valuation: counteroffer")
      + p(`I do not accept the offer of ${t.offer ? money(t.offer) : "[offer]"}${t.offerOn ? ` dated ${longDate(t.offerOn)}` : ""}. It does not reflect the actual cash value of my vehicle.`)
      + (t.errors.length ? p("The valuation report has these errors:") + errorList(t, label) : "")
      + p(`Comparable vehicles for sale near me${A.median ? ` have a median asking price of ${money(A.median)}` : ""}:`) + compTable(t, label)
      + p(`I ask for ${money(A.median || t.offer)} for the vehicle${A.tax ? `, plus sales tax of ${money(A.tax)} (${t.taxRate}%)` : ""}${A.fees ? `, plus title and registration fees of ${money(A.fees)}` : ""}${t.deductible ? `, less my deductible of ${money(t.deductible)}` : ""}: <strong>${money(A.ask)}</strong>.`)
      + p("Please send the complete valuation report, including each comparable and each adjustment, and pay any undisputed amount now.") + sign(name);
  }
  function appraisalHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    return head(t, today, "Written demand for appraisal")
      + p(`We disagree on the amount of loss. Under the appraisal provision of my policy${t.policyNo ? ` (${esc(t.policyNo)})` : ""}, I demand appraisal.`)
      + p("My appraiser is [name, contact]. Please name your appraiser within the time the policy gives. Each side pays its own appraiser and shares the umpire's cost, as the policy says.")
      + p("Please confirm in writing and pay any undisputed amount now.") + sign(name);
  }
  function complaintHtml(caseData, { name = "", today = todayIso(), label = u => u } = {}) {
    const t = read(caseData), A = analysis(caseData);
    return head(t, today, "Consumer complaint: total-loss settlement", `${esc(t.state) || "[state]"} Department of Insurance, consumer services`)
      + p(`Company: ${esc(t.insurer) || "[insurer]"}. Offer: ${t.offer ? money(t.offer) : "[offer]"}${t.offerOn ? ` (${longDate(t.offerOn)})` : ""}.${A.median ? ` My comparables' median: ${money(A.median)}.` : ""}`)
      + (t.errors.length ? p("Errors in the valuation:") + errorList(t, label) : "")
      + p(`${t.counterSentOn ? `I sent a counteroffer with comparables on ${longDate(t.counterSentOn)}. ` : ""}${t.appraisalDemandedOn ? `I demanded appraisal on ${longDate(t.appraisalDemandedOn)}. ` : ""}${!t.taxIncluded ? "The offer does not include sales tax and fees. " : ""}I ask the department to review how the claim was valued and handled.`)
      + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (t.settledOn) return out;
    if (t.respondBy) out.push({ id: "tlv-respond", type: "deadline", kind: "total-loss", title: `Answer the total-loss offer${t.claimNo ? ` (${t.claimNo})` : ""}`, due: t.respondBy, rule: "Date the insurer gave", steps: ["Send the counteroffer from Total-loss offer, or ask for more time in writing."], servedOn: t.offerOn, method: "", count: 1, done: false });
    if (t.counterSentOn) out.push({ id: "tlv-follow", type: "deadline", kind: "total-loss", title: "Follow up on the total-loss counteroffer", due: addDays(t.counterSentOn, FOLLOW_UP_DAYS), rule: `${FOLLOW_UP_DAYS} days after the counteroffer`, steps: ["If there's no fair answer, demand appraisal or complain to the state insurance department."], servedOn: t.counterSentOn, method: "", count: 1, done: false });
    return out;
  }

  return { read, set, addComp, updateComp, removeComp, addError, updateError, removeError, attachDocs, tagOf, analysis, warnings, counterHtml, appraisalHtml, complaintHtml, deadlineEntries, money };
});
