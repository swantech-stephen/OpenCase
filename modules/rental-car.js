// Rental car company says I damaged the car (#922). Weeks after a return, a rental company bills for repairs, "loss of
// use" while the car sat in the shop, "diminished value" and fees. This keeps the rental, how it was returned, each
// charge (agreed or disputed), which coverage may apply (the company's damage waiver, the renter's own auto policy, a
// credit card's rental benefit), and the windows: a card's rental benefit claim (often 45 to 60 days from the
// incident; the benefit guide says) and a card charge dispute (60 days from the statement, 15 U.S.C. § 1666). Drafts a
// dispute that asks for the documents behind each charge and a notice to the card benefit administrator. Kept as:
//
//   caseData.rentalCar = { company, location, agreement, state, pickedUpOn, returnedOn, returnedHow, photosOut, photosIn,
//     waiver, ownPolicy, cardBenefit, billedOn, chargedOn, disputedOn, benefitClaimOn, notes,
//     charges: [{ id, kind, desc, amount (cents), agree }] }
//
// Pure logic with no DOM code, shared by the browser (window.RentalCar) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RentalCar = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const bool = v => v === true || v === "true";
  const id = () => Math.random().toString(36).slice(2, 10);

  const KINDS = {
    repair: { label: "Repair", ask: "the final repair invoice (not an estimate), dated photos of the damage, and the car's damage history before my rental" },
    lossofuse: { label: "Loss of use", ask: "the fleet utilization logs for that car class at that location for the days claimed, showing no other car was available to rent" },
    diminished: { label: "Diminished value", ask: "the appraisal or calculation behind the diminished value figure, and the car's later sale record if any" },
    admin: { label: "Administrative fee", ask: "what the administrative fee pays for and where the rental agreement allows it" },
    appraisal: { label: "Appraisal fee", ask: "the appraiser's report and invoice" },
    towing: { label: "Towing or storage", ask: "the towing and storage invoices" },
    other: { label: "Other", ask: "the documents supporting this charge" }
  };
  const RETURNS = { agent: "An employee checked the car with me", alone: "I left it in the lot with no one checking", afterhours: "After-hours drop box", "": "Not recorded" };
  const DATES = ["pickedUpOn", "returnedOn", "billedOn", "chargedOn", "disputedOn", "benefitClaimOn"];
  const TEXT = ["company", "location", "agreement", "notes"];
  const FLAGS = ["photosOut", "photosIn", "waiver", "ownPolicy", "cardBenefit"];

  function read(caseData) {
    const t = caseData && caseData.rentalCar && typeof caseData.rentalCar === "object" ? caseData.rentalCar : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), returnedHow: RETURNS[t.returnedHow] !== undefined ? str(t.returnedHow) : "",
      charges: (Array.isArray(t.charges) ? t.charges : []).filter(x => x && typeof x === "object" && KINDS[x.kind]).map(x => ({ id: str(x.id), kind: x.kind, desc: str(x.desc), amount: typeof x.amount === "number" ? Math.max(0, Math.round(x.amount)) : dollars(x.amount), agree: bool(x.agree) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    FLAGS.forEach(k => { out[k] = bool(t[k]); });
    return out;
  }
  const save = (caseData, t) => { caseData.rentalCar = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    if ("returnedHow" in f && RETURNS[str(f.returnedHow)] === undefined) return { error: `returnedHow is one of ${Object.keys(RETURNS).filter(Boolean).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    FLAGS.forEach(k => { if (k in f) t[k] = bool(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("returnedHow" in f) t.returnedHow = str(f.returnedHow);
    if (t.pickedUpOn && t.returnedOn && t.returnedOn < t.pickedUpOn) return { error: "The return date is before the pick-up date." };
    return { record: save(caseData, t) };
  }
  /** { kind: repair|lossofuse|diminished|admin|appraisal|towing|other, desc, amount (dollars), agree } */
  function addCharge(caseData, f = {}) {
    const kind = str(f.kind) || "other";
    if (!KINDS[kind]) return { error: `kind is one of ${Object.keys(KINDS).join(", ")}.` };
    const amount = typeof f.amount === "number" ? Math.round(f.amount * 100) : dollars(f.amount);
    if (!amount) return { error: "Give the amount charged." };
    const t = read(caseData), x = { id: id(), kind, desc: str(f.desc), amount, agree: bool(f.agree) };
    t.charges.push(x); save(caseData, t);
    return { charge: x };
  }
  function removeCharge(caseData, rid) {
    const t = read(caseData), n = t.charges.length;
    t.charges = t.charges.filter(x => x.id !== rid);
    if (t.charges.length === n) return { error: `No charge ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  function totals(caseData) {
    const t = read(caseData), billed = t.charges.reduce((s, x) => s + x.amount, 0), agreed = t.charges.filter(x => x.agree).reduce((s, x) => s + x.amount, 0);
    return { billed, agreed, disputed: billed - agreed };
  }
  function dates(caseData) {
    const t = read(caseData);
    return { cardDisputeBy: t.chargedOn ? addDays(t.chargedOn, 60) : "", benefitBy: t.cardBenefit && (t.returnedOn || t.billedOn) ? addDays(t.returnedOn || t.billedOn, 45) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = totals(caseData), d = dates(caseData), kinds = new Set(t.charges.filter(x => !x.agree).map(x => x.kind)), out = [];
    if (t.returnedHow === "alone" || t.returnedHow === "afterhours") out.push("No one checked the car with you at return. Ask them to show when and by whom the damage was found, and what happened to the car between your drop-off and that inspection.");
    if (t.returnedHow === "agent") out.push("An employee checked the car at return. If they signed off or gave a clean return receipt, that's strong evidence; keep it.");
    if (!t.photosOut && !t.photosIn) out.push("No photos noted. Check your phone for any pictures or videos at pick-up or return, and the rental app for its own check-in photos.");
    if (kinds.has("lossofuse")) out.push("Loss of use: ask for the fleet utilization logs. If other cars in that class sat unrented, the company didn't actually lose rentals. Some states limit or bar this charge.");
    if (kinds.has("diminished")) out.push("Diminished value is often not covered by card benefits or the company's own waiver terms, and some states bar it for rentals; ask how it was figured.");
    if (kinds.has("admin")) out.push("Some states cap administrative fees on rental damage claims; ask where the agreement allows it.");
    if (t.waiver) out.push("You bought the company's damage waiver. Read its exclusions; if none applies, the company generally can't bill you for damage it covers.");
    if (t.ownPolicy) out.push("Your own auto policy may cover a rental. Notify your insurer in writing and ask whether loss of use and fees are included.");
    if (d.benefitBy && !t.benefitClaimOn) out.push(`Card rental benefits usually need notice within about 45 to 60 days; check your guide. Aim for ${d.benefitBy}.`);
    if (d.cardDisputeBy && !t.disputedOn) out.push(`If they charged your card, you can dispute it with the card issuer within 60 days of the statement: about ${d.cardDisputeBy}.`);
    if (s.disputed) out.push(`Disputed: ${money(s.disputed)} of ${money(s.billed)}. Pay nothing you dispute until they send what you asked for.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  function disputeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData), disputed = t.charges.filter(x => !x.agree);
    return p(`To: ${esc(t.company) || "[rental company]"}${t.location ? `, ${esc(t.location)}` : ""}, Damage Recovery`)
      + p(`Re: Rental agreement ${esc(t.agreement) || "[number]"}${t.pickedUpOn ? `, ${longDate(t.pickedUpOn)}` : ""}${t.returnedOn ? ` to ${longDate(t.returnedOn)}` : ""}`)
      + p(`I dispute ${disputed.length ? `the following charges, totaling ${money(s.disputed)}` : "your damage claim"}:`)
      + (disputed.length ? `<ul>${disputed.map(x => `<li>${esc(KINDS[x.kind].label)}${x.desc ? ` (${esc(x.desc)})` : ""}: ${money(x.amount)}</li>`).join("")}</ul>` : "")
      + (t.returnedHow === "agent" ? p("An employee inspected the car with me at return.") : t.returnedHow ? p("No employee inspected the car with me at return.") : "")
      + p("Before I consider any payment, please send:")
      + `<ul><li>The rental agreement and any damage waiver terms I signed</li><li>The check-out and check-in inspection records and photos, with dates and times</li>${[...new Set((disputed.length ? disputed : t.charges).map(x => x.kind))].map(k => `<li>For the ${esc(KINDS[k].label.toLowerCase())} charge: ${esc(KINDS[k].ask)}</li>`).join("")}</ul>`
      + p("Please do not send this to collections or report it to a credit bureau while it is in dispute. Answer in writing.")
      + p(`${esc(name) || "[your name]"}`);
  }
  function benefitHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData);
    return p("To: [card benefit administrator]") + p("Re: Notice of claim under my card's auto rental collision damage benefit")
      + p(`I rented a car from ${esc(t.company) || "[company]"}${t.location ? ` in ${esc(t.location)}` : ""}${t.pickedUpOn ? ` on ${longDate(t.pickedUpOn)}` : ""}${t.returnedOn ? `, returned ${longDate(t.returnedOn)}` : ""}, and paid for the rental with my card. I ${t.waiver ? "bought" : "declined"} the rental company's damage waiver.`)
      + p(`The company now claims ${money(s.billed)} for damage${t.billedOn ? `, billed ${longDate(t.billedOn)}` : ""}. Please open a claim and tell me what documents you need. I am asking the company for its records and will forward them.`)
      + p(`${esc(name) || "[your name]"}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.rentalCar) return [];
    const t = read(caseData), d = dates(caseData), out = [], who = t.company ? `: ${t.company}` : "";
    const base = { kind: "rental-car", servedOn: "", method: "", count: 1, done: false };
    if (d.benefitBy && !t.benefitClaimOn && d.benefitBy >= today) out.push({ ...base, id: "rnt-benefit", type: "filing", title: `Notify the card's rental benefit${who}`, due: d.benefitBy, rule: "Card benefit guides usually ask for notice within 45 to 60 days", steps: ["Call or write the benefit administrator and open a claim."] });
    if (d.cardDisputeBy && !t.disputedOn && d.cardDisputeBy >= today) out.push({ ...base, id: "rnt-card", type: "filing", title: `Dispute the rental damage charge with the card issuer${who}`, due: d.cardDisputeBy, rule: "60 days from the statement (15 U.S.C. § 1666)", steps: ["Send the card issuer a written billing error notice."] });
    return out;
  }

  return { KINDS, RETURNS, read, set, addCharge, removeCharge, totals, dates, warnings, disputeHtml, benefitHtml, deadlineEntries, money };
});
