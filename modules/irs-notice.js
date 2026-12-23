// IRS notice (#871). Someone who got a letter from the IRS and doesn't know what to do: the notice number, its date,
// the tax year, the amount and what changed; what the notice usually means in plain words; the response date; and
// the dates that can't be missed: 90 days to petition the Tax Court after a notice of deficiency (26 U.S.C.
// § 6213(a); 150 days if addressed outside the United States), 30 days to ask for a collection due process hearing
// after a final notice of intent to levy (26 U.S.C. § 6330), 60 days to ask the IRS to reverse a math error
// adjustment (§ 6213(b)(2)). Options, help (the Taxpayer Advocate Service, Low Income Taxpayer Clinics) and drafts.
// Kept as:
//
//   caseData.irsNotice = { notice: ""|<NOTICES key>, noticeDate, responseBy, taxYear, amount (cents), changed,
//     abroad, agree: ""|all|part|none, plan: ""|pay|short|installment|oic|cnc, responseSentOn, extensionAskedOn,
//     petitionFiledOn, cdpRequestedOn, tasContacted, litcContacted, notes, docs: [{ id, what }] }
//
// Pure logic with no DOM code, shared by the browser (window.IrsNotice) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.IrsNotice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const amount = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const truthy = v => v === true || v === "true" || v === "on";

  // kind: proposal | bill | reminder | levy | cdp | deficiency | math | audit | identity; days: usual time to respond
  const NOTICES = {
    CP2000: { label: "CP2000: proposed changes (income didn't match)", kind: "proposal", days: 30,
      plain: "The IRS compared your return with forms from employers, banks and others and thinks income or a credit is off. It is a proposal, not a bill: you can agree, partly agree or disagree, with documents." },
    CP14: { label: "CP14: balance due", kind: "bill", days: 21,
      plain: "A bill for tax owed on a return. Interest and penalties keep adding until it's paid or a plan is set up." },
    CP501: { label: "CP501 or CP503: reminder of balance due", kind: "reminder", days: 10,
      plain: "A reminder that a balance is still unpaid. The next notices lead toward a levy if nothing is done." },
    CP504: { label: "CP504: notice of intent to levy (state refund and other property)", kind: "levy", days: 30,
      plain: "The IRS may take a state tax refund and warns of other levies. It is not yet the final notice that gives a hearing right, but act now." },
    LT11: { label: "LT11, Letter 1058 or CP90: final notice of intent to levy", kind: "cdp", days: 30,
      plain: "The final notice before the IRS takes wages, bank accounts or other property. It gives the right to a collection due process hearing if asked for in 30 days." },
    CP3219A: { label: "CP3219A or Letter 3219: notice of deficiency (90-day letter)", kind: "deficiency", days: 90,
      plain: "The IRS has decided you owe more tax. To dispute it before paying, a petition must reach the U.S. Tax Court by the date on the notice. The IRS can't extend that date." },
    CP12: { label: "CP12 or CP11: math error changed your return", kind: "math", days: 60,
      plain: "The IRS corrected what it sees as a math or clerical error. You can ask it to reverse the change within 60 days; then it must use normal procedures." },
    L525: { label: "Letter 525 or 566: audit (examination) report or request", kind: "audit", days: 30,
      plain: "An audit: the IRS wants documents or proposes changes after looking at your return. You can agree, send documents, or ask for a conference or an appeal." },
    L5071C: { label: "Letter 5071C, 4883C or CP05: verify your identity or return", kind: "identity", days: 30,
      plain: "The IRS is holding a return or refund until it can confirm who filed it. Use the website or phone number in the letter (check it at irs.gov)." },
    other: { label: "Another notice", kind: "other", days: 30, plain: "Look up the notice number at irs.gov (search \"understanding your IRS notice or letter\")." }
  };
  const AGREE = { all: "I agree", part: "I agree with part of it", none: "I disagree" };
  const PLAN = { pay: "Pay in full", short: "Short-term plan (up to 180 days)", installment: "Monthly payment plan", oic: "Offer in compromise", cnc: "Can't pay now (currently not collectible)" };
  const TEXT = ["taxYear", "changed", "notes"];
  const DATES = ["noticeDate", "responseBy", "responseSentOn", "extensionAskedOn", "petitionFiledOn", "cdpRequestedOn"];
  const FLAGS = ["abroad", "tasContacted", "litcContacted"];
  const PICK = { notice: NOTICES, agree: AGREE, plan: PLAN };

  function read(caseData) {
    const t = caseData && caseData.irsNotice && typeof caseData.irsNotice === "object" ? caseData.irsNotice : {};
    const out = { amount: amount(t.amount), docs: (Array.isArray(t.docs) ? t.docs : []).filter(x => x && typeof x === "object" && str(x.what)).map(x => ({ id: str(x.id), what: str(x.what) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    FLAGS.forEach(k => { out[k] = t[k] === true; });
    Object.entries(PICK).forEach(([k, map]) => { out[k] = map[t[k]] ? t[k] : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.irsNotice = t; return t; };

  /** amount is in dollars */
  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, map] of Object.entries(PICK)) if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of: ${Object.keys(map).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    FLAGS.forEach(k => { if (k in f) t[k] = truthy(f[k]); });
    Object.keys(PICK).forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("amount" in f) t.amount = dollars(f.amount);
    save(caseData, t);
    return { record: t };
  }
  function addDoc(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what the document is (for example, a corrected 1099 or a receipt)." };
    const t = read(caseData), d = { id: id(), what: str(f.what).slice(0, 500) };
    t.docs.push(d);
    save(caseData, t);
    return { doc: d };
  }
  function removeDoc(caseData, did) {
    const t = read(caseData), n = t.docs.length;
    t.docs = t.docs.filter(x => x.id !== did);
    if (t.docs.length === n) return { error: `No document ${did}.` };
    save(caseData, t);
    return { removed: did };
  }

  /** { respondBy, respondEstimated, petitionBy, cdpBy, mathBy } */
  function dates(caseData) {
    const t = read(caseData), n = NOTICES[t.notice], kind = n ? n.kind : "";
    const est = !t.responseBy && t.noticeDate && n ? addDays(t.noticeDate, n.days) : "";
    return {
      respondBy: t.responseBy || est,
      respondEstimated: !!est,
      petitionBy: kind === "deficiency" ? (t.responseBy || (t.noticeDate ? addDays(t.noticeDate, t.abroad ? 150 : 90) : "")) : "",
      cdpBy: kind === "cdp" && t.noticeDate ? addDays(t.noticeDate, 30) : "",
      mathBy: kind === "math" && t.noticeDate ? addDays(t.noticeDate, 60) : ""
    };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), n = NOTICES[t.notice], kind = n ? n.kind : "", d = dates(caseData), out = [];
    out.push("Check that it's real: the IRS starts by mail, and it never demands payment by gift card, wire or crypto, or threatens arrest by phone. Compare the notice with irs.gov or your IRS online account, and call the number on irs.gov rather than one in a suspicious message.");
    if (n) out.push(n.plain);
    if (!t.noticeDate) out.push("Enter the date printed on the notice; the time to respond runs from it.");
    else if (d.respondEstimated) out.push(`The notice prints its own response date. Enter it; until then this uses about ${n.days} days from the notice date (${d.respondBy}).`);
    if (kind === "deficiency") {
      out.push(`The petition must reach the U.S. Tax Court by ${d.petitionBy || "the date on the notice"} (26 U.S.C. § 6213(a): 90 days, or 150 if the notice was addressed to you outside the United States). Missing it usually means paying first and asking for a refund. The filing fee is $60 and can be waived; a \"small tax case\" is simpler when no more than $50,000 is in dispute for a year.`);
      if (t.responseSentOn && !t.petitionFiledOn) out.push("Writing to the IRS does not stop the Tax Court deadline. Only a petition filed in time does.");
    }
    if (kind === "cdp") out.push(`Ask for a collection due process hearing on Form 12153 by ${d.cdpBy || "30 days after the notice date"} (26 U.S.C. § 6330). A timely request generally holds off the levy and keeps Tax Court review; after that, an \"equivalent hearing\" can be asked for within a year, with less protection.`);
    if (kind === "math") out.push(`To ask the IRS to reverse a math error change, respond by ${d.mathBy || "60 days after the notice"} (26 U.S.C. § 6213(b)(2)).`);
    if (kind === "proposal" && !t.responseSentOn) out.push("Respond by the date on the notice with the response form: check whether you agree, and send copies (not originals) of documents for anything you disagree with. If you don't respond, the IRS will usually send a notice of deficiency.");
    if (kind === "proposal" || kind === "audit") out.push("If you need more time to gather documents, call or write to the number or address on the notice before the response date and ask for an extension; keep a note of who agreed and the new date.");
    if (["bill", "reminder", "levy", "cdp"].includes(kind) || t.plan) {
      out.push("If you can't pay in full: a short-term plan (up to 180 days) or a monthly payment plan can be set up online for most people owing up to $50,000; an offer in compromise (Form 656) settles for less when paying would be impossible; \"currently not collectible\" status pauses collection in hardship. Interest keeps running on unpaid tax.");
    }
    if (t.agree === "part" || t.agree === "none") out.push(`List each item you disagree with and the document that shows it${t.docs.length ? ` (${t.docs.length} listed so far)` : ""}. Keep copies of everything you send and send it by certified mail or the IRS upload link on the notice.`);
    if (!t.tasContacted && ["cdp", "levy", "deficiency"].includes(kind)) out.push("The Taxpayer Advocate Service (877-777-4778, Form 911) is free and independent within the IRS; it can help when a levy causes hardship or a problem isn't getting fixed.");
    if (!t.litcContacted) out.push("Low Income Taxpayer Clinics (IRS Publication 4134 lists them) help free or at low cost, including in Tax Court and in languages other than English.");
    const pastDue = [d.petitionBy && !t.petitionFiledOn && d.petitionBy < today && "the Tax Court petition date", d.cdpBy && !t.cdpRequestedOn && d.cdpBy < today && "the hearing request date", d.respondBy && !t.responseSentOn && kind !== "deficiency" && d.respondBy < today && "the response date"].filter(Boolean);
    if (pastDue.length) out.push(`Past ${pastDue.join(" and ")}. Respond anyway, and ask the Taxpayer Advocate Service or a clinic what can still be done.`);
    out.push("Information, not legal or tax advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const head = (t, today) => p(esc(longDate(today))) + p("Internal Revenue Service<br>[Address on the notice]") +
    p(`<strong>Re: ${esc(t.notice && t.notice !== "other" ? NOTICES[t.notice].label.split(":")[0] : "Notice")}${t.noticeDate ? ` dated ${esc(longDate(t.noticeDate))}` : ""}; tax year ${esc(t.taxYear || "[year]")}</strong><br>Taxpayer: [name]; Taxpayer ID: last four digits [xxxx]`);
  const sign = name => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>[Address]<br>[Phone, and the best time to call]`);
  const docList = t => (t.docs.length ? p("Enclosed (copies):") + `<ol style="margin: 0 0 12pt 24pt;">${t.docs.map(x => `<li>${esc(x.what)}</li>`).join("")}</ol>` : p("Enclosed (copies): [list each document]"));

  function responseHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData);
    const stance = t.agree === "all" ? "I agree with the proposed change." : t.agree === "part" ? "I agree with part of the proposed change and disagree with the rest, as explained below." : "I disagree with the proposed change, as explained below.";
    return head(t, today) + p(`I am responding to the notice above${t.amount ? `, which shows ${money(t.amount)}` : ""}. ${stance}`) +
      (t.agree === "all" ? "" : p(`<strong>What I disagree with and why:</strong> ${esc(t.changed || "[for each item: what the notice says, what is correct, and the document that shows it]")}`)) +
      docList(t) + p("A copy of the notice is enclosed. Please correct your records and send me a letter confirming the result.") + sign(name);
  }

  function extensionHtml(caseData, { name = "", today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData);
    return head(t, today) + p(`I received the notice above and intend to respond. I am gathering documents to support my response and ask for 30 more days${d.respondBy ? `, until ${esc(longDate(addDays(d.respondBy, 30)))}` : ""}, to respond.`) +
      p("Please confirm the new date in writing. A copy of the notice is enclosed.") + sign(name);
  }

  /** A worksheet for Form 12153 (Request for a Collection Due Process or Equivalent Hearing) */
  function cdpHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), d = dates(caseData);
    return p("<strong>Worksheet for Form 12153: Request for a Collection Due Process or Equivalent Hearing</strong>") +
      p("This gathers what the form asks; file the form itself (from irs.gov) at the address on the notice.") +
      p(`<strong>Taxpayer:</strong> ${esc(name || "[name]")}. <strong>Notice:</strong> ${esc(t.notice ? NOTICES[t.notice].label : "[notice]")}${t.noticeDate ? `, dated ${esc(longDate(t.noticeDate))}` : ""}. <strong>Tax year(s):</strong> ${esc(t.taxYear || "[years]")}. <strong>Amount:</strong> ${t.amount ? money(t.amount) : "[amount]"}.`) +
      p(`<strong>Mail by:</strong> ${d.cdpBy ? esc(longDate(d.cdpBy)) : "30 days after the notice date"}, for a collection due process hearing.`) +
      p(`<strong>Reasons (check what applies on the form):</strong> a collection alternative (${esc(t.plan ? PLAN[t.plan].toLowerCase() : "payment plan, offer in compromise, or currently not collectible")}); the levy would cause hardship; I didn't owe it, if I had no earlier chance to dispute it; innocent spouse relief; withdrawal of a lien.`) +
      p(`<strong>Explanation:</strong> ${esc(t.changed || "[in plain words, why the levy shouldn't go forward and what you propose]")}`) +
      p("Have ready: a financial statement (Form 433-A or 433-F), recent pay stubs and bank statements, and any returns not yet filed.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule) => { if (due && due >= today) out.push({ id: eid, type: "filing", kind: "irs-notice", title, due, rule, steps: [], servedOn: t.noticeDate, method: "", count: 1, done: false }); };
    if (d.petitionBy && !t.petitionFiledOn) push("irs-petition", "Last day to petition the Tax Court", d.petitionBy, `${t.abroad ? 150 : 90} days from the notice of deficiency (26 U.S.C. § 6213(a)); the date on the notice controls`);
    if (d.cdpBy && !t.cdpRequestedOn) push("irs-cdp", "Ask for a collection due process hearing (Form 12153)", d.cdpBy, "30 days from the final notice of intent to levy (26 U.S.C. § 6330)");
    if (d.mathBy && !t.responseSentOn) push("irs-math", "Ask the IRS to reverse the math error change", d.mathBy, "60 days from the notice (26 U.S.C. § 6213(b)(2))");
    if (d.respondBy && !t.responseSentOn && !d.petitionBy && !d.cdpBy && !d.mathBy) push("irs-respond", "Respond to the IRS notice", d.respondBy, d.respondEstimated ? "About the usual time for this notice; the date printed on it controls" : "The date printed on the notice");
    return out;
  }

  return { NOTICES, AGREE, PLAN, read, set, addDoc, removeDoc, dates, warnings, responseHtml, extensionHtml, cdpHtml, deadlineEntries, money };
});
