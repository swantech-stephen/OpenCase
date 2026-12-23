// Moving company claims (#900). A household goods mover lost or broke belongings, or won't deliver until paid more:
// the mover and its numbers, the bill of lading, the valuation, the estimate, each item with its value and damage,
// and the federal clock for interstate moves (49 C.F.R. part 1005; 49 U.S.C. §§ 14706, 14708): 9 months to file a
// written claim, 30 days for the mover to acknowledge it, 120 days to decide, arbitration for claims up to $10,000,
// and at least 2 years to sue after a written denial. Kept as:
//
//   caseData.movingClaim = { interstate, mover, usdot, mc, bolNumber, valuation: full|released, estimateKind:
//     binding|nonbinding|notToExceed, estimate (cents), demanded (cents), pickupOn, deliveredOn, claimFiledOn,
//     acknowledgedOn, decidedOn, decision: paid|offer|denied, offer (cents), notes,
//     items: [{ id, what, kind: lost|damaged, pounds, value (cents), repair (cents), note }] }
//
// Pure logic with no DOM code, shared by the browser (window.MovingClaim) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MovingClaim = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const x = new Date(ms(d)); const day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const VALUATION = { full: "Full value protection", released: "Released value (60 cents a pound)" };
  const ESTIMATE = { binding: "Binding", nonbinding: "Non-binding", notToExceed: "Binding not-to-exceed" };
  const DECISION = { paid: "Paid in full", offer: "Offered less", denied: "Denied" };
  const ARBITRATION_MAX = 1000000; // $10,000 in cents (49 U.S.C. § 14708)
  const TEXT = ["mover", "usdot", "mc", "bolNumber", "notes"];
  const DATES = ["pickupOn", "deliveredOn", "claimFiledOn", "acknowledgedOn", "decidedOn"];

  function read(caseData) {
    const t = caseData && caseData.movingClaim && typeof caseData.movingClaim === "object" ? caseData.movingClaim : {};
    const out = { interstate: t.interstate !== false, valuation: VALUATION[t.valuation] ? t.valuation : "", estimateKind: ESTIMATE[t.estimateKind] ? t.estimateKind : "",
      estimate: amount(t.estimate), demanded: amount(t.demanded), decision: DECISION[t.decision] ? t.decision : "", offer: amount(t.offer),
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && typeof x === "object").map(x => ({ id: str(x.id), what: str(x.what), kind: x.kind === "lost" ? "lost" : "damaged",
        pounds: Number(x.pounds) > 0 ? Math.min(10000, Number(x.pounds)) : 0, value: amount(x.value), repair: amount(x.repair), note: str(x.note) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.movingClaim = t; return t; };

  /** Money fields are in dollars. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("valuation" in f && str(f.valuation) && !VALUATION[f.valuation]) return { error: `valuation is one of: ${Object.keys(VALUATION).join(", ")}.` };
    if ("estimateKind" in f && str(f.estimateKind) && !ESTIMATE[f.estimateKind]) return { error: `estimateKind is one of: ${Object.keys(ESTIMATE).join(", ")}.` };
    if ("decision" in f && str(f.decision) && !DECISION[f.decision]) return { error: `decision is one of: ${Object.keys(DECISION).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 2000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["valuation", "estimateKind", "decision"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["estimate", "demanded", "offer"].forEach(k => { if (k in f) t[k] = dollars(f[k]); });
    if ("interstate" in f) t.interstate = !(f.interstate === false || f.interstate === "false" || f.interstate === "off");
    return { record: save(caseData, t) };
  }

  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the item is." };
    if (!dollars(f.value) && !dollars(f.repair)) return { error: "Give the item's value or the repair cost in dollars." };
    const t = read(caseData), x = { id: id(), what: str(f.what).slice(0, 300), kind: f.kind === "lost" ? "lost" : "damaged", pounds: Number(f.pounds) > 0 ? Math.min(10000, Number(f.pounds)) : 0,
      value: dollars(f.value), repair: dollars(f.repair), note: str(f.note).slice(0, 500) };
    t.items.push(x); save(caseData, t);
    return { item: x };
  }
  function removeItem(caseData, rid) {
    const t = read(caseData), n = t.items.length;
    t.items = t.items.filter(x => x.id !== rid);
    if (t.items.length === n) return { error: `No item ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** What each item is worth to the claim: a lost item its value; a damaged one the repair cost, capped at its value.
   * Released value pays 60 cents a pound per item. */
  function totals(caseData) {
    const t = read(caseData);
    const rows = t.items.map(x => {
      const full = x.kind === "lost" ? x.value : x.repair && x.value ? Math.min(x.repair, x.value) : x.repair || x.value;
      const released = x.pounds ? Math.min(full, Math.round(x.pounds * 60)) : 0;
      return { ...x, full, released };
    });
    const full = rows.reduce((n, r) => n + r.full, 0), released = rows.reduce((n, r) => n + r.released, 0);
    return { rows, full, released, claim: t.valuation === "released" ? released : full, missingWeights: t.valuation === "released" && rows.some(r => !r.pounds) };
  }

  function dates(caseData) {
    const t = read(caseData), out = { claimBy: "", ackBy: "", decideBy: "", suitBy: "", maxAtDelivery: 0, overcharge: 0 };
    if (!t.interstate) return out;
    if (t.deliveredOn) out.claimBy = addMonths(t.deliveredOn, 9);
    if (t.claimFiledOn) { out.ackBy = addDays(t.claimFiledOn, 30); out.decideBy = addDays(t.claimFiledOn, 120); }
    if (t.decidedOn && (t.decision === "denied" || t.decision === "offer")) out.suitBy = addMonths(t.decidedOn, 24);
    if (t.estimate && t.estimateKind) {
      out.maxAtDelivery = t.estimateKind === "nonbinding" ? Math.round(t.estimate * 1.1) : t.estimate;
      if (t.demanded > out.maxAtDelivery) out.overcharge = t.demanded - out.maxAtDelivery;
    }
    return out;
  }

  function stage(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData);
    if (t.decision === "paid") return { stage: "paid", text: "Paid." };
    if (!t.claimFiledOn) return { stage: "file", text: d.claimBy ? `File the written claim with the mover by ${d.claimBy} (9 months after delivery).` : "File a written claim with the mover; record the delivery date to see the deadline." };
    if (t.decision) return { stage: "decided", text: d.suitBy ? `${DECISION[t.decision]} on ${t.decidedOn}. You have at least until ${d.suitBy} to sue (check the bill of lading; it can't be shorter than 2 years from the denial).` : `${DECISION[t.decision]}.` };
    if (!t.acknowledgedOn && d.ackBy && d.ackBy < today) return { stage: "no-ack", text: `The mover had to acknowledge the claim by ${d.ackBy}. Send a follow-up and file a complaint with FMCSA.` };
    if (d.decideBy && d.decideBy < today) return { stage: "late", text: `The mover had to pay, decline or make a firm offer by ${d.decideBy} (or tell you in writing why not, every 60 days). Send a follow-up and consider arbitration.` };
    return { stage: "waiting", text: d.decideBy ? `Claim filed. The mover must acknowledge it by ${d.ackBy} and decide by ${d.decideBy}.` : "Claim filed." };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), tot = totals(caseData), out = [];
    if (!t.interstate) out.push("For a move within one state, the state's rules apply instead of the federal ones: check your state's moving rules (often the public utility or transportation commission) and its time limits.");
    if (d.claimBy && !t.claimFiledOn) { const left = daysBetween(today, d.claimBy); out.push(left < 0 ? `The 9-month window to file a written claim ended ${d.claimBy}. Check the bill of lading; a late claim is usually lost.` : `${left} days left to file the written claim (by ${d.claimBy}). It must be in writing, name the shipment, and ask for a specific amount.`); }
    if (t.valuation === "released") out.push(`With released value, the mover owes only 60 cents a pound per item: ${money(tot.released)} here, against ${money(tot.full)} at full value.${tot.missingWeights ? " Add each item's weight to see it." : ""} If you never signed a choice of valuation, say so in the claim.`);
    if (!t.valuation) out.push("Find the valuation you chose on the bill of lading: full value protection, or released value at 60 cents a pound.");
    if (d.overcharge) out.push(`On a ${ESTIMATE[t.estimateKind].toLowerCase()} estimate the mover can demand at most ${money(d.maxAtDelivery)} at delivery to release your goods; it asked ${money(t.demanded)}, ${money(d.overcharge)} more. Any balance above that is due 30 days later (49 C.F.R. § 375.407). Report holding goods hostage to FMCSA.`);
    if (t.interstate && tot.claim && tot.claim <= ARBITRATION_MAX && (t.decision === "denied" || t.decision === "offer" || stage(caseData, { today }).stage === "late")) out.push("The mover must offer arbitration for claims up to $10,000, and it's binding on the mover if you ask for it (49 U.S.C. § 14708).");
    if (t.decision === "offer" && t.offer && tot.claim > t.offer) out.push(`The offer (${money(t.offer)}) is ${money(tot.claim - t.offer)} less than the claim. Cashing a check marked "payment in full" can end the claim; ask first.`);
    out.push("Keep damaged items and packing until the mover inspects them, and photograph everything. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone and email]`);
  const ship = t => `my household goods shipment${t.bolNumber ? ` (bill of lading No. ${esc(t.bolNumber)})` : ""}${t.pickupOn ? `, picked up ${esc(longDate(t.pickupOn))}` : ""}${t.deliveredOn ? ` and delivered ${esc(longDate(t.deliveredOn))}` : ""}`;
  const moverBlock = t => p(`${esc(t.mover || "[Moving company]")}<br>Claims Department${t.usdot ? `<br>USDOT No. ${esc(t.usdot)}` : ""}${t.mc ? `, MC No. ${esc(t.mc)}` : ""}`);
  function itemsTable(caseData) {
    const tot = totals(caseData), t = read(caseData), td = (s, r) => `<td style="padding: 2pt 8pt; border-bottom: 1px solid #999;${r ? " text-align: right;" : ""}">${s}</td>`;
    return `<table style="border-collapse: collapse; margin: 0 0 12pt 0; font-size: 11pt;"><tr>${["Item", "Lost or damaged", "Weight", "Amount"].map(h => `<th style="text-align: left; padding: 2pt 8pt; border-bottom: 1px solid #000;">${h}</th>`).join("")}</tr>` +
      tot.rows.map(r => `<tr>${td(esc(r.what) + (r.note ? `<br><small>${esc(r.note)}</small>` : ""))}${td(r.kind === "lost" ? "Lost" : "Damaged")}${td(r.pounds ? `${r.pounds} lb` : "")}${td(money(t.valuation === "released" ? r.released : r.full), 1)}</tr>`).join("") +
      `<tr>${td("<strong>Total</strong>")}${td("")}${td("")}${td(`<strong>${money(tot.claim)}</strong>`, 1)}</tr></table>`;
  }
  function claimHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData);
    return p(esc(longDate(today))) + moverBlock(t) + p("<strong>Re: Written claim for loss and damage</strong>") +
      p(`I am filing this claim for loss and damage to ${ship(t)}${t.valuation ? `, shipped under ${esc(VALUATION[t.valuation].toLowerCase())}` : ""}.`) +
      p("These items were lost or damaged:") + (tot.rows.length ? itemsTable(caseData) : p("[Each item, what happened to it, and its value or repair cost]")) +
      p(`I claim ${tot.claim ? money(tot.claim) : "$[amount]"}. Photos, receipts and repair estimates are enclosed. ${t.interstate ? "Please acknowledge this claim in writing within 30 days and pay, decline or make a firm offer within 120 days, as 49 C.F.R. part 1005 requires." : "Please acknowledge this claim in writing and tell me when you will decide it."} The damaged items and packing are available for inspection.`) + sign(name);
  }
  function followupHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData);
    return p(esc(longDate(today))) + moverBlock(t) + p("<strong>Re: Follow-up on my claim</strong>") +
      p(`On ${esc(longDate(t.claimFiledOn) || "[date]")} I filed a written claim for loss and damage to ${ship(t)}.${d.ackBy && !t.acknowledgedOn ? ` You were required to acknowledge it by ${esc(longDate(d.ackBy))} and have not.` : ""}${d.decideBy && d.decideBy < today ? ` You were required to pay, decline or make a firm offer by ${esc(longDate(d.decideBy))}.` : ""}`) +
      p(`Please answer within 10 days. If you don't, I plan to file a complaint with the Federal Motor Carrier Safety Administration${totals(caseData).claim <= ARBITRATION_MAX ? " and ask for arbitration under 49 U.S.C. § 14708" : ""}.`) + sign(name);
  }
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), d = dates(caseData), s = stage(caseData);
    return p("<strong>Summary for an FMCSA household goods complaint</strong> (file it online at the National Consumer Complaint Database; paste this in)") +
      p(`Mover: ${esc(t.mover || "[name]")}${t.usdot ? `, USDOT ${esc(t.usdot)}` : ""}${t.mc ? `, MC ${esc(t.mc)}` : ""}. Bill of lading: ${esc(t.bolNumber || "[number]")}. Pickup ${esc(t.pickupOn || "[date]")}, delivery ${esc(t.deliveredOn || "[date]")}.`) +
      (d.overcharge ? p(`The mover demanded ${money(t.demanded)} at delivery on a ${esc(ESTIMATE[t.estimateKind].toLowerCase())} estimate of ${money(t.estimate)}, more than the ${money(d.maxAtDelivery)} allowed, before releasing my goods.`) : "") +
      p(`Claim filed ${esc(t.claimFiledOn || "[date]")} for ${money(totals(caseData).claim)}. ${esc(s.text)}`) + p(`Filed by ${esc(name || "[Your name]")}.`);
  }
  function arbitrationHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData);
    return p(esc(longDate(today))) + moverBlock(t) + p("<strong>Re: Request for arbitration of my claim</strong>") +
      p(`I filed a claim on ${esc(longDate(t.claimFiledOn) || "[date]")} for ${money(tot.claim)} for loss and damage to ${ship(t)}. ${t.decision === "denied" ? "You denied it." : t.decision === "offer" ? `You offered ${money(t.offer)}.` : "You have not resolved it."}`) +
      p("Under 49 U.S.C. § 14708 and your dispute settlement program, I request arbitration of this claim. Please send me the program's forms and the name of the arbitration provider.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "moving-claim", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    if (t.decision === "paid") return out;
    if (!t.claimFiledOn) push("mvc-claim", "Last day to file the moving claim", d.claimBy, "9 months after delivery (49 U.S.C. § 14706(e))", ["Send the written claim with the item list, photos and receipts."]);
    if (t.claimFiledOn && !t.acknowledgedOn) push("mvc-ack", "Mover must acknowledge the claim", d.ackBy, "30 days (49 C.F.R. § 1005.3)", ["If not, send the follow-up."]);
    if (t.claimFiledOn && !t.decision) push("mvc-decide", "Mover must decide the claim", d.decideBy, "120 days (49 C.F.R. § 1005.5)", ["If not, send the follow-up and consider arbitration."]);
    push("mvc-suit", "Last day to sue the mover", d.suitBy, "At least 2 years from the written denial (49 U.S.C. § 14706(e))", ["Check the bill of lading for the exact period."]);
    return out;
  }

  return { VALUATION, ESTIMATE, DECISION, read, set, addItem, removeItem, totals, dates, stage, warnings, claimHtml, followupHtml, complaintHtml, arbitrationHtml, deadlineEntries, money };
});
