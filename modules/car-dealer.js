// Car dealer problems (#909). A dealer sold a car and then: no title, a "yo-yo" call saying the financing fell
// through, hidden damage (salvage, flood, frame), a rolled-back odometer, add-ons nobody agreed to, or a deposit not
// returned. Records the car, the deal, the problems and the contacts, and the rules that often apply: the FTC Used Car
// Rule's Buyers Guide (16 C.F.R. part 455), the federal Odometer Act (49 U.S.C. §§ 32703, 32710: three times the
// damages or $10,000, whichever is more, within 2 years of discovering it), and the FTC Holder Rule (16 C.F.R. § 433.2)
// that lets a buyer raise claims against the dealer with the lender that holds the loan. Kept as:
//
//   caseData.carDealer = { dealer, address, state, vin, car, boughtOn, price (cents), financed, lender, buyersGuide: asis|warranty|none,
//     odometerStated, odometerActual, discoveredOn, titleReceivedOn, demandSentOn, demandDays, problems: [keys], notes,
//     events: [{ id, date, kind: call|visit|letter|email|other, who, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.CarDealer) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CarDealer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, dd] = d.split("-").map(Number); const x = new Date(Date.UTC(y + n, m - 1, dd)); if (x.getUTCMonth() !== m - 1) x.setUTCDate(0); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const miles = v => { const n = Number(String(v == null ? "" : v).replace(/[,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
  const id = () => Math.random().toString(36).slice(2, 10);

  const PROBLEMS = {
    title: "No title or registration yet",
    yoyo: "Dealer says the financing fell through and wants the car back or a new contract",
    damage: "Damage or history not disclosed (salvage, flood, frame, prior wreck)",
    odometer: "Odometer rolled back or mileage wrong",
    addons: "Add-ons or fees I didn't agree to (warranty, GAP, etc.)",
    deposit: "Deposit or down payment not returned",
    other: "Something else"
  };
  const GUIDE = { asis: "\"As is\" - no dealer warranty", warranty: "Dealer warranty", none: "No Buyers Guide on the window" };
  const EVENT = { call: "Call", visit: "Visit", letter: "Letter", email: "Email or text", other: "Other" };
  const TITLE_FOLLOWUP_DAYS = 30;
  const DATES = ["boughtOn", "discoveredOn", "titleReceivedOn", "demandSentOn"];
  const TEXT = ["dealer", "address", "vin", "car", "lender", "notes"];

  function read(caseData) {
    const t = caseData && caseData.carDealer && typeof caseData.carDealer === "object" ? caseData.carDealer : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), price: amount(t.price), financed: t.financed === true, buyersGuide: GUIDE[t.buyersGuide] ? t.buyersGuide : "",
      odometerStated: miles(t.odometerStated), odometerActual: miles(t.odometerActual), demandDays: Number(t.demandDays) > 0 ? Math.min(90, Math.round(Number(t.demandDays))) : 14,
      problems: (Array.isArray(t.problems) ? t.problems : []).filter(k => PROBLEMS[k]),
      events: (Array.isArray(t.events) ? t.events : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), kind: EVENT[x.kind] ? x.kind : "other", who: str(x.who), said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    out.vin = out.vin.toUpperCase();
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.carDealer = t; return t; };

  /** Money in dollars; problems is a list of keys. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("buyersGuide" in f && str(f.buyersGuide) && !GUIDE[f.buyersGuide]) return { error: `buyersGuide is one of: ${Object.keys(GUIDE).join(", ")}.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    if ("vin" in f && str(f.vin) && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(str(f.vin))) return { error: "A VIN is 17 letters and numbers (no I, O or Q)." };
    if ("problems" in f) { const bad = (Array.isArray(f.problems) ? f.problems : []).find(k => !PROBLEMS[k]); if (bad) return { error: `problems are: ${Object.keys(PROBLEMS).join(", ")}.` }; t.problems = [...new Set(f.problems)]; }
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("vin" in f) t.vin = str(f.vin).toUpperCase();
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("price" in f) t.price = dollars(f.price);
    if ("financed" in f) t.financed = f.financed === true || f.financed === "true";
    if ("buyersGuide" in f) t.buyersGuide = str(f.buyersGuide);
    ["odometerStated", "odometerActual"].forEach(k => { if (k in f) t[k] = miles(f[k]); });
    if ("demandDays" in f) t.demandDays = Number(f.demandDays) > 0 ? Math.min(90, Math.round(Number(f.demandDays))) : 14;
    return { record: save(caseData, t) };
  }
  function toggleProblem(caseData, key, on) {
    if (!PROBLEMS[key]) return { error: `No problem ${key}.` };
    const t = read(caseData), has = t.problems.includes(key);
    return set(caseData, { problems: on === undefined ? (has ? t.problems.filter(k => k !== key) : [...t.problems, key]) : on ? [...t.problems, key] : t.problems.filter(k => k !== key) });
  }
  function addEvent(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (str(f.kind) && !EVENT[f.kind]) return { error: `kind is one of: ${Object.keys(EVENT).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), kind: str(f.kind) || "call", who: str(f.who), said: str(f.said) };
    t.events.push(x); save(caseData, t);
    return { event: x };
  }
  function removeEvent(caseData, rid) {
    const t = read(caseData), n = t.events.length;
    t.events = t.events.filter(x => x.id !== rid);
    if (t.events.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  function dates(caseData) {
    const t = read(caseData), has = k => t.problems.includes(k);
    return {
      titleFollowUp: has("title") && t.boughtOn && !t.titleReceivedOn ? addDays(t.boughtOn, TITLE_FOLLOWUP_DAYS) : "",
      odometerBy: has("odometer") && (t.discoveredOn || t.boughtOn) ? addYears(t.discoveredOn || t.boughtOn, 2) : "",
      demandAnswerBy: t.demandSentOn ? addDays(t.demandSentOn, t.demandDays) : "",
      milesOff: t.odometerStated && t.odometerActual && t.odometerActual > t.odometerStated ? t.odometerActual - t.odometerStated : 0
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), has = k => t.problems.includes(k), out = [];
    if (!t.problems.length) out.push("Tick what went wrong with the deal.");
    if (has("yoyo")) out.push("If the dealer says the financing fell through: don't sign a new contract under pressure. If you return the car, ask in writing for your down payment and trade-in back first, and ask the lender for its written reason (an adverse action notice).");
    if (has("title")) out.push(`Most states give a dealer a set time to deliver the title or registration; check your state's DMV rules. ${d.titleFollowUp ? `Follow up in writing by ${d.titleFollowUp}.` : ""}`.trim());
    if (has("odometer")) out.push(`The federal Odometer Act (49 U.S.C. § 32710) allows three times the actual damages or $10,000, whichever is more, plus fees, if the seller intended to defraud. Sue within 2 years of discovering it${d.odometerBy ? ` (about ${d.odometerBy})` : ""}. Get a vehicle history report and the old title showing the mileage.`);
    if (has("damage")) out.push("Get a vehicle history report and an independent inspection in writing. \"As is\" doesn't excuse lying about the car's history.");
    if (t.buyersGuide === "none") out.push("Used car dealers must post a Buyers Guide on the window (16 C.F.R. part 455). Note that it was missing.");
    if (t.buyersGuide === "asis" && !has("damage") && !has("odometer")) out.push("An \"as is\" sale usually means no dealer warranty, but some states limit \"as is\" sales and the manufacturer's warranty may still apply.");
    if (t.financed) out.push(`Financed through ${t.lender || "a lender"}: the FTC Holder Rule (16 C.F.R. § 433.2) lets you raise claims against the dealer with the lender, up to what you paid. Send the lender a copy of your complaint.`);
    if (has("addons")) out.push("Compare the signed contract with what you were told. Ask for a refund of add-ons you didn't agree to; many can be cancelled for a prorated refund.");
    out.push("Read the contract for an arbitration clause; it can decide where the claim is heard.");
    if (d.demandAnswerBy && d.demandAnswerBy < today) out.push(`The dealer's ${t.demandDays} days to answer the demand ended ${d.demandAnswerBy}. Consider a complaint to the state attorney general or the dealer licensing board, and small claims.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Email or phone]`);
  const carLine = t => `${esc(t.car) || "[year, make and model]"}${t.vin ? `, VIN ${esc(t.vin)}` : ""}${t.boughtOn ? `, bought ${longDate(t.boughtOn)}` : ""}${t.price ? ` for ${money(t.price)}` : ""}`;
  const problemList = t => `<ul>${t.problems.map(k => `<li>${esc(PROBLEMS[k])}${k === "odometer" && t.odometerStated && t.odometerActual ? ` (stated ${t.odometerStated.toLocaleString("en-US")} miles; records show ${t.odometerActual.toLocaleString("en-US")})` : ""}</li>`).join("") || "<li>[What went wrong]</li>"}</ul>`;
  const history = t => (t.events.length ? `${p("Contacts so far:")}<ul>${t.events.map(x => `<li>${longDate(x.date)}, ${EVENT[x.kind].toLowerCase()}${x.who ? ` with ${esc(x.who)}` : ""}${x.said ? `: ${esc(x.said)}` : ""}</li>`).join("")}</ul>` : "");
  const asks = t => { const a = [];
    if (t.problems.includes("title")) a.push("deliver the title or registration");
    if (t.problems.includes("yoyo")) a.push("honor the contract we signed, or return my down payment and trade-in in full");
    if (t.problems.includes("damage") || t.problems.includes("odometer")) a.push("take the car back and refund what I paid, or pay the difference in value and my costs");
    if (t.problems.includes("addons")) a.push("cancel and refund the add-ons I didn't agree to");
    if (t.problems.includes("deposit")) a.push("return my deposit");
    return a.length ? a : ["make this right"]; };

  function demandHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.dealer) || "[Dealer]"}<br>${esc(t.address) || "[Address]"}`)}${p(`Re: ${carLine(t)}`)}`
      + p("To the dealer:") + p("I bought the car above from you. These problems remain:") + problemList(t) + history(t)
      + p(`Within ${t.demandDays} days, please ${asks(t).join("; ")}.`)
      + p(`If this isn't resolved, I will file complaints with the state attorney general and the dealer licensing agency${t.financed ? `, notify ${esc(t.lender) || "the lender"} under the FTC Holder Rule,` : ""} and pursue my claims in court.`)
      + sign(name);
  }
  function lenderHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return `${p(longDate(todayIso()))}${p(`${esc(t.lender) || "[Lender]"}<br>[Address for disputes]`)}${p(`Re: Loan for ${carLine(t)}, account [number]`)}`
      + p("To the lender:")
      + p(`You hold the retail installment contract for this car, sold by ${esc(t.dealer) || "[dealer]"}. Under the FTC Holder Rule (16 C.F.R. § 433.2), which must appear in the contract, the holder is subject to the claims and defenses I have against the seller.`)
      + p("My claims against the dealer:") + problemList(t)
      + p("Please note these claims on my account, tell me what you will do, and do not report this account as delinquent while the dispute is open. A copy of my letter to the dealer is enclosed.")
      + sign(name);
  }
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return p("<strong>Complaint summary for the state attorney general and the dealer licensing agency</strong>")
      + `<ul><li>Filed by: ${esc(name) || "[your name]"}</li><li>Dealer: ${esc(t.dealer) || "[dealer]"}${t.address ? `, ${esc(t.address)}` : ""}</li><li>Car: ${carLine(t)}</li>`
      + `<li>Buyers Guide: ${t.buyersGuide ? esc(GUIDE[t.buyersGuide]) : "[as is / warranty / missing]"}</li>${t.financed ? `<li>Financed through: ${esc(t.lender) || "[lender]"}</li>` : ""}</ul>`
      + p("What went wrong:") + problemList(t) + history(t)
      + p(`What I want: ${asks(t).join("; ")}.`) + p("Copies of the contract, the Buyers Guide and my letters are attached.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.carDealer) return [];
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, steps) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "car-dealer", title, due, rule, steps, servedOn: "", method: "", count: 1, done: false }); };
    push("cdl-title", `Follow up on the title${t.dealer ? `: ${t.dealer}` : ""}`, d.titleFollowUp, `${TITLE_FOLLOWUP_DAYS} days after the sale (a reminder; check your state's rule)`, ["Ask the dealer in writing; contact the DMV if it's late."]);
    push("cdl-odometer", "Odometer Act time limit", d.odometerBy, "2 years from discovering it (49 U.S.C. § 32710(b))", ["File before this date."]);
    push("cdl-demand", `Dealer's answer to the demand is due${t.dealer ? `: ${t.dealer}` : ""}`, d.demandAnswerBy, `${t.demandDays} days in the demand letter`, ["If no answer, file the complaints."]);
    return out;
  }

  return { PROBLEMS, GUIDE, EVENT, read, set, toggleProblem, addEvent, removeEvent, dates, warnings, demandHtml, lenderHtml, complaintHtml, deadlineEntries, money };
});
