// After winning (#455): collecting a judgment. Tracks the judgment amount, post-judgment interest at the rate the
// person enters (with its source), payments received and the balance; lists the collection steps the court's rules
// data names (lien, post-judgment discovery, garnishment, levy, renewal) with the renewal date as a deadline; and
// drafts post-judgment discovery about the debtor's assets. Informational: what the rules list, not what to do.
//
//   caseData.judgment = { amount, costs (cents), enteredOn, against, rate (percent a year), rateSource,
//                         payments: [{ id, on, amount (cents), note }], steps: { [stepId]: "YYYY-MM-DD" } }
//
// The rules were entered from memory and are marked so. Pure logic, shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JudgmentCollection = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Jur = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);
  const Dates = () => (isNode ? require("./clerk-dates") : self.ClerkDates);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const money = c => `$${(Math.round(Number(c) || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cents = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

  // Each step: { id, title, text, cite, form? (a court-forms search word) }. renew: { years, cite }. rate: where it comes from.
  const GENERAL_STEPS = [
    { id: "lien", title: "Record the judgment as a lien", text: "Recording the judgment (often an abstract or certified copy) where property records are kept can make it a lien on the debtor's real estate there." },
    { id: "discovery", title: "Post-judgment discovery", text: "Questions and document requests about the debtor's income, accounts and property, to find what can be collected." },
    { id: "garnish", title: "Garnishment", text: "An order to a bank or employer holding the debtor's money to pay it toward the judgment, subject to exemptions." },
    { id: "levy", title: "Execution and levy", text: "A writ that lets the sheriff or marshal seize and sell non-exempt property." }
  ];
  const RULES = {
    GA: { rate: "Prime rate plus 3%, set when the judgment is entered (O.C.G.A. § 7-4-12)", renew: { years: 7, cite: "O.C.G.A. § 9-12-60", text: "A judgment goes dormant after seven years unless it is renewed or revived, or execution is recorded and enforced." },
      steps: [
        { id: "lien", title: "Record the writ of fieri facias (fi. fa.)", text: "The clerk issues the writ; recording it on the general execution docket makes the judgment a lien on the debtor's property in that county.", cite: "O.C.G.A. § 9-12-80 et seq.", form: "fieri facias" },
        { id: "discovery", title: "Post-judgment discovery", text: "Discovery in aid of the judgment uses the same tools as discovery before trial.", cite: "O.C.G.A. § 9-11-69" },
        { id: "garnish", title: "Garnishment", text: "Garnishment of accounts or wages, with the forms the statute sets out and the exemptions it allows.", cite: "O.C.G.A. § 18-4-1 et seq.", form: "garnishment" },
        { id: "levy", title: "Levy by the sheriff", text: "The sheriff can levy on non-exempt property under the fi. fa.", cite: "O.C.G.A. § 9-13-1 et seq." }] },
    FL: { rate: "The rate the Chief Financial Officer sets each quarter (Fla. Stat. § 55.03)", renew: { years: 10, cite: "Fla. Stat. § 55.10(2)", text: "A judgment lien on real property lasts 10 years and can be extended by re-recording." },
      steps: [
        { id: "lien", title: "Record a certified copy, and file a judgment lien certificate", text: "A certified copy recorded in a county is a lien on real property there; a certificate filed with the Department of State is a lien on personal property.", cite: "Fla. Stat. §§ 55.10, 55.202" },
        { id: "discovery", title: "Fact information sheet and discovery", text: "The debtor fills out a fact information sheet (Form 1.977), and discovery in aid of execution is allowed.", cite: "Fla. R. Civ. P. 1.560", form: "fact information" },
        { id: "garnish", title: "Garnishment", text: "Writs of garnishment for accounts and wages.", cite: "Fla. Stat. ch. 77", form: "garnishment" },
        { id: "levy", title: "Execution and levy", text: "A writ of execution delivered to the sheriff.", cite: "Fla. Stat. ch. 56" }] },
    TX: { rate: "Set by Tex. Fin. Code § 304.003 (based on the prime rate, between 5% and 15%)", renew: { years: 10, cite: "Tex. Civ. Prac. & Rem. Code § 34.001", text: "A judgment goes dormant if no writ of execution issues within 10 years." },
      steps: [
        { id: "lien", title: "Record an abstract of judgment", text: "Recording an abstract of judgment makes it a lien on the debtor's non-exempt real property in that county.", cite: "Tex. Prop. Code § 52.001" },
        { id: "discovery", title: "Post-judgment discovery", text: "Discovery to find the debtor's assets.", cite: "Tex. R. Civ. P. 621" },
        { id: "garnish", title: "Garnishment", text: "Garnishment of accounts (wages generally can't be garnished in Texas for ordinary debts).", cite: "Tex. Civ. Prac. & Rem. Code ch. 63" },
        { id: "levy", title: "Writ of execution", text: "A writ of execution for the constable or sheriff to levy on non-exempt property.", cite: "Tex. R. Civ. P. 621 et seq." }] },
    CA: { rate: "10% a year in most cases (Code Civ. Proc. § 685.010)", renew: { years: 10, cite: "Code Civ. Proc. § 683.020", text: "A money judgment can't be enforced after 10 years unless it is renewed first." },
      steps: [
        { id: "lien", title: "Record an abstract of judgment", text: "An abstract recorded with a county recorder creates a lien on the debtor's real property there.", cite: "Code Civ. Proc. § 674", form: "abstract" },
        { id: "discovery", title: "Debtor's examination and discovery", text: "An order for the debtor to appear and answer questions about assets, and written discovery.", cite: "Code Civ. Proc. § 708.110", form: "appear for examination" },
        { id: "garnish", title: "Wage garnishment", text: "An earnings withholding order through the levying officer.", cite: "Code Civ. Proc. § 706.010 et seq.", form: "earnings withholding" },
        { id: "levy", title: "Writ of execution", text: "A writ of execution for the levying officer to levy on bank accounts and property.", cite: "Code Civ. Proc. § 699.510", form: "writ of execution" }] },
    US: { rate: "The weekly average one-year Treasury yield for the week before judgment (28 U.S.C. § 1961)", renew: null,
      steps: [
        { id: "lien", title: "Record or register the judgment", text: "A federal judgment can be registered in other districts, and is recorded as a lien under the law of the state where property is.", cite: "28 U.S.C. § 1963; Fed. R. Civ. P. 69" },
        { id: "discovery", title: "Discovery in aid of judgment", text: "Discovery from the debtor or others, under the federal rules or the state's.", cite: "Fed. R. Civ. P. 69(a)(2)" },
        { id: "garnish", title: "Garnishment", text: "Follows the procedure of the state where the court sits.", cite: "Fed. R. Civ. P. 69(a)(1)" },
        { id: "levy", title: "Writ of execution", text: "Issued by the clerk; enforced by the U.S. Marshal under the state's procedure.", cite: "Fed. R. Civ. P. 69(a)(1)" }] }
  };
  function rulesFor(caseData) {
    let id = "";
    try { id = str(Jur().forCase(caseData).id); } catch { id = ""; }
    const r = RULES[id];
    return r ? { id, known: true, ...r } : { id, known: false, rate: "Your state's post-judgment interest statute", renew: null, steps: GENERAL_STEPS };
  }

  function state(caseData) {
    const j = caseData.judgment && typeof caseData.judgment === "object" ? caseData.judgment : (caseData.judgment = {});
    if (!Array.isArray(j.payments)) j.payments = [];
    if (!j.steps || typeof j.steps !== "object") j.steps = {};
    if (!j.enteredOn && caseData.appeal && ISO.test(str(caseData.appeal.judgmentOn))) j.enteredOn = caseData.appeal.judgmentOn;
    return j;
  }
  function set(caseData, fields) {
    const j = state(caseData);
    if ("amount" in fields) j.amount = cents(fields.amount);
    if ("costs" in fields) j.costs = cents(fields.costs);
    if ("enteredOn" in fields) j.enteredOn = ISO.test(str(fields.enteredOn)) ? str(fields.enteredOn) : "";
    if ("against" in fields) j.against = str(fields.against).slice(0, 200);
    if ("rate" in fields) { const r = Number(fields.rate); j.rate = Number.isFinite(r) && r >= 0 && r < 100 ? r : 0; }
    if ("rateSource" in fields) j.rateSource = str(fields.rateSource).slice(0, 300);
    return j;
  }
  function addPayment(caseData, { on, amount, note = "" }) {
    const j = state(caseData);
    if (!ISO.test(str(on))) return { error: "Give the date the payment came in." };
    const c = cents(amount);
    if (!(c > 0)) return { error: "Give the amount received." };
    const p = { id: `pay-${Date.now().toString(36)}-${j.payments.length}`, on: str(on), amount: c, note: str(note).slice(0, 200) };
    j.payments.push(p);
    j.payments.sort((a, b) => a.on.localeCompare(b.on));
    return { payment: p };
  }
  function removePayment(caseData, id) { const j = state(caseData); j.payments = j.payments.filter(p => p.id !== id); }

  /**
   * The balance today: simple interest on the unpaid principal at the rate entered, each payment applied to the
   * interest owed first and then to principal. { principal, interest, paid, balance, perDay, rows }
   */
  function balance(caseData, { today } = {}) {
    const j = state(caseData);
    const start = j.enteredOn;
    let principal = (Number(j.amount) || 0) + (Number(j.costs) || 0);
    const rate = Number(j.rate) || 0;
    let owedInterest = 0, totalInterest = 0, paid = 0, at = start;
    const rows = [];
    const accrue = (to) => {
      if (!start || !ISO.test(to) || !at || to <= at || !rate) { if (ISO.test(to) && (!at || to > at)) at = to; return 0; }
      const i = Math.round(principal * (rate / 100) * daysBetween(at, to) / 365);
      owedInterest += i; totalInterest += i; at = to; return i;
    };
    j.payments.forEach(p => {
      const i = accrue(p.on);
      const toInterest = Math.min(p.amount, owedInterest);
      owedInterest -= toInterest;
      const toPrincipal = Math.min(p.amount - toInterest, principal);
      principal -= toPrincipal;
      paid += p.amount;
      rows.push({ on: p.on, amount: p.amount, note: p.note, interestSince: i, toInterest, toPrincipal, balance: principal + owedInterest, id: p.id });
    });
    const end = ISO.test(str(today)) ? today : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    accrue(end);
    return { principal, interest: totalInterest, owedInterest, paid, balance: principal + owedInterest,
      perDay: rate ? Math.round(principal * (rate / 100) / 365) : 0, rows, asOf: end, overpaid: paid > ((Number(j.amount) || 0) + (Number(j.costs) || 0) + totalInterest) };
  }

  /** The steps with what's been marked done, and the renewal date */
  function steps(caseData) {
    const j = state(caseData);
    const r = rulesFor(caseData);
    const list = r.steps.map(s => ({ ...s, done: str(j.steps[s.id]) }));
    let renewal = null;
    if (r.renew && ISO.test(str(j.enteredOn))) {
      const D = Dates();
      const due = D.addMonths(j.enteredOn, r.renew.years * 12);
      renewal = { due, years: r.renew.years, cite: r.renew.cite, text: r.renew.text, done: str(j.steps.renew) };
    }
    return { rules: r, steps: list, renewal };
  }
  function markStep(caseData, id, on) { const j = state(caseData); if (ISO.test(str(on))) j.steps[id] = str(on); else delete j.steps[id]; return j; }

  /** Renewal as a deadline (Deadlines lists it from a year ahead) */
  function deadlineEntries(caseData) {
    if (!caseData.judgment) return [];
    const s = steps(caseData);
    if (!s.renewal) return [];
    return [{ id: "judgment-renewal", type: "court", kind: "judgment", title: "Renew the judgment before it lapses", due: s.renewal.due, rule: s.renewal.cite,
      servedOn: caseData.judgment.enteredOn, method: "", count: 1, done: !!s.renewal.done,
      steps: [s.renewal.text, `Counted ${s.renewal.years} years from entry; check ${s.renewal.cite} for the exact steps and timing. Entered from memory.`] }];
  }

  const ASSET_INTERROGATORIES = [
    "State your full name, every other name you have used, your date of birth, and your current home address and how long you have lived there.",
    "Identify every employer or other source of income you have had since the judgment was entered, with the address, your position, and your gross and net pay and how often you are paid.",
    "Identify every bank, credit union, brokerage, payment app (such as PayPal, Venmo or Cash App) or other account in your name, held jointly, or that you can withdraw from, with the institution, the last four digits of the account number and the current balance.",
    "Identify all real property you own or have an interest in, anywhere, with its address, how title is held, and any mortgage or lien on it.",
    "Identify every motor vehicle, boat, trailer or other titled property you own or use, with the year, make, model, title holder and any lien.",
    "Identify every business in which you hold an ownership interest, office or position, with its name, address and your share.",
    "Identify any money or property owed to you by anyone, including refunds, settlements, lawsuits, loans or inheritances.",
    "Identify every transfer of money or property worth more than $500 that you made to anyone, other than for ordinary living expenses, since this lawsuit was filed.",
    "Identify any safe deposit box, storage unit or other place where you keep property, and what is kept there.",
    "State which of your property you claim is exempt from collection, and the legal basis for each exemption."
  ];
  const ASSET_REQUESTS = [
    "Your federal and state income tax returns, with all schedules and W-2 and 1099 forms, for the last two years.",
    "Statements for every account identified in your interrogatory answers for the last twelve months.",
    "Your pay stubs or other records of income for the last six months.",
    "Deeds, titles, registrations and loan statements for any real property or vehicle you own or use.",
    "Documents showing any transfer of money or property worth more than $500 since this lawsuit was filed.",
    "Any financial statement, loan application or credit application you have submitted in the last two years."
  ];

  /** A draft of post-judgment interrogatories and document requests to the debtor */
  function discoveryHtml(caseData, { requester = "" } = {}) {
    const j = state(caseData);
    const info = caseData.caseInfo || {};
    const debtor = j.against || "Judgment Debtor";
    return `<p style="text-align:center">${esc(info.court || "[Court]")}</p>
      <p style="text-align:center">${esc(info.plaintiff || "")}, Plaintiff,<br>v.<br>${esc(info.defendant || "")}, Defendant.${info.caseNumber ? `<br>Case No. ${esc(info.caseNumber)}` : ""}</p>
      <h1 style="text-align:center">Post-Judgment Interrogatories and Requests for Production to ${esc(debtor)}</h1>
      <p>Judgment was entered against ${esc(debtor)}${j.enteredOn ? ` on ${esc(j.enteredOn)}` : ""}${j.amount ? ` in the amount of ${money(j.amount)}` : ""}. In aid of the judgment, ${esc(debtor)} is asked to answer the following interrogatories under oath and produce the following documents within the time the rules allow.</p>
      <h2>Interrogatories</h2><ol>${ASSET_INTERROGATORIES.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
      <h2>Requests for Production</h2><ol>${ASSET_REQUESTS.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
      <p>${esc(requester || "____________________")}</p>
      <p style="font-size:9pt;color:#555">Check your court's rules for how post-judgment discovery is served and how many questions are allowed; some courts have their own forms.</p>`;
  }

  return { RULES, GENERAL_STEPS, rulesFor, state, set, addPayment, removePayment, balance, steps, markStep, deadlineEntries, ASSET_INTERROGATORIES, ASSET_REQUESTS, discoveryHtml, money, cents };
});
