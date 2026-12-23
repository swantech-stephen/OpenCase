// Bank froze or closed my account (#924). A bank or credit union freezes, holds or closes an account, often with
// little explanation, and the money and the bills tied to it are stuck. This keeps the account, what happened, the
// balance held and the payments that bounced; sorts the likely cause (a garnishment or levy, a fraud review, a
// closure under the account agreement, a ChexSystems or Early Warning report); points federal benefits to their
// automatic protection (two months of directly deposited Social Security, SSI, VA and similar benefits, 31 C.F.R.
// Part 212); and picks the regulator to complain to from the kind of institution: the OCC for national banks, the
// FDIC or Federal Reserve for state banks, the NCUA for federal credit unions, the state for state credit unions,
// and the CFPB for any of them. Drafts a demand to release the funds and a complaint summary. Kept as:
//
//   caseData.bankFreeze = { bank, kind, charter, state, account, action, frozenOn, reasonGiven, cause, balance (cents),
//     benefits, reasonAskedOn, releaseAskedOn, complaintOn, notes, bounced: [{ id, date, payee, amount (cents), fee (cents) }] }
//
// Pure logic with no DOM code, shared by the browser (window.BankFreeze) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BankFreeze = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const fromInput = v => (typeof v === "number" ? Math.round(v * 100) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);

  const KINDS = { bank: "Bank", creditunion: "Credit union", app: "App or online-only account (Cash App, Chime, PayPal)" };
  const CHARTERS = { national: "National (N.A. or \"National\" in the name)", state: "State-chartered", federal: "Federal credit union", "": "Not sure" };
  const ACTIONS = { frozen: "Frozen: I can't use the money", held: "A hold on some deposits", closed: "Closed the account" };
  const CAUSES = {
    garnish: "A garnishment, levy or court order",
    fraud: "A fraud or security review",
    closure: "They decided to end the relationship",
    chex: "A ChexSystems or Early Warning report",
    unknown: "They haven't said"
  };
  const DATES = ["frozenOn", "reasonAskedOn", "releaseAskedOn", "complaintOn"];
  const TEXT = ["bank", "account", "reasonGiven", "notes"];

  function read(caseData) {
    const t = caseData && caseData.bankFreeze && typeof caseData.bankFreeze === "object" ? caseData.bankFreeze : {};
    const out = { state: str(t.state).toUpperCase().slice(0, 2), kind: KINDS[t.kind] ? t.kind : "bank", charter: CHARTERS[t.charter] !== undefined ? str(t.charter) : "",
      action: ACTIONS[t.action] ? t.action : "frozen", cause: CAUSES[t.cause] ? t.cause : "unknown", balance: cents(t.balance), benefits: t.benefits === true || t.benefits === "true",
      bounced: (Array.isArray(t.bounced) ? t.bounced : []).filter(x => x && ISO.test(str(x.date))).map(x => ({ id: str(x.id), date: str(x.date), payee: str(x.payee), amount: cents(x.amount), fee: cents(x.fee) })).sort((a, b) => a.date.localeCompare(b.date)) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.bankFreeze = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("state" in f && str(f.state) && !/^[A-Za-z]{2}$/.test(str(f.state))) return { error: "state is a two-letter code, like GA." };
    for (const [k, list] of [["kind", KINDS], ["action", ACTIONS], ["cause", CAUSES]]) if (k in f && str(f[k]) && !list[str(f[k])]) return { error: `${k} is one of ${Object.keys(list).join(", ")}.` };
    if ("charter" in f && CHARTERS[str(f.charter)] === undefined) return { error: "charter is national, state, federal or blank." };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("state" in f) t.state = str(f.state).toUpperCase();
    ["kind", "action", "cause"].forEach(k => { if (k in f && str(f[k])) t[k] = str(f[k]); });
    if ("charter" in f) t.charter = str(f.charter);
    if ("balance" in f) t.balance = fromInput(f.balance);
    if ("benefits" in f) t.benefits = f.benefits === true || f.benefits === "true";
    return { record: save(caseData, t) };
  }
  /** A payment that bounced because of the freeze: { date, payee, amount (dollars), fee (dollars) } */
  function addBounced(caseData, f = {}) {
    if (!ISO.test(str(f.date))) return { error: "Give the date as YYYY-MM-DD." };
    if (!str(f.payee)) return { error: "Who was the payment to?" };
    const t = read(caseData), x = { id: id(), date: str(f.date), payee: str(f.payee), amount: fromInput(f.amount), fee: fromInput(f.fee) };
    t.bounced.push(x); save(caseData, t);
    return { bounced: x };
  }
  function removeBounced(caseData, rid) {
    const t = read(caseData), n = t.bounced.length;
    t.bounced = t.bounced.filter(x => x.id !== rid);
    if (t.bounced.length === n) return { error: `No entry ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }

  /** Where to complain, from the kind of institution */
  function regulators(caseData) {
    const t = read(caseData), out = [];
    if (t.kind === "bank" && t.charter === "national") out.push({ key: "occ", name: "Office of the Comptroller of the Currency (OCC)", where: "HelpWithMyBank.gov" });
    else if (t.kind === "bank" && t.charter === "state") out.push({ key: "fdic", name: "FDIC or the Federal Reserve (whichever supervises it), and your state banking department", where: "Look the bank up on FDIC BankFind to see which" });
    else if (t.kind === "bank") out.push({ key: "find", name: "The bank's federal regulator", where: "Look the bank up on FDIC BankFind: it shows the charter and regulator" });
    if (t.kind === "creditunion" && t.charter === "state") out.push({ key: "statecu", name: "Your state's credit union regulator, and the NCUA if federally insured", where: "MyCreditUnion.gov" });
    else if (t.kind === "creditunion") out.push({ key: "ncua", name: "National Credit Union Administration (NCUA)", where: "MyCreditUnion.gov" });
    if (t.kind === "app") out.push({ key: "state", name: "Your state's financial regulator and attorney general", where: "Money transmitters are licensed by the state" });
    out.push({ key: "cfpb", name: "Consumer Financial Protection Bureau (CFPB)", where: "consumerfinance.gov/complaint" });
    return out;
  }
  function totals(caseData) {
    const t = read(caseData);
    return { held: t.balance, bounced: t.bounced.reduce((s, x) => s + x.amount, 0), fees: t.bounced.reduce((s, x) => s + x.fee, 0) };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), T = totals(caseData), out = [];
    if (t.cause === "garnish") out.push("If a creditor garnished or levied the account, open My money was garnished: many kinds of money are exempt, and there's usually a short deadline to claim an exemption.");
    if (t.benefits) out.push("Federal benefits deposited directly (Social Security, SSI, VA, federal pensions) are protected: for a garnishment, the bank must leave you two months of those deposits without being asked (31 C.F.R. Part 212). Tell the bank in writing and bring your award letter.");
    if (t.cause === "fraud") out.push("Fraud reviews often end once you prove identity and the source of the deposits. Ask exactly what documents they need, and send them in a way you can prove.");
    if (t.cause === "closure" || t.action === "closed") out.push("A bank can usually close an account under its agreement, but the money is yours: ask for the remaining balance by check, by a date, and for the agreement section it relied on.");
    if (t.cause === "chex") out.push("You can get your ChexSystems and Early Warning reports free once a year, and dispute errors; open Screening report errors.");
    if (t.cause === "unknown" && !t.reasonAskedOn) out.push("Ask in writing for the reason and what you need to do to get your money. Keep a copy.");
    if (t.releaseAskedOn && !t.complaintOn && today >= addDays(t.releaseAskedOn, 14)) out.push(`It's been two weeks since you asked for your money (${t.releaseAskedOn}). A regulator complaint usually gets a written answer within about 15 to 60 days.`);
    if (T.fees) out.push(`Fees from bounced payments: ${money(T.fees)}. Ask the bank and each payee to waive fees caused by the freeze.`);
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  function releaseHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), T = totals(caseData);
    return p(`To: ${esc(t.bank) || "[bank or credit union]"}`) + p(`Re: Account ending ${esc(t.account) || "[last 4 digits]"}`)
      + p(`On ${t.frozenOn ? longDate(t.frozenOn) : "[date]"} you ${t.action === "closed" ? "closed my account" : t.action === "held" ? "placed a hold on deposits to my account" : "froze my account"}${T.held ? `, which holds ${money(T.held)}` : ""}.${t.reasonGiven ? ` The reason you gave: ${esc(t.reasonGiven)}.` : " You have not told me why."}`)
      + (t.benefits ? p("The account receives federal benefits by direct deposit. Those funds are protected, and I ask that you release them now.") : "")
      + p(t.action === "closed" ? "Please send the full remaining balance to me by check within 10 days, and tell me which part of the account agreement you relied on." : "Please release my funds within 10 days, or tell me in writing exactly why they are held and what you need from me to release them.")
      + (t.bounced.length ? p(`Payments that bounced because of this: ${t.bounced.map(x => `${esc(x.payee)} (${longDate(x.date)}${x.amount ? `, ${money(x.amount)}` : ""})`).join("; ")}. Please reverse any fees you charged.`) : "")
      + p(`${esc(name) || "[your name]"}`);
  }
  function complaintHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), T = totals(caseData), R = regulators(caseData);
    return p("<strong>Complaint summary</strong>") + p(`Send to: ${R.map(r => `${esc(r.name)} (${esc(r.where)})`).join("; ")}`)
      + `<ul><li>Consumer: ${esc(name) || "[your name]"}</li><li>Institution: ${esc(t.bank) || "[name]"} (${esc(KINDS[t.kind])}${t.charter ? `, ${esc(t.charter)}` : ""})</li><li>Account ending: ${esc(t.account) || "[last 4]"}</li><li>What happened: ${esc(ACTIONS[t.action])}${t.frozenOn ? ` on ${longDate(t.frozenOn)}` : ""}</li><li>Money held: ${T.held ? money(T.held) : "[amount]"}</li><li>Reason given: ${esc(t.reasonGiven) || "none"}</li>${t.releaseAskedOn ? `<li>I asked for my money in writing on ${longDate(t.releaseAskedOn)}</li>` : ""}${t.bounced.length ? `<li>Payments that bounced: ${t.bounced.length}; fees ${money(T.fees)}</li>` : ""}</ul>`
      + p("What I want: my money released (or the balance sent by check), the reason in writing, and the fees caused by the freeze reversed.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.bankFreeze) return [];
    const t = read(caseData), out = [];
    if (t.releaseAskedOn && !t.complaintOn) { const due = addDays(t.releaseAskedOn, 14); if (due >= today) out.push({ id: "bfz-follow", type: "watch", kind: "bank-freeze", title: `Follow up with ${t.bank || "the bank"} or file a regulator complaint`, due, rule: "Two weeks after asking for the money (a reminder, not a legal deadline)", steps: ["If the money isn't released, file the complaint summary with the regulator and the CFPB."], servedOn: "", method: "", count: 1, done: false }); }
    return out;
  }

  return { KINDS, CHARTERS, ACTIONS, CAUSES, read, set, addBounced, removeBounced, regulators, totals, warnings, releaseHtml, complaintHtml, deadlineEntries, money };
});
