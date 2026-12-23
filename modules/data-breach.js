// Data breach notice (#938). A company says your data was exposed. This keeps each breach (company, dates, what data,
// free monitoring and its enroll-by date, settlement claim, opt-out and objection dates), the steps to take for that
// kind of data with the date each was done, and a log of harm and time spent, since settlements often pay for
// documented losses and hours. Drafts a letter asking the company for details and a summary of losses for a claim.
//
//   caseData.dataBreach = { breaches: [{ id, company, breachOn, noticeOn, data: [keys], enrollBy, enrolledOn, claimBy,
//     optOutBy, objectBy }], steps: { key: YYYY-MM-DD }, harm: [{ id, date, what, amount (cents), hours, breachId }] }
//
// Pure logic with no DOM code, shared by the browser (window.DataBreach) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DataBreach = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const hrs = v => { const n = Number(str(v)); return Number.isFinite(n) && n > 0 ? Math.round(n * 4) / 4 : 0; };

  /** Kinds of data a notice can name */
  const DATA = {
    ssn: "Social Security number", dob: "Date of birth", license: "Driver's license or ID number", card: "Credit or debit card",
    bank: "Bank account number", health: "Health or insurance information", login: "Username and password", contact: "Name, email, phone or address"
  };
  /** What to do, and which kinds of data call for it */
  const STEPS = {
    freeze: { label: "Freeze your credit at Equifax, Experian and TransUnion (free; lift it when you apply for credit)", for: ["ssn", "dob", "license", "bank"] },
    alert: { label: "Place a fraud alert with one bureau (it tells the other two; lasts a year)", for: ["ssn"] },
    ippin: { label: "Get an IRS Identity Protection PIN so no one else can file a tax return in your name", for: ["ssn"] },
    reports: { label: "Check your credit reports at AnnualCreditReport.com for accounts you don't recognize", for: ["ssn", "dob", "license", "bank", "card"] },
    card: { label: "Ask the card issuer for a new card number and watch the statements", for: ["card"] },
    bank: { label: "Tell the bank, watch the account, and ask whether to change the account number", for: ["bank"] },
    passwords: { label: "Change the password there and anywhere you used the same one", for: ["login"] },
    twoStep: { label: "Turn on two-step sign-in for email, banking and that account", for: ["login"] },
    eob: { label: "Read each explanation of benefits from your insurer for care you didn't get", for: ["health"] },
    dmv: { label: "Ask the DMV whether to flag or replace your license number", for: ["license"] },
    phishing: { label: "Expect scam calls, texts and emails that mention the breach; don't click links or give codes", for: ["contact", "login", "ssn", "card", "bank", "health", "dob", "license"] }
  };
  const BDATES = ["breachOn", "noticeOn", "enrollBy", "enrolledOn", "claimBy", "optOutBy", "objectBy"];

  function read(caseData) {
    const t = caseData && caseData.dataBreach && typeof caseData.dataBreach === "object" ? caseData.dataBreach : {};
    const st = t.steps && typeof t.steps === "object" ? t.steps : {};
    const breaches = (Array.isArray(t.breaches) ? t.breaches : []).filter(b => b && str(b.id) && str(b.company)).map(b => {
      const o = { id: str(b.id), company: str(b.company), data: (Array.isArray(b.data) ? b.data : []).filter((k, i, a) => DATA[k] && a.indexOf(k) === i) };
      BDATES.forEach(k => { o[k] = date(b[k]); });
      return o;
    });
    return {
      breaches,
      steps: Object.fromEntries(Object.keys(STEPS).filter(k => ISO.test(str(st[k]))).map(k => [k, str(st[k])])),
      harm: (Array.isArray(t.harm) ? t.harm : []).filter(h => h && str(h.id) && str(h.what)).map(h => ({ id: str(h.id), date: date(h.date), what: str(h.what), amount: cents(h.amount), hours: hrs(h.hours), breachId: str(h.breachId) }))
        .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"))
    };
  }
  const save = (caseData, t) => { caseData.dataBreach = t; return t; };
  const checkDates = f => { for (const k of BDATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`; return ""; };
  const checkData = d => (Array.isArray(d) ? d.find(k => !DATA[k]) : undefined);

  function addBreach(caseData, f = {}) {
    if (!str(f.company)) return { error: "Which company had the breach?" };
    const bad = checkDates(f); if (bad) return { error: bad };
    if (f.data != null && !Array.isArray(f.data)) return { error: "data is a list." };
    const wrong = checkData(f.data); if (wrong) return { error: `data is from ${Object.keys(DATA).join(", ")} (not ${wrong}).` };
    const t = read(caseData), b = { id: id(), company: str(f.company), data: (f.data || []).filter((k, i, a) => a.indexOf(k) === i) };
    BDATES.forEach(k => { b[k] = str(f[k]); });
    t.breaches.push(b); save(caseData, t);
    return { breach: b };
  }
  function updateBreach(caseData, bid, f = {}) {
    const t = read(caseData), b = t.breaches.find(x => x.id === bid);
    if (!b) return { error: `No breach ${bid}.` };
    const bad = checkDates(f); if (bad) return { error: bad };
    if ("company" in f) { if (!str(f.company)) return { error: "A breach needs the company's name." }; b.company = str(f.company); }
    if ("data" in f) { if (!Array.isArray(f.data)) return { error: "data is a list." }; const wrong = checkData(f.data); if (wrong) return { error: `data is from ${Object.keys(DATA).join(", ")} (not ${wrong}).` }; b.data = f.data.filter((k, i, a) => a.indexOf(k) === i); }
    BDATES.forEach(k => { if (k in f) b[k] = str(f[k]); });
    save(caseData, t);
    return { breach: b };
  }
  function removeBreach(caseData, bid) {
    const t = read(caseData), n = t.breaches.length;
    t.breaches = t.breaches.filter(b => b.id !== bid);
    if (t.breaches.length === n) return { error: `No breach ${bid}.` };
    t.harm.forEach(h => { if (h.breachId === bid) h.breachId = ""; });
    save(caseData, t);
    return { removed: bid };
  }

  /** The steps the breaches call for, in order, each with the date it was done */
  function stepsFor(caseData) {
    const t = read(caseData), have = new Set(t.breaches.flatMap(b => b.data));
    return Object.entries(STEPS).filter(([, s]) => s.for.some(k => have.has(k))).map(([key, s]) => ({ key, label: s.label, doneOn: t.steps[key] || "" }));
  }
  function setStep(caseData, key, on) {
    if (!STEPS[key]) return { error: `step is one of ${Object.keys(STEPS).join(", ")}.` };
    if (str(on) && !ISO.test(str(on))) return { error: "Give the date as YYYY-MM-DD." };
    const t = read(caseData);
    if (str(on)) t.steps[key] = str(on); else delete t.steps[key];
    save(caseData, t);
    return { steps: t.steps };
  }

  function addHarm(caseData, f = {}) {
    if (!str(f.what)) return { error: "What happened, or what did you spend time on?" };
    if (str(f.date) && !ISO.test(str(f.date))) return { error: "date should be YYYY-MM-DD." };
    const t = read(caseData);
    if (str(f.breachId) && !t.breaches.some(b => b.id === str(f.breachId))) return { error: `No breach ${f.breachId}.` };
    const h = { id: id(), date: str(f.date), what: str(f.what), amount: cents(f.amount), hours: hrs(f.hours), breachId: str(f.breachId) };
    t.harm.push(h); save(caseData, t);
    return { harm: h };
  }
  function removeHarm(caseData, hid) {
    const t = read(caseData), n = t.harm.length;
    t.harm = t.harm.filter(h => h.id !== hid);
    if (t.harm.length === n) return { error: `No entry ${hid}.` };
    save(caseData, t);
    return { removed: hid };
  }
  function totals(caseData, breachId = "") {
    const h = read(caseData).harm.filter(x => !breachId || !x.breachId || x.breachId === breachId);
    return { losses: h.reduce((s, x) => s + x.amount, 0), hours: h.reduce((s, x) => s + x.hours, 0), entries: h.length };
  }

  /** Dates that matter for each breach, soonest first: { breachId, company, key, label, due } */
  function dates(caseData) {
    const L = { enrollBy: "Enroll in the free monitoring", claimBy: "File the settlement claim", optOutBy: "Opt out of the settlement (if you want to sue on your own)", objectBy: "Object to the settlement" };
    const out = [];
    read(caseData).breaches.forEach(b => Object.keys(L).forEach(k => {
      if (!b[k] || (k === "enrollBy" && b.enrolledOn)) return;
      out.push({ breachId: b.id, company: b.company, key: k, label: L[k], due: b[k] });
    }));
    return out.sort((a, b) => a.due.localeCompare(b.due));
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), out = [];
    if (!t.breaches.length) out.push("Add the breach from the notice: the company, the dates and what data it names.");
    t.breaches.filter(b => !b.data.length).forEach(b => out.push(`${b.company}: tick what data the notice says was exposed, to see the steps for it.`));
    const todo = stepsFor(caseData).filter(s => !s.doneOn);
    if (todo.length) out.push(`Steps not done yet: ${todo.length}.${t.breaches.some(b => b.data.includes("ssn")) ? " The credit freeze and the IRS PIN do the most for a Social Security number." : ""}`);
    dates(caseData).forEach(d => { if (d.due < today) out.push(`${d.company}: the date to ${d.label.toLowerCase()} (${d.due}) has passed.`); });
    t.breaches.filter(b => b.enrollBy && !b.enrolledOn).forEach(b => out.push(`${b.company} offered free monitoring. Enrolling doesn't usually give up your right to claim in a settlement, but read the terms.`));
    if (t.breaches.some(b => b.claimBy || b.optOutBy)) out.push("Settlements often pay for documented losses and time spent. Keep receipts and log your hours with dates. Open Class action settlements to track the claim.");
    if (t.harm.some(h => h.amount)) out.push("For fraud charges or accounts in your name, file at IdentityTheft.gov and dispute with the bank or bureau. Open Identity theft or Credit report errors.");
    out.push("The company's notice and the letters it sends are evidence; keep them with the case.");
    out.push("Information, not legal advice.");
    return out;
  }

  const p = s => `<p>${s}</p>`;
  const sign = name => p(`${esc(name) || "[your name]"}`);
  function requestHtml(caseData, bid, { name = "" } = {}) {
    const t = read(caseData), b = t.breaches.find(x => x.id === bid) || t.breaches[0] || { company: "", data: [] };
    return p(`To: ${esc(b.company) || "[company]"}, privacy or data breach response office`)
      + p(`Re: The data breach${b.noticeOn ? ` described in your notice dated ${longDate(b.noticeOn)}` : ""}`)
      + p("Please tell me in writing:")
      + "<ol>" + ["Exactly what information about me was exposed, and when.", "When you found out, and how it happened.", "Whether my information has been found for sale or misused.", "What free credit monitoring or identity protection you offer, for how long, and how to enroll.", "Who to contact about losses caused by the breach."].map(x => `<li>${x}</li>`).join("") + "</ol>"
      + (b.data.length ? p(`Your notice says this was exposed: ${b.data.map(k => DATA[k].toLowerCase()).join(", ")}.`) : "")
      + p("Please keep all records about the breach and my information.") + sign(name);
  }
  function harmHtml(caseData, bid = "", { name = "" } = {}) {
    const t = read(caseData), b = t.breaches.find(x => x.id === bid);
    const rows = t.harm.filter(h => !bid || !h.breachId || h.breachId === bid), T = totals(caseData, bid);
    return p(`Losses and time spent${b ? ` from the ${esc(b.company)} data breach` : " from the data breach"}`)
      + (rows.length ? `<table border="1" cellpadding="4" style="border-collapse: collapse; width: 100%;"><tr><th>Date</th><th>What happened</th><th>Cost</th><th>Hours</th></tr>${rows.map(h => `<tr><td>${esc(h.date)}</td><td>${esc(h.what)}</td><td>${h.amount ? money(h.amount) : ""}</td><td>${h.hours || ""}</td></tr>`).join("")}<tr><td></td><td><strong>Total</strong></td><td><strong>${money(T.losses)}</strong></td><td><strong>${T.hours}</strong></td></tr></table>` : p("[Each loss and the time spent, with dates]"))
      + p("Receipts, statements and the notice are attached.") + sign(name);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    if (!caseData || !caseData.dataBreach) return [];
    return dates(caseData).map(d => ({ id: `dbn-${d.key}-${d.breachId}`, type: "deadline", kind: "data-breach", title: `${d.label}: ${d.company}`, due: d.due, rule: d.key === "enrollBy" ? "The enroll-by date in the breach notice" : "The date in the settlement notice", steps: [d.key === "claimBy" ? "Attach the losses and time log." : "Read the notice for how to do it."], servedOn: "", method: "", count: 1, done: false }));
  }

  return { DATA, STEPS, read, addBreach, updateBreach, removeBreach, stepsFor, setStep, addHarm, removeHarm, totals, dates, warnings, requestHtml, harmHtml, deadlineEntries, money };
});
