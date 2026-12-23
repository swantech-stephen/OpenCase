// Storage unit lien sale (#914). A self-storage facility says rent is unpaid and it will sell or dispose of what's in the
// unit. Every state has a self-storage lien law that sets how the facility must give notice (often certified mail or
// email, and an ad) and how many days must pass before a sale; until the sale, paying what's owed usually stops it.
// This records the facility, the unit, what's claimed, the notices received and the sale date, and helps dispute the
// amount, ask to postpone, and get personal papers and photos back. Servicemembers on active duty have extra protection
// (the Servicemembers Civil Relief Act, 50 U.S.C. § 3958, needs a court order to enforce a storage lien). Kept as:
//
//   caseData.storageLien = { facility, address, state, unit, rent (cents), claimed (cents), paidThrough, saleOn, military, disputeSentOn, notes,
//     charges: [{ id, desc, amount (cents), agree }],
//     notices: [{ id, date, how: certified|mail|email|text|posted|ad|other, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.StorageLien) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StorageLien = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const HOW = { certified: "Certified mail", mail: "Regular mail", email: "Email", text: "Text message", posted: "Posted on the unit or office", ad: "Newspaper or online ad", other: "Other" };
  const DATES = ["paidThrough", "saleOn", "disputeSentOn"];
  const TEXT = ["facility", "address", "unit", "notes"];

  function read(caseData) {
    const t = caseData && caseData.storageLien && typeof caseData.storageLien === "object" ? caseData.storageLien : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), rent: amount(t.rent), claimed: amount(t.claimed), military: t.military === true,
      charges: (Array.isArray(t.charges) ? t.charges : []).filter(x => x && typeof x === "object" && str(x.desc)).map(x => ({ id: str(x.id), desc: str(x.desc), amount: amount(x.amount), agree: x.agree === true })),
      notices: (Array.isArray(t.notices) ? t.notices : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), how: HOW[x.how] ? x.how : "other", said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.storageLien = t; return t; };

  /** Money in dollars. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    ["rent", "claimed"].forEach(k => { if (k in f) t[k] = dollars(f[k]); });
    if ("military" in f) t.military = f.military === true || f.military === "true";
    return { record: save(caseData, t) };
  }
  /** A charge the facility claims: { desc, amount (dollars), agree } */
  function addCharge(caseData, f = {}) {
    if (!str(f.desc)) return { error: "Describe the charge (rent for a month, a late fee, a lock cut fee, an ad fee)." };
    if (!dollars(f.amount)) return { error: "Give the amount." };
    const t = read(caseData), x = { id: id(), desc: str(f.desc), amount: dollars(f.amount), agree: f.agree === true || f.agree === "true" };
    t.charges.push(x); save(caseData, t);
    return { charge: x };
  }
  function addNotice(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (str(f.how) && !HOW[f.how]) return { error: `how is one of: ${Object.keys(HOW).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), how: str(f.how) || "mail", said: str(f.said) };
    t.notices.push(x); save(caseData, t);
    return { notice: x };
  }
  function remove(caseData, rid) {
    const t = read(caseData), n = t.charges.length + t.notices.length;
    t.charges = t.charges.filter(x => x.id !== rid); t.notices = t.notices.filter(x => x.id !== rid);
    if (t.charges.length + t.notices.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  function totals(caseData) {
    const t = read(caseData), sum = a => a.reduce((s, x) => s + x.amount, 0);
    const listed = sum(t.charges), agreed = sum(t.charges.filter(x => x.agree));
    return { listed, agreed, disputed: listed - agreed, claimed: t.claimed || listed };
  }
  function dates(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), first = t.notices[0], last = t.notices[t.notices.length - 1];
    return { daysToSale: t.saleOn ? daysBetween(today, t.saleOn) : null, payBy: t.saleOn ? addDays(t.saleOn, -1) : "",
      noticeDays: t.saleOn && first ? daysBetween(first.date, t.saleOn) : null, lastNoticeDays: t.saleOn && last ? daysBetween(last.date, t.saleOn) : null };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), s = totals(caseData), d = dates(caseData, { today }), out = [];
    if (!t.saleOn) out.push("Add the sale date from the notice.");
    else if (d.daysToSale < 0) out.push(`The sale date (${t.saleOn}) has passed. Ask the facility in writing whether the sale happened, what it sold for, and for any money left over after what you owed (many states require the facility to hold the surplus for you).`);
    else if (d.daysToSale <= 3) out.push(`The sale is in ${d.daysToSale} day${d.daysToSale === 1 ? "" : "s"}. Paying what's owed before the sale usually stops it; pay in a way that gives a receipt, and write "paid under protest" if you dispute the amount.`);
    else out.push(`The sale is ${t.saleOn}, ${d.daysToSale} days away. Paying what's owed before then usually stops it; get a written payoff amount and a receipt.`);
    if (t.military) out.push("On active duty (or within 90 days after)? The Servicemembers Civil Relief Act (50 U.S.C. § 3958) doesn't let a storage facility sell your property without a court order. Tell the facility in writing and attach your orders.");
    if (!t.notices.length) out.push("Record each notice: the date, how it came (certified mail, email, an ad) and what it said. State lien laws set the notice the facility must give before a sale.");
    else if (d.noticeDays !== null && d.noticeDays < 14) out.push(`The first notice came only ${d.noticeDays} day${d.noticeDays === 1 ? "" : "s"} before the sale. Check your state's self-storage lien law for the notice it requires; a short notice can be a reason to stop the sale.`);
    if (s.disputed) out.push(`You dispute ${money(s.disputed)} of the charges. Ask for an itemized statement and the lease terms for each fee.`);
    out.push("Ask for your personal papers and photos (IDs, birth certificates, tax records, family photos): many facilities will release them even before a sale, and some states require it.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Email or phone]`);
  const header = t => `${p(longDate(todayIso()))}${p(`${esc(t.facility) || "[Storage facility]"}<br>${esc(t.address) || "[Address]"}`)}${p(`Re: Unit ${esc(t.unit) || "[number]"}${t.saleOn ? `, sale scheduled ${longDate(t.saleOn)}` : ""}`)}`;
  const chargeTable = t => (t.charges.length ? `<table border="1" cellpadding="4" style="border-collapse: collapse;"><tr><th>Charge</th><th>Amount</th><th>Do I agree?</th></tr>${t.charges.map(x => `<tr><td>${esc(x.desc)}</td><td>${money(x.amount)}</td><td>${x.agree ? "Yes" : "No, disputed"}</td></tr>`).join("")}</table>` : "");
  const noticeList = t => (t.notices.length ? `${p("The notices I received:")}<ul>${t.notices.map(x => `<li>${longDate(x.date)}, ${HOW[x.how].toLowerCase()}${x.said ? `: ${esc(x.said)}` : ""}</li>`).join("")}</ul>` : "");

  function disputeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData);
    return header(t) + p("To the facility manager:")
      + p(`You claim ${money(s.claimed)} for this unit. I dispute ${s.disputed ? `${money(s.disputed)} of it` : "the amount"}:`) + chargeTable(t)
      + noticeList(t)
      + p(`Please send me, before the sale, an itemized statement of every charge, the lease provision for each fee, and copies of the notices you sent and the ad for the sale. I am willing to pay ${s.agreed ? money(s.agreed) : "what I owe"} now.`)
      + (t.military ? p("I am a servicemember. Under 50 U.S.C. § 3958 you may not enforce a lien on my property without a court order. A copy of my orders is enclosed.") : "")
      + sign(name);
  }
  function postponeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), s = totals(caseData);
    return header(t) + p("To the facility manager:")
      + p(`I ask you to postpone the sale of my unit${t.saleOn ? ` set for ${longDate(t.saleOn)}` : ""} for 30 days. ${s.disputed ? `I dispute ${money(s.disputed)} of the charges and have asked for an itemized statement. ` : ""}I will pay [amount] by [date] and the rest under the plan I propose: [plan].`)
      + p("Please confirm in writing that the sale is postponed.")
      + sign(name);
  }
  function papersHtml(caseData, { name = "" } = {}) {
    const t = read(caseData);
    return header(t) + p("To the facility manager:")
      + p("Whatever happens with the balance, please let me collect, or set aside for me, my personal papers and photographs in the unit: identification, birth certificates, Social Security cards, tax and medical records, and family photos. They have no resale value to you.")
      + p("Please tell me a day and time I can come, with a manager present, to remove only these items.")
      + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.storageLien) return [];
    const t = read(caseData), d = dates(caseData, { today }), out = [];
    if (d.payBy && d.payBy >= today) out.push({ id: "stg-sale", type: "filing", kind: "storage-lien", title: `Pay or stop the storage unit sale${t.facility ? `: ${t.facility}` : ""}${t.unit ? `, unit ${t.unit}` : ""}`, due: d.payBy, rule: `The sale is set for ${t.saleOn}; paying what's owed before it usually stops it`, steps: ["Get a written payoff amount and a receipt.", "Send the dispute or postponement request."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { HOW, read, set, addCharge, addNotice, remove, totals, dates, warnings, disputeHtml, postponeHtml, papersHtml, deadlineEntries, money };
});
