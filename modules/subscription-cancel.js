// Subscription cancellations (#903). A gym, app, magazine, software or service keeps charging after the person tried
// to cancel, or renewed without clear notice: the company, the plan, the sign-up, each charge, every cancellation
// attempt, the state's automatic renewal law where there is one, and the card dispute window (Fair Credit Billing
// Act, 15 U.S.C. § 1666, and Regulation E for debit cards: 60 days from the statement that shows the charge). Kept as:
//
//   caseData.subscriptionCancel = { company, plan, state, signupOn, signupMethod: online|phone|store, price (cents),
//     period: weekly|monthly|yearly, payment: credit|debit|other, renewalNotice: yes|no|unsure, notes,
//     charges: [{ id, date, amount (cents), note }],
//     attempts: [{ id, date, method: online|phone|email|chat|letter|store, confirmation, said }] }
//
// Pure logic with no DOM code, shared by the browser (window.SubscriptionCancel) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SubscriptionCancel = factory();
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

  const METHOD = { online: "Online", phone: "Phone", email: "Email", chat: "Chat", letter: "Letter", store: "In person" };
  const SIGNUP = { online: "Online", phone: "Phone", store: "In person" };
  const PERIOD = { weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };
  const PAYMENT = { credit: "Credit card", debit: "Debit card", other: "Other" };
  const NOTICE = { yes: "Yes", no: "No", unsure: "Not sure" };
  const DISPUTE_DAYS = 60;
  // State automatic renewal laws. online: a sign-up made online must be cancellable online.
  const STATES = {
    CA: { name: "California", cite: "Cal. Bus. & Prof. Code §§ 17600–17606", online: true, ag: "California Attorney General" },
    NY: { name: "New York", cite: "N.Y. Gen. Bus. Law §§ 527–527-a", online: true, ag: "New York Attorney General" },
    IL: { name: "Illinois", cite: "815 ILCS 601", online: true, ag: "Illinois Attorney General" },
    VA: { name: "Virginia", cite: "Va. Code § 59.1-207.45 and following", online: true, ag: "Virginia Attorney General" },
    CO: { name: "Colorado", cite: "Colo. Rev. Stat. § 6-1-732", online: true, ag: "Colorado Attorney General" },
    OR: { name: "Oregon", cite: "Or. Rev. Stat. §§ 646A.292–646A.295", online: true, ag: "Oregon Attorney General" },
    VT: { name: "Vermont", cite: "Vt. Stat. tit. 9, § 2454a", online: true, ag: "Vermont Attorney General" },
    DE: { name: "Delaware", cite: "Del. Code tit. 6, § 2731 and following", online: true, ag: "Delaware Attorney General" },
    MN: { name: "Minnesota", cite: "Minn. Stat. § 325G.56 and following", online: true, ag: "Minnesota Attorney General" },
    NC: { name: "North Carolina", cite: "N.C. Gen. Stat. § 75-41", online: false, ag: "North Carolina Attorney General" },
    FL: { name: "Florida", cite: "Fla. Stat. § 501.165", online: false, ag: "Florida Attorney General" },
    GA: { name: "Georgia", cite: "O.C.G.A. § 13-12-1 and following", online: false, ag: "Georgia Department of Law, Consumer Protection Division" },
    TX: { name: "Texas", cite: "Tex. Bus. & Com. Code § 17.46 (deceptive practices)", online: false, ag: "Texas Attorney General" }
  };

  function read(caseData) {
    const t = caseData && caseData.subscriptionCancel && typeof caseData.subscriptionCancel === "object" ? caseData.subscriptionCancel : {};
    return {
      company: str(t.company), plan: str(t.plan), state: str(t.state).toUpperCase().slice(0, 2), notes: str(t.notes),
      signupOn: ISO.test(str(t.signupOn)) ? str(t.signupOn) : "", signupMethod: SIGNUP[t.signupMethod] ? t.signupMethod : "",
      price: amount(t.price), period: PERIOD[t.period] ? t.period : "", payment: PAYMENT[t.payment] ? t.payment : "", renewalNotice: NOTICE[t.renewalNotice] ? t.renewalNotice : "",
      charges: (Array.isArray(t.charges) ? t.charges : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), amount: amount(x.amount), note: str(x.note) }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      attempts: (Array.isArray(t.attempts) ? t.attempts : []).filter(x => x && typeof x === "object" && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), method: METHOD[x.method] ? x.method : "online", confirmation: str(x.confirmation), said: str(x.said) }))
        .sort((a, b) => a.date.localeCompare(b.date))
    };
  }
  const save = (caseData, t) => { caseData.subscriptionCancel = t; return t; };

  /** Money is in dollars. Returns { record } or { error }. */
  function set(caseData, f = {}) {
    const t = read(caseData);
    if ("signupOn" in f && str(f.signupOn) && !ISO.test(str(f.signupOn))) return { error: "signupOn should be YYYY-MM-DD." };
    for (const [k, map] of [["signupMethod", SIGNUP], ["period", PERIOD], ["payment", PAYMENT], ["renewalNotice", NOTICE]])
      if (k in f && str(f[k]) && !map[f[k]]) return { error: `${k} is one of: ${Object.keys(map).join(", ")}.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like CA." };
    ["company", "plan", "notes", "signupOn", "signupMethod", "period", "payment", "renewalNotice"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    if ("price" in f) t.price = dollars(f.price);
    return { record: save(caseData, t) };
  }
  function addCharge(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the charge date as YYYY-MM-DD." };
    if (!dollars(f.amount)) return { error: "Give the amount charged in dollars." };
    const t = read(caseData), x = { id: id(), date: str(f.date), amount: dollars(f.amount), note: str(f.note) };
    t.charges.push(x); save(caseData, t);
    return { charge: x };
  }
  function addAttempt(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date you tried to cancel as YYYY-MM-DD." };
    if (str(f.method) && !METHOD[f.method]) return { error: `method is one of: ${Object.keys(METHOD).join(", ")}.` };
    const t = read(caseData), x = { id: id(), date: str(f.date), method: str(f.method) || "online", confirmation: str(f.confirmation), said: str(f.said) };
    t.attempts.push(x); save(caseData, t);
    return { attempt: x };
  }
  function remove(caseData, list, rid) {
    if (!["charges", "attempts"].includes(list)) return { error: "list is charges or attempts." };
    const t = read(caseData), n = t[list].length;
    t[list] = t[list].filter(x => x.id !== rid);
    if (t[list].length === n) return { error: `No ${list === "charges" ? "charge" : "attempt"} ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** Charges after the first cancellation attempt, their total and each one's dispute window. */
  function account(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), first = t.attempts[0] ? t.attempts[0].date : "";
    const rows = t.charges.map(c => {
      const after = !!first && c.date > first, disputeBy = addDays(c.date, DISPUTE_DAYS);
      return { ...c, after, disputeBy, disputeOpen: after && disputeBy >= today };
    });
    const after = rows.filter(r => r.after);
    return { firstAttempt: first, rows, total: rows.reduce((s, r) => s + r.amount, 0), afterTotal: after.reduce((s, r) => s + r.amount, 0), afterCount: after.length,
      openCount: after.filter(r => r.disputeOpen).length };
  }
  const law = caseData => STATES[read(caseData).state] || null;

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), a = account(caseData, { today }), L = law(caseData), out = [];
    if (!t.attempts.length) out.push("No cancellation attempt is recorded. Cancel in writing (email or the company's online form) and save the confirmation; charges after that date are what you can ask back.");
    else if (t.attempts.every(x => x.method === "phone" && !x.confirmation)) out.push("Every attempt so far was by phone with no confirmation number. Follow up in writing so there's a record of the date you cancelled.");
    if (L && L.online && t.signupMethod === "online" && t.attempts.length && !t.attempts.some(x => x.method === "online")) out.push(`${L.name}'s automatic renewal law (${L.cite}) requires a way to cancel online when you signed up online. Note if the company didn't offer one.`);
    if (L && t.renewalNotice === "no") out.push(`You weren't told clearly that the plan would renew. ${L.name}'s law (${L.cite}) has rules on renewal disclosures; say so in a complaint to the ${L.ag}.`);
    if (!L && t.state) out.push(`No automatic renewal law for ${t.state} is listed here. The FTC's rules on online sign-ups (ROSCA, 15 U.S.C. §§ 8401–8405) and your state's consumer protection law may still apply; check your state's law.`);
    if (!t.state) out.push("Pick your state to see its automatic renewal law.");
    const late = a.rows.filter(r => r.after && !r.disputeOpen);
    if (late.length) out.push(`${late.length} charge${late.length === 1 ? "" : "s"} after you cancelled may be past the card's ${DISPUTE_DAYS}-day dispute window (it runs from the statement date, which can be later than the charge). Ask the company for a refund and file complaints anyway.`);
    if (a.openCount && t.payment === "debit") out.push("Debit card charges: report them to your bank in writing within 60 days of the statement (Regulation E) and ask the bank to block future charges from this company.");
    if (a.openCount && t.payment !== "debit") out.push(`You can dispute ${a.openCount} charge${a.openCount === 1 ? "" : "s"} with your card issuer now, in writing, within ${DISPUTE_DAYS} days of the statement showing ${a.openCount === 1 ? "it" : "them"}.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`Sincerely,<br><br>____________________________<br>${esc(name) || "[Your name]"}<br>[Address]<br>[Email or phone]`);
  const header = (t, name, to) => `${p(longDate(todayIso()))}${p(`${to}<br>[Address or email]`)}${p(`Re: ${esc(t.plan) || "Subscription"}${name ? ` for ${esc(name)}` : ""}${t.signupOn ? `, started ${longDate(t.signupOn)}` : ""}`)}`;
  const attemptLine = x => `${longDate(x.date)} by ${METHOD[x.method].toLowerCase()}${x.confirmation ? ` (confirmation ${esc(x.confirmation)})` : ""}${x.said ? `: ${esc(x.said)}` : ""}`;
  const chargeTable = rows => rows.length ? `<table style="border-collapse: collapse; width: 100%;"><tr><th style="text-align:left; border-bottom: 1px solid #000;">Date</th><th style="text-align:right; border-bottom: 1px solid #000;">Amount</th></tr>${rows.map(r => `<tr><td>${longDate(r.date)}</td><td style="text-align:right;">${money(r.amount)}</td></tr>`).join("")}</table>` : "";

  /** Written cancellation and a demand to refund charges made after the first attempt */
  function cancelHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), a = account(caseData), L = law(caseData), after = a.rows.filter(r => r.after);
    return `${header(t, name, esc(t.company) || "[Company]")}${p("To whom it may concern:")}`
      + p(`I am cancelling my ${esc(t.plan) || "subscription"} effective immediately. Please stop all further charges and confirm the cancellation in writing.`)
      + (t.attempts.length ? `${p("I have already tried to cancel:")}<ul>${t.attempts.map(x => `<li>${attemptLine(x)}</li>`).join("")}</ul>` : "")
      + (after.length ? `${p(`Since my first request on ${longDate(a.firstAttempt)}, you have charged me ${money(a.afterTotal)}:`)}${chargeTable(after)}${p("Please refund these charges within 14 days.")}` : "")
      + (L ? p(`${L.name} law on automatic renewals (${L.cite}) applies to this plan.`) : "")
      + p("If this isn't resolved, I will dispute the charges with my card issuer and file complaints with the state attorney general and the Federal Trade Commission.")
      + sign(name);
  }
  /** Letter to the card issuer disputing charges made after the cancellation */
  function disputeHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), a = account(caseData), after = a.rows.filter(r => r.after);
    return `${p(longDate(todayIso()))}${p("[Card issuer]<br>Billing inquiries address (on your statement)")}${p(`Re: Billing error dispute, account ending [last 4 digits]${name ? `, ${esc(name)}` : ""}`)}`
      + p("Dear Sir or Madam:")
      + p(`I dispute the following charges from ${esc(t.company) || "[company]"}. I cancelled ${esc(t.plan) || "the subscription"} on ${longDate(a.firstAttempt) || "[date]"}, and these charges were made after that date without my authorization:`)
      + chargeTable(after)
      + p(`Total disputed: ${money(a.afterTotal)}.`)
      + (t.attempts.length ? `${p("My cancellation attempts:")}<ul>${t.attempts.map(x => `<li>${attemptLine(x)}</li>`).join("")}</ul>` : "")
      + p(`Please correct this billing error under the Fair Credit Billing Act${t.payment === "debit" ? " (or Regulation E for this debit card)" : ""}, credit my account, and block future charges from this merchant. Copies of my cancellation records are enclosed.`)
      + sign(name);
  }
  /** Complaint summary for the state attorney general ("ag") or the FTC ("ftc") */
  function complaintHtml(caseData, { name = "", to = "ag" } = {}) {
    const t = read(caseData), a = account(caseData), L = law(caseData);
    const where = to === "ftc" ? "Federal Trade Commission (ReportFraud.ftc.gov)" : (L ? L.ag : "[Your state attorney general], consumer protection division");
    return p(`<strong>Complaint summary for the ${esc(where)}</strong>`)
      + `<ul><li>Company: ${esc(t.company) || "[company]"}</li><li>Plan: ${esc(t.plan) || "[plan]"}${t.price ? `, ${money(t.price)}${t.period ? ` ${PERIOD[t.period].toLowerCase()}` : ""}` : ""}</li>`
      + `<li>Signed up: ${longDate(t.signupOn) || "[date]"}${t.signupMethod ? `, ${SIGNUP[t.signupMethod].toLowerCase()}` : ""}</li>`
      + `<li>Told clearly it would renew: ${t.renewalNotice ? NOTICE[t.renewalNotice] : "[yes/no]"}</li>`
      + `<li>Charges after I first tried to cancel: ${a.afterCount} totaling ${money(a.afterTotal)}</li></ul>`
      + (t.attempts.length ? `${p("What happened when I tried to cancel:")}<ul>${t.attempts.map(x => `<li>${attemptLine(x)}</li>`).join("")}</ul>` : "")
      + (to !== "ftc" && L ? p(`State law: ${L.cite}.`) : to === "ftc" ? p("Online sign-ups: the Restore Online Shoppers' Confidence Act (15 U.S.C. §§ 8401–8405) requires a simple way to stop recurring charges.") : "")
      + p("What I want: the charges after my cancellation refunded and no further charges.")
      + p(`Submitted by ${esc(name) || "[your name]"}.`);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.subscriptionCancel) return [];
    const t = read(caseData);
    return account(caseData, { today }).rows.filter(r => r.disputeOpen).map(r => ({ id: `sbc-${r.id}`, type: "filing", kind: "subscription-cancel",
      title: `Dispute the ${money(r.amount)} ${t.company || "subscription"} charge`, due: r.disputeBy, rule: `${DISPUTE_DAYS} days from the statement (15 U.S.C. § 1666); counted from the charge date to be safe`,
      steps: ["Write to the card issuer's billing-error address with the cancellation records."], servedOn: "", method: "", count: 1, done: false }));
  }

  return { METHOD, SIGNUP, PERIOD, PAYMENT, NOTICE, STATES, DISPUTE_DAYS, read, set, addCharge, addAttempt, remove, account, law, warnings, cancelHtml, disputeHtml, complaintHtml, deadlineEntries, money };
});
