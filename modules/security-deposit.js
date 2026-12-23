// Security deposit (#784): get it back, or contest the deductions. The deposit, move-out and forwarding address, the
// state's deadline for the landlord to return it or send an itemized list, each deduction (wear and tear is not
// chargeable), what is owed back, and the penalty some states allow when the landlord misses the deadline or keeps it
// in bad faith. Drafts a demand letter and a statement of the claim; the amount goes to Damages. Kept as:
//
//   caseData.securityDeposit = { landlord, state, amount, returned, movedOutOn, forwardingSentOn, listReceivedOn,
//                                demandSentOn, damagesLineId, deductions: [{ id, what, amount, kind, disputed, cite }] }
//   amounts in cents.
//
// Pure logic with no DOM code, shared by the browser (window.SecurityDeposit) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SecurityDeposit = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const money = c => `$${(Math.abs(Math.round(Number(c) || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  function cents(v) {
    if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
    const m = /\d[\d,]*(?:\.\d+)?|\.\d+/.exec(str(v).replace(/\s/g, ""));
    return m ? Math.round(Number(m[0].replace(/,/g, "")) * 100) : null;
  }

  // Days after the tenant moves out (and, where noted, gives a forwarding address) and what the statute says about a miss.
  const STATES = {
    GA: { days: 30, law: "O.C.G.A. §§ 44-7-34, 44-7-35", note: "A landlord who doesn't send the itemized list in time loses the right to keep any of it; a willful failure may allow three times the amount withheld plus attorney's fees." },
    FL: { days: 15, listDays: 30, law: "Fla. Stat. § 83.49", note: "With no claim, return it within 15 days. To keep any, the landlord must send a written notice by certified mail within 30 days; you then have 15 days to object in writing. A late notice loses the right to keep it." },
    AL: { days: 60, law: "Ala. Code § 35-9A-201", note: "A landlord who misses the 60 days may owe double the deposit." },
    SC: { days: 30, law: "S.C. Code § 27-40-410", note: "A willful failure may allow three times the amount wrongfully withheld plus attorney's fees." },
    CA: { days: 21, law: "Cal. Civ. Code § 1950.5", note: "A bad-faith withholding may allow a penalty of up to twice the deposit on top of what's owed." },
    NC: { days: 30, law: "N.C. Gen. Stat. §§ 42-51, 42-52", note: "Up to 60 days if the final repair cost isn't known yet, with an interim list in 30. A willful failure may allow attorney's fees." },
    VA: { days: 45, law: "Va. Code § 55.1-1226", note: "A landlord who doesn't comply may owe actual damages and reasonable attorney's fees." },
    TX: { days: 30, law: "Tex. Prop. Code §§ 92.103–92.109", forwarding: true, note: "The 30 days run once you give a forwarding address in writing. Bad faith may allow $100 plus three times the amount wrongfully withheld and attorney's fees; missing the deadline is presumed bad faith." }
  };
  const KINDS = { damage: "Damage beyond normal wear", wear: "Normal wear and tear", cleaning: "Cleaning", rent: "Unpaid rent or fees", other: "Other" };

  function state(caseData) {
    const s = caseData.securityDeposit && typeof caseData.securityDeposit === "object" && !Array.isArray(caseData.securityDeposit) ? caseData.securityDeposit : {};
    if (!Array.isArray(s.deductions)) s.deductions = [];
    caseData.securityDeposit = s;
    return s;
  }
  const read = caseData => { const s = (caseData && caseData.securityDeposit) || {}; return { ...s, deductions: Array.isArray(s.deductions) ? s.deductions : [] }; };
  const stateOf = (caseData, s) => str(s.state || (caseData.caseInfo && caseData.caseInfo.jurisdiction)).toUpperCase();

  function set(caseData, fields = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const s = state(caseData);
    if ("landlord" in fields) s.landlord = str(fields.landlord).slice(0, 200);
    if ("state" in fields) s.state = str(fields.state).toUpperCase().slice(0, 4);
    for (const k of ["amount", "returned"]) {
      if (!(k in fields)) continue;
      const c = str(fields[k]) ? cents(fields[k]) : 0;
      if (c == null) return { error: `${k === "amount" ? "The deposit" : "What was returned"} should be an amount like 1200.` };
      s[k] = c;
    }
    for (const k of ["movedOutOn", "forwardingSentOn", "listReceivedOn", "demandSentOn"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (v && !ISO.test(v)) return { error: `${k} must be a date (YYYY-MM-DD).` };
      s[k] = v;
    }
    return { state: s };
  }

  function addDeduction(caseData, { what, amount, kind = "other", disputed = true, cite = "" } = {}) {
    if (!str(what)) return { error: "What did they charge for?" };
    const c = cents(amount);
    if (!c) return { error: "How much did they take out for it?" };
    if (!(kind in KINDS)) return { error: `Kind is one of ${Object.keys(KINDS).join(", ")}.` };
    const s = state(caseData);
    const id = `D${s.deductions.reduce((m, d) => Math.max(m, Number(String(d.id).slice(1)) || 0), 0) + 1}`;
    const d = { id, what: str(what).slice(0, 300), amount: c, kind, disputed: kind === "wear" ? true : disputed !== false && disputed !== "false", cite: str(cite).slice(0, 80) };
    s.deductions.push(d);
    return { deduction: d };
  }
  function updateDeduction(caseData, id, fields = {}) {
    const d = state(caseData).deductions.find(x => x.id === id);
    if (!d) return { error: `No deduction ${id}.` };
    if ("kind" in fields) { if (!(fields.kind in KINDS)) return { error: "Unknown kind." }; d.kind = fields.kind; if (d.kind === "wear") d.disputed = true; }
    if ("disputed" in fields) d.disputed = !!fields.disputed && fields.disputed !== "false";
    if ("cite" in fields) d.cite = str(fields.cite).slice(0, 80);
    return { deduction: d };
  }
  function removeDeduction(caseData, id) {
    const s = state(caseData), n = s.deductions.length;
    s.deductions = s.deductions.filter(d => d.id !== id);
    return s.deductions.length < n;
  }

  /** The landlord's deadline: { dueOn, startsOn, rule, waitingForAddress } */
  function deadline(caseData) {
    const s = read(caseData), st = stateOf(caseData, s), row = STATES[st];
    if (!row) return { dueOn: "", rule: null, state: st };
    const start = row.forwarding ? s.forwardingSentOn : s.movedOutOn;
    const anyDeductions = s.deductions.length > 0;
    const days = row.listDays && anyDeductions ? row.listDays : row.days;
    return { state: st, rule: row, days, startsOn: start || "", dueOn: ISO.test(str(start)) ? addDays(start, days) : "", waitingForAddress: !!row.forwarding && !s.forwardingSentOn };
  }

  /** { deposit, returned, withheld, disputed, undisputed, late, claim } in cents */
  function totals(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), d = deadline(caseData);
    const deposit = Number(s.amount) || 0, returned = Number(s.returned) || 0, withheld = Math.max(0, deposit - returned);
    const disputed = s.deductions.filter(x => x.disputed).reduce((t, x) => t + x.amount, 0);
    const undisputed = s.deductions.filter(x => !x.disputed).reduce((t, x) => t + x.amount, 0);
    const heardBy = s.listReceivedOn;
    const late = !!d.dueOn && (heardBy ? heardBy > d.dueOn : today > d.dueOn);
    const unexplained = Math.max(0, withheld - disputed - undisputed);
    const claim = late && ["GA", "FL"].includes(d.state) ? withheld : Math.min(withheld, disputed + unexplained);
    return { deposit, returned, withheld, disputed, undisputed, unexplained, late, claim };
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), d = deadline(caseData), t = totals(caseData, { today }), out = [];
    if (!d.rule) out.push(`${d.state ? `No rule stored for ${d.state}` : "Choose the state"}: look up your state's deadline for returning a deposit.`);
    if (d.waitingForAddress) out.push("In Texas the landlord's 30 days don't start until you give a forwarding address in writing. Send it and keep a copy.");
    if (!s.movedOutOn && d.rule && !d.rule.forwarding) out.push("Enter the day you moved out and returned the keys.");
    if (d.dueOn && !s.listReceivedOn && !t.late) out.push(`The landlord has until ${longDate(d.dueOn)} to return the deposit or send an itemized list (${d.rule.law}).`);
    if (t.late) out.push(`The landlord ${s.listReceivedOn ? `sent the list on ${longDate(s.listReceivedOn)}, after` : "hasn't returned it or sent a list by"} the ${longDate(d.dueOn)} deadline. ${d.rule.note}`);
    else if (d.rule) out.push(d.rule.note);
    const wear = s.deductions.filter(x => x.kind === "wear");
    if (wear.length) out.push(`${wear.length} charge${wear.length === 1 ? " is" : "s are"} for normal wear and tear (faded paint, light carpet wear, small nail holes), which landlords generally can't charge for.`);
    if (t.unexplained) out.push(`${money(t.unexplained)} was kept with no deduction listed for it.`);
    if (s.deductions.length && !s.deductions.some(x => x.cite)) out.push("Link move-in and move-out photos, the move-in checklist and the lease to each charge you dispute.");
    if (t.claim && !s.demandSentOn) out.push("Send a demand letter first; it often gets the deposit back, and it shows the judge you tried.");
    return out;
  }

  function deductionsTable(caseData) {
    const s = read(caseData), cell = "border: 1px solid #000; padding: 3px 6px;";
    if (!s.deductions.length) return "";
    return `<table style="width: 100%; border-collapse: collapse; font-size: 11pt;"><tr><th style="${cell}">Charge</th><th style="${cell}">Amount</th><th style="${cell}">Why it shouldn't be charged</th></tr>${s.deductions.filter(x => x.disputed).map(x => `<tr><td style="${cell}">${esc(x.what)}${x.cite ? ` (${esc(x.cite)})` : ""}</td><td style="${cell} text-align: right;">${money(x.amount)}</td><td style="${cell}">${x.kind === "wear" ? "Normal wear and tear" : x.kind === "cleaning" ? "Left in the condition received, apart from normal wear" : "Disputed"}</td></tr>`).join("")}</table>`;
  }

  function demandHtml(caseData, { name = "", today = todayIso() } = {}) {
    const s = read(caseData), d = deadline(caseData), t = totals(caseData, { today });
    const p = x => `<p>${x}</p>`;
    return [
      p(esc(longDate(today))), p(`To: ${esc(s.landlord || "[landlord]")}`), p("<strong>Re: Return of my security deposit</strong>"),
      p(`I paid a security deposit of ${money(t.deposit)}${s.movedOutOn ? ` and moved out on ${esc(longDate(s.movedOutOn))}` : ""}.${s.forwardingSentOn ? ` I gave my forwarding address in writing on ${esc(longDate(s.forwardingSentOn))}.` : ""} ${t.returned ? `You returned ${money(t.returned)} and kept ${money(t.withheld)}.` : `You have not returned any of it.`}`),
      t.late ? p(`${d.rule ? `Under ${esc(d.rule.law)}, the` : "The"} deposit or an itemized list was due by ${esc(longDate(d.dueOn))}, and ${s.listReceivedOn ? "the list came late" : "I have received neither"}.`) : "",
      deductionsTable(caseData),
      p(`Please return ${money(t.claim)} within 14 days of this letter. If I don't receive it, I intend to file a claim in small claims court${d.rule ? `, where I may ask for any additional amount ${esc(d.rule.law)} allows` : ""}.`),
      p(`Sincerely,<br><br>${esc(name || "[your name]")}`)
    ].join("");
  }

  function claimText(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), t = totals(caseData, { today }), d = deadline(caseData);
    return `I paid ${s.landlord || "the landlord"} a security deposit of ${money(t.deposit)}${s.movedOutOn ? ` and moved out on ${longDate(s.movedOutOn)}` : ""}. ${t.returned ? `Only ${money(t.returned)} was returned.` : "None of it was returned."} ${t.late ? `The landlord did not return it or send an itemized list of damages by ${longDate(d.dueOn)} as required${d.rule ? ` by ${d.rule.law}` : ""}. ` : ""}${t.disputed ? `The deductions I dispute (${money(t.disputed)}) were for normal wear and tear or conditions that existed when I moved in. ` : ""}I ask for ${money(t.claim)}${d.rule ? ", any additional amount allowed by law," : ""} and court costs.`;
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), d = deadline(caseData);
    if (!d.dueOn || s.listReceivedOn || (s.returned && s.returned >= s.amount)) return [];
    return [{ id: "deposit-return", type: "watch", kind: "deposit-return", title: "Landlord's deadline to return the security deposit", due: d.dueOn, rule: `${d.days} days (${d.rule.law})`, steps: ["If nothing arrives by then, send the demand letter.", "Keep the envelope and any list they send."], servedOn: d.startsOn, method: "", count: 1, done: false }];
  }

  return { STATES, KINDS, cents, money, state, read, set, addDeduction, updateDeduction, removeDeduction, deadline, totals, warnings, deductionsTable, demandHtml, claimText, deadlineEntries };
});
