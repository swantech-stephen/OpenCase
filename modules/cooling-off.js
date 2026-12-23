// Cancel in the cooling-off period (#929). Some contracts can be cancelled for a few days after signing, for any
// reason, and the clock is short: a sale at your home or away from the seller's usual place (the FTC Cooling-Off
// Rule, 16 C.F.R. Part 429: three business days, refund within 10 business days), a loan or refinance secured by
// your home (Truth in Lending rescission, 15 U.S.C. § 1635 and Reg Z § 1026.23: three business days, money back
// within 20 calendar days, and up to three years when the notice or disclosures were never given), a timeshare
// (state law: Florida 10 days, California 7, others entered), and other contracts with their own period. For
// these rules a business day is every day but Sunday and federal holidays. A car bought from a dealer usually has
// no cooling-off right at all. Kept as:
//
//   caseData.coolingOff = { kind, seller, item, price (cents), state, signedOn, noticeOn, gotForm, days, dayType,
//     cancelSentOn, method, proof, refundOn, notes }
//
// Pure logic with no DOM code, shared by the browser (window.CoolingOff) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CoolingOff = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const node = typeof module === "object" && module.exports;
  const clerkDates = () => (node ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const fromInput = v => (typeof v === "number" ? Math.round(v * 100) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const KINDS = {
    door: "Sold at my home, or away from the seller's store (FTC Cooling-Off Rule)",
    loan: "Loan or refinance that uses my home as security (Truth in Lending)",
    timeshare: "Timeshare or vacation club",
    other: "Another contract with a cancellation period (gym, dating service, seminar, warranty)",
    car: "Car from a dealer"
  };
  const METHODS = { mail: "Certified mail, return receipt", email: "Email", hand: "Handed it to them", other: "Other" };
  const DAY_TYPES = { business: "Business days (not Sundays or federal holidays)", calendar: "Calendar days" };
  /** State timeshare rescission periods built in; others are entered */
  const TIMESHARE = {
    FL: { days: 10, dayType: "calendar", cite: "Fla. Stat. § 721.10", note: "10 days after signing or after you got the last required disclosure, whichever is later." },
    CA: { days: 7, dayType: "calendar", cite: "Cal. Bus. & Prof. Code § 11238", note: "7 calendar days after signing or after you got the public report, whichever is later." }
  };
  const DATES = ["signedOn", "noticeOn", "cancelSentOn", "refundOn"];
  const TEXT = ["seller", "item", "proof", "notes"];

  function read(caseData) {
    const t = caseData && caseData.coolingOff && typeof caseData.coolingOff === "object" ? caseData.coolingOff : {};
    const days = Math.round(Number(t.days));
    const out = { kind: KINDS[t.kind] ? t.kind : "door", state: str(t.state).toUpperCase().slice(0, 2), price: cents(t.price),
      gotForm: t.gotForm === false || t.gotForm === "false" ? false : t.gotForm === true || t.gotForm === "true" ? true : null,
      days: Number.isFinite(days) && days > 0 && days <= 365 ? days : 0, dayType: DAY_TYPES[t.dayType] ? t.dayType : "calendar", method: METHODS[t.method] ? t.method : "" };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.coolingOff = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    for (const [k, list] of [["kind", KINDS], ["dayType", DAY_TYPES], ["method", METHODS]]) if (k in f && str(f[k]) && !list[str(f[k])]) return { error: `${k} is one of ${Object.keys(list).join(", ")}.` };
    if ("days" in f && str(f.days) && !(Number(f.days) > 0 && Number(f.days) <= 365)) return { error: "days is a number from 1 to 365." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("kind" in f && str(f.kind)) t.kind = str(f.kind);
    if ("dayType" in f && str(f.dayType)) t.dayType = str(f.dayType);
    if ("method" in f) t.method = str(f.method);
    if ("days" in f) t.days = str(f.days) ? Math.round(Number(f.days)) : 0;
    if ("price" in f) t.price = fromInput(f.price);
    if ("gotForm" in f) t.gotForm = f.gotForm === true || f.gotForm === "true" ? true : f.gotForm === false || f.gotForm === "false" ? false : null;
    return { record: save(caseData, t) };
  }

  /** A business day for these rules: every day but Sunday and federal holidays (Saturdays count) */
  function isBusinessDay(iso) {
    return new Date(`${iso}T12:00:00Z`).getUTCDay() !== 0 && !clerkDates().holidayName(iso);
  }
  function addBusinessDays(start, n) {
    let d = start, left = n;
    while (left > 0) { d = addDays(d, 1); if (isBusinessDay(d)) left--; }
    return d;
  }

  /** The rule that applies: { days, dayType, cite, note, refundDays, refundType } or null when there's no set period */
  function rule(caseData) {
    const t = read(caseData);
    if (t.kind === "door") return { days: 3, dayType: "business", cite: "16 C.F.R. Part 429 (FTC Cooling-Off Rule)", note: "Covers sales of $25 or more at your home, and $130 or more at a temporary location like a hotel, fair or convention. The deadline is midnight of the third business day.", refundDays: 10, refundType: "business" };
    if (t.kind === "loan") return { days: 3, dayType: "business", cite: "15 U.S.C. § 1635; 12 C.F.R. § 1026.23", note: "Covers refinances, home equity loans and lines of credit on your main home, not the loan to buy it. The clock starts at the latest of signing, getting the rescission notice, and getting the Truth in Lending disclosures.", refundDays: 20, refundType: "calendar" };
    if (t.kind === "timeshare" && TIMESHARE[t.state]) return { ...TIMESHARE[t.state], refundDays: 0 };
    if (t.kind === "car") return null;
    if (!t.days) return null;
    return { days: t.days, dayType: t.dayType, cite: "", note: t.kind === "timeshare" ? "Your state's timeshare law and the contract set the period; check both." : "From the contract or the law that covers this kind of contract.", refundDays: 0 };
  }

  /** The key dates: { startsOn, cancelBy, expired, refundBy, refundLate, extended } */
  function dates(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), R = rule(caseData), out = { startsOn: "", cancelBy: "", expired: false, refundBy: "", refundLate: false, extended: false };
    if (!R) return out;
    out.startsOn = [t.signedOn, t.noticeOn].filter(Boolean).sort().pop() || "";
    if (t.gotForm === false && (t.kind === "door" || t.kind === "loan")) out.extended = true;
    if (out.startsOn && !out.extended) {
      out.cancelBy = R.dayType === "business" ? addBusinessDays(out.startsOn, R.days) : addDays(out.startsOn, R.days);
      out.expired = !t.cancelSentOn && today > out.cancelBy;
    }
    if (t.kind === "loan" && out.extended && t.signedOn) out.cancelBy = addDays(t.signedOn, 365 * 3);
    if (t.cancelSentOn && R.refundDays) {
      out.refundBy = R.refundType === "business" ? addBusinessDays(t.cancelSentOn, R.refundDays) : addDays(t.cancelSentOn, R.refundDays);
      out.refundLate = !t.refundOn && today > out.refundBy;
    }
    return out;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), R = rule(caseData), D = dates(caseData, { today }), out = [];
    if (t.kind === "car") out.push("There is usually no cooling-off period for a car bought from a dealer: the sale is final when you sign, unless the contract says otherwise or the dealer's financing fell through. Look for fraud, a yo-yo financing deal, or your state's lemon law instead.");
    if (!R && t.kind !== "car") out.push("Enter the number of days from the contract or the law to work out the deadline.");
    if (t.kind === "timeshare" && !TIMESHARE[t.state]) out.push("Timeshare periods are set by state law and the contract (often 3 to 15 days). Enter the number of days from your contract.");
    if (D.extended && t.kind === "door") out.push("If the seller didn't give you the cancellation form, the three days haven't started: you can still cancel. Send your notice now anyway.");
    if (D.extended && t.kind === "loan") out.push(`Without the rescission notice or the required disclosures, the right to cancel can last up to three years${t.signedOn ? ` (until about ${D.cancelBy})` : ""} or until you sell or refinance. This is complicated: consider talking to a lawyer or legal aid.`);
    if (D.cancelBy && !t.cancelSentOn && !D.expired && !D.extended) out.push(`Cancel by midnight on ${longDate(D.cancelBy)}. Mailing it by then is enough: it doesn't have to arrive by then. Send it in a way you can prove.`);
    if (D.expired) out.push(`The cooling-off period ended on ${D.cancelBy}. Other options may still apply: the contract's own cancellation terms, fraud or misrepresentation, or a state consumer law.`);
    if (t.cancelSentOn && D.cancelBy && t.cancelSentOn > D.cancelBy) out.push(`Your notice went out on ${t.cancelSentOn}, after the deadline (${D.cancelBy}).`);
    if (t.cancelSentOn && !t.proof && t.method !== "mail") out.push("Keep proof of when you sent the cancellation (a mail receipt, the sent email, a signed copy).");
    if (t.kind === "door" && t.cancelSentOn) out.push("After you cancel, make the goods available to the seller in the same condition. If the seller doesn't pick them up or arrange their return within 20 days, you may keep them.");
    if (D.refundLate) out.push(`The refund was due by ${D.refundBy} and hasn't come. Send the refund demand, and complain to your state attorney general${t.kind === "loan" ? " and the CFPB" : " and the FTC"}.`);
    else if (D.refundBy && !t.refundOn) out.push(`The ${t.kind === "loan" ? "lender must return any money and cancel its lien on your home" : "seller must refund you"} by ${D.refundBy}.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  function noticeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), R = rule(caseData);
    const what = t.kind === "loan" ? "the loan transaction" : "the contract";
    return p(`To: ${esc(t.seller) || "[seller or lender]"}`)
      + p(`Re: ${t.kind === "loan" ? "Notice of rescission" : "Notice of cancellation"}${t.item ? `: ${esc(t.item)}` : ""}${t.signedOn ? `, signed ${longDate(t.signedOn)}` : ""}`)
      + p(`I hereby cancel ${what}${t.price ? ` (${money(t.price)})` : ""}.${R && R.cite ? ` I am exercising my right to cancel under ${esc(R.cite)}.` : ""}`)
      + (t.kind === "loan" ? p("Within 20 days, please return any money or property I gave, including any fees, and take the steps needed to end the security interest in my home.")
        : p(`Please refund all payments within ${R && R.refundDays ? `${R.refundDays} business days` : "10 days"}, return any papers I signed, and cancel any security interest. Tell me how you'll pick up any goods.`))
      + p(`Date: ${t.cancelSentOn ? longDate(t.cancelSentOn) : "[date you send this]"}`)
      + p(`${esc(name) || "[your name]"}`);
  }
  function refundHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), D = dates(caseData);
    return p(`To: ${esc(t.seller) || "[seller or lender]"}`) + p("Re: Refund after cancellation")
      + p(`On ${t.cancelSentOn ? longDate(t.cancelSentOn) : "[date]"} I cancelled ${t.item ? esc(t.item) : "my contract with you"}${t.method ? ` by ${esc(METHODS[t.method].toLowerCase())}` : ""}.${D.refundBy ? ` The refund was due by ${longDate(D.refundBy)}.` : ""} I have not received it.`)
      + p(`Please refund ${t.price ? money(t.price) : "all payments I made"} within 10 days. If I don't receive it, I will file complaints with ${t.kind === "loan" ? "the Consumer Financial Protection Bureau" : "the Federal Trade Commission"} and my state attorney general, and consider other action to recover it.`)
      + p(`${esc(name) || "[your name]"}`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.coolingOff) return [];
    const t = read(caseData), D = dates(caseData, { today }), out = [], R = rule(caseData);
    if (D.cancelBy && !t.cancelSentOn && !D.expired) out.push({ id: "cof-cancel", type: "filing", kind: "cooling-off", title: `Last day to cancel ${t.item || "the contract"}${t.seller ? ` with ${t.seller}` : ""}`, due: D.cancelBy, rule: R && R.cite ? R.cite : "Contract or state law", steps: ["Send the cancellation notice by midnight, in a way you can prove (certified mail, return receipt)."], servedOn: "", method: "", count: 1, done: false });
    if (D.refundBy && !t.refundOn && D.refundBy >= today) out.push({ id: "cof-refund", type: "watch", kind: "cooling-off", title: `Refund due from ${t.seller || "the seller"}`, due: D.refundBy, rule: R && R.cite ? R.cite : "", steps: ["If it doesn't arrive, send the refund demand."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, METHODS, DAY_TYPES, TIMESHARE, read, set, isBusinessDay, addBusinessDays, rule, dates, warnings, noticeHtml, refundHtml, deadlineEntries, money };
});
