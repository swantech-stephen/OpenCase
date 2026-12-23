// Towed car (#838). A car towed from a lot or the street costs more every day it sits in storage. This keeps where and
// when it was towed, who ordered it, the fees, the running storage total, and drafts a request for an itemized bill and
// the tow authorization, a dispute letter, a complaint to the regulator, a small claims outline and a checklist of what
// to bring to get the car back. Kept as:
//
//   caseData.towedCar = { state, towedOn, location, company, orderedBy: property|police|repo|unsure, signs: yes|no|unsure,
//     plate, towFee, storagePerDay, releaseFee, otherFees (cents), hearingDays, lienDays (numbers),
//     billAskedOn, retrievedOn, paidOn, disputeOn, complaintOn }
//
// Pure logic with no DOM code, shared by the browser (window.TowedCar) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TowedCar = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Number(c || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { if (v === "" || v == null) return 0; if (typeof v === "number") return Math.round(v); const n = Number(String(v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

  // Who regulates nonconsensual (private property) tows, and the rule to check. Starting points, not the whole law.
  const STATES = {
    GA: { name: "Georgia", regulator: "Georgia Department of Public Safety (nonconsensual towing)", rule: "Ga. Comp. R. & Regs. ch. 570-31 (nonconsensual towing) and your city's ordinance" },
    FL: { name: "Florida", regulator: "the county or city consumer protection office, or the Florida Attorney General", rule: "Fla. Stat. § 715.07 (vehicles parked on private property; towing)" },
    TX: { name: "Texas", regulator: "Texas Department of Licensing and Regulation (TDLR)", rule: "Tex. Occ. Code ch. 2308 (towing; the tow hearing in justice court has a short request window)" },
    CA: { name: "California", regulator: "the local police or sheriff, and the city or county", rule: "Cal. Veh. Code § 22658 (private property tows) and § 22852 (post-storage hearing for police tows)" },
    NC: { name: "North Carolina", regulator: "the city or county, and the North Carolina Attorney General's consumer protection division", rule: "N.C. Gen. Stat. § 20-219.2 (removal of unauthorized vehicles) and local ordinances" },
    US: { name: "Another state", regulator: "the state or local agency that licenses tow companies", rule: "" }
  };
  const ORDERED = { property: "Property owner or manager", police: "Police or the city", repo: "Lender (repossession)", unsure: "Not sure" };
  const SIGNS = { yes: "Yes", no: "No", unsure: "Not sure" };
  const TEXT = ["location", "company", "plate"];
  const MONEY = ["towFee", "storagePerDay", "releaseFee", "otherFees"];
  const NUMS = ["hearingDays", "lienDays"];
  const DATES = ["towedOn", "billAskedOn", "retrievedOn", "paidOn", "disputeOn", "complaintOn"];

  function read(caseData) {
    const t = caseData && caseData.towedCar && typeof caseData.towedCar === "object" ? caseData.towedCar : {};
    const out = { state: STATES[t.state] ? t.state : "", orderedBy: ORDERED[t.orderedBy] ? t.orderedBy : "", signs: SIGNS[t.signs] ? t.signs : "" };
    TEXT.concat(DATES).forEach(k => { out[k] = str(t[k]); });
    MONEY.forEach(k => { out[k] = Number(t[k]) || 0; });
    NUMS.forEach(k => { out[k] = Number(t[k]) > 0 ? Math.round(Number(t[k])) : 0; });
    return out;
  }
  function set(caseData, f = {}) {
    if (f.state && !STATES[f.state]) return { error: `State is one of: ${Object.keys(STATES).join(", ")}.` };
    if (f.orderedBy && !ORDERED[f.orderedBy]) return { error: `Ordered by is one of: ${Object.keys(ORDERED).join(", ")}.` };
    if (f.signs && !SIGNS[f.signs]) return { error: `Signs is one of: ${Object.keys(SIGNS).join(", ")}.` };
    for (const k of DATES) if (f[k] && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    const amounts = {};
    for (const k of MONEY) if (f[k] !== undefined) { amounts[k] = cents(f[k]); if (Number.isNaN(amounts[k]) || amounts[k] < 0) return { error: `${k} should be an amount in dollars.` }; }
    for (const k of NUMS) if (f[k] !== undefined && f[k] !== "" && !(Number(f[k]) >= 0)) return { error: `${k} should be a number of days.` };
    if (!caseData.towedCar || typeof caseData.towedCar !== "object") caseData.towedCar = {};
    const t = caseData.towedCar;
    for (const k of TEXT.concat(DATES, ["state", "orderedBy", "signs"])) if (f[k] !== undefined) t[k] = str(f[k]);
    Object.assign(t, amounts);
    for (const k of NUMS) if (f[k] !== undefined) t[k] = Number(f[k]) > 0 ? Math.round(Number(f[k])) : 0;
    return { tow: read(caseData) };
  }

  // Storage days count the day of the tow; they stop on the day the car is picked up.
  function totals(caseData, { today = todayIso() } = {}) {
    const t = read(caseData);
    const end = t.retrievedOn || today;
    const storageDays = t.towedOn && end >= t.towedOn ? daysBetween(t.towedOn, end) + 1 : 0;
    const storage = storageDays * t.storagePerDay;
    return { storageDays, storage, total: t.towFee + t.releaseFee + t.otherFees + storage, perDay: t.storagePerDay };
  }
  function dates(caseData) {
    const t = read(caseData);
    return { hearingBy: t.towedOn && t.hearingDays ? addDays(t.towedOn, t.hearingDays) : "", lienFrom: t.towedOn && t.lienDays ? addDays(t.towedOn, t.lienDays) : "" };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state], tot = totals(caseData, { today }), d = dates(caseData), out = [];
    if (!t.towedOn) out.push("Enter the date the car was towed; storage is usually charged every day from then.");
    if (!t.retrievedOn && tot.perDay) out.push(`Storage adds ${money(tot.perDay)} a day (${tot.storageDays} day${tot.storageDays === 1 ? "" : "s"} so far, ${money(tot.storage)}). Getting the car back quickly, even while disputing the charges, usually costs less; ask for a receipt that says you paid under protest.`);
    if (!t.retrievedOn) out.push("Bring photo ID, the registration or title, and proof of insurance. Ask whether they take cards; some tow lots must, some don't.");
    if (!t.retrievedOn) out.push("You can usually get personal property out of the car (medicine, a car seat, documents) even before paying; ask.");
    if (t.orderedBy === "repo") out.push("A repossession is different from a tow: the lender's rules apply. Use Car repossession for the right to reinstate or redeem and the deficiency balance.");
    if (t.orderedBy === "police") out.push("When police or the city ordered the tow, many places offer a hearing to challenge it; the request window is often short. Ask the agency for the hearing form and the deadline.");
    if (t.orderedBy === "property") out.push(t.signs === "no" ? "No signs were posted. Many states require signs at the entrance before a private lot can tow; photograph the entrances now." : "Photograph the lot's signs and entrances: where they are, what they say and whether they list the tow company and fees.");
    if (!t.billAskedOn) out.push("Ask for an itemized bill and a copy of the tow authorization (who asked for the tow and when). Write down the time you were told the car was ready.");
    if (d.hearingBy) out.push(`Hearing request window ends around ${longDate(d.hearingBy)} (${t.hearingDays} days from the tow); confirm the exact rule.`);
    if (d.lienFrom && !t.retrievedOn) out.push(`After about ${t.lienDays} days (around ${longDate(d.lienFrom)}) the company may start a lien sale of the car. Act before then.`);
    if (s && s.rule) out.push(`To check: ${s.rule}.`);
    return out;
  }

  const sign = name => `<p>Sincerely,<br><br>${esc(name || "[Your name]")}<br>[Address]<br>[Phone]</p>`;
  const car = t => `${t.plate ? `plate ${esc(t.plate)}` : "[year, make, model, plate]"}`;
  function billRequestHtml(caseData, { name = "", date = todayIso() } = {}) {
    const t = read(caseData);
    return `<p>${esc(longDate(date))}</p><p>${esc(t.company || "[Tow company]")}</p>
<p><strong>Re: Vehicle ${car(t)}, towed ${t.towedOn ? esc(longDate(t.towedOn)) : "[date]"}${t.location ? ` from ${esc(t.location)}` : ""}</strong></p>
<p>Please send me, within 10 days:</p>
<ol><li>An itemized bill showing each charge and the rate for it.</li>
<li>A copy of the tow authorization or tow ticket: who asked for the tow, the time of the request and the time of the tow.</li>
<li>Any photos taken of the vehicle and the location before the tow.</li>
<li>Your license or permit number.</li></ol>
${sign(name)}`;
  }
  function disputeHtml(caseData, { name = "", date = todayIso(), today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData, { today });
    return `<p>${esc(longDate(date))}</p><p>${esc(t.company || "[Tow company]")}</p>
<p><strong>Re: Dispute of tow and storage charges, vehicle ${car(t)}</strong></p>
<p>Your company towed my vehicle${t.towedOn ? ` on ${esc(longDate(t.towedOn))}` : ""}${t.location ? ` from ${esc(t.location)}` : ""}${t.paidOn ? `, and I paid ${esc(money(tot.total))} on ${esc(longDate(t.paidOn))} under protest to get it back` : ""}.</p>
<p>I dispute the tow and the charges because: ${t.signs === "no" ? "no signs were posted at the entrance; " : ""}[the reasons, for example the car was legally parked, the charges are above the posted or allowed rates, storage was charged for days the lot was closed].</p>
<p>I ask you to refund $[amount] by [date, 14 days from now]. If you don't, I may file a complaint with the regulator and a claim in small claims court.</p>
${sign(name)}`;
  }
  function complaintHtml(caseData, { name = "", date = todayIso(), today = todayIso() } = {}) {
    const t = read(caseData), s = STATES[t.state] || STATES.US, tot = totals(caseData, { today });
    return `<p>${esc(longDate(date))}</p><p>${esc(s.regulator.replace(/^the /, "").replace(/^./, c => c.toUpperCase()))}</p>
<p><strong>Complaint about ${esc(t.company || "[tow company]")}</strong></p>
<ol>
<li>On ${t.towedOn ? esc(longDate(t.towedOn)) : "[date]"}, ${esc(t.company || "the company")} towed my vehicle (${car(t)})${t.location ? ` from ${esc(t.location)}` : ""}${t.orderedBy ? `, at the request of ${esc(ORDERED[t.orderedBy].toLowerCase())}` : ""}.</li>
${t.orderedBy === "property" ? `<li>Signs at the entrance: ${esc((SIGNS[t.signs] || "[describe]").toLowerCase())}.</li>` : ""}
<li>Charges: tow ${esc(money(t.towFee))}, storage ${esc(money(tot.storage))} (${tot.storageDays} days at ${esc(money(t.storagePerDay))}), release ${esc(money(t.releaseFee))}${t.otherFees ? `, other ${esc(money(t.otherFees))}` : ""}; total ${esc(money(tot.total))}.</li>
${t.disputeOn ? `<li>I disputed the charges in writing on ${esc(longDate(t.disputeOn))}.</li>` : ""}
<li>[What you believe was wrong, and what you ask for.]</li>
</ol>
${sign(name)}
<p><em>Attach the bill, receipts, photos of the signs and the dispute letter. Information, not legal advice.</em></p>`;
  }
  function smallClaimsOutlineHtml(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), tot = totals(caseData, { today });
    return `<h2>Small claims outline: towed car</h2>
<ul>
<li><strong>Who to sue:</strong> ${esc(t.company || "the tow company")}${t.orderedBy === "property" ? ", and possibly the property owner or manager who ordered the tow" : ""}.</li>
<li><strong>What you're asking for:</strong> the charges you paid${t.paidOn ? ` (${esc(money(tot.total))})` : ""} that you say weren't allowed, plus filing costs.</li>
<li><strong>Proof:</strong> receipts, the itemized bill, the tow authorization, photos of the signs and where you parked, the dispute letter and any reply.</li>
<li><strong>Timeline:</strong> towed ${t.towedOn ? esc(longDate(t.towedOn)) : "[date]"}; retrieved ${t.retrievedOn ? esc(longDate(t.retrievedOn)) : "[date]"}; disputed ${t.disputeOn ? esc(longDate(t.disputeOn)) : "[date]"}.</li>
</ul>
<p><em>Information, not legal advice.</em></p>`;
  }
  function checklistHtml(caseData) {
    const t = read(caseData);
    return `<h2>Getting a towed car back</h2>
<ul>
<li>Call ${esc(t.company || "the tow company")} to confirm the car is there, the total due, the hours and the forms of payment.</li>
<li>Bring photo ID, the registration or title, and proof of insurance.</li>
<li>Photograph the car at the lot before you drive away, and note any damage on the release form.</li>
<li>Ask for an itemized receipt; write "paid under protest" if you dispute the charges.</li>
<li>Go back to where it was towed and photograph the signs and entrances.</li>
</ul>
<p><em>Information, not legal advice.</em></p>`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (id, title, due, rule) => { if (due && due >= today) out.push({ id, type: "filing", kind: "towed-car", title, due, rule, steps: [], servedOn: t.towedOn, method: "", count: 1, done: false }); };
    push("tow-hearing", "Tow hearing request window may end (confirm)", d.hearingBy, `${t.hearingDays} days from the tow`);
    if (!t.retrievedOn) push("tow-lien", "Tow company may start a lien sale (get the car back before this)", d.lienFrom, `${t.lienDays} days from the tow`);
    return out;
  }

  return { STATES, ORDERED, SIGNS, read, set, totals, dates, warnings, billRequestHtml, disputeHtml, complaintHtml, smallClaimsOutlineHtml, checklistHtml, deadlineEntries, money };
});
