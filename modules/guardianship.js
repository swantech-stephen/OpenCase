// Guardianship (#882). Someone asking a court to be guardian (or conservator) for an adult who can't make decisions,
// or for a minor; or the person facing a guardianship petition, or a relative responding to one. Keeps the person,
// why it's needed, the less restrictive options tried, the relatives who must get notice, the steps to appointment,
// and after appointment the inventory and annual report dates. Drafts a petition worksheet, a notice list, an
// inventory table and an annual report outline. Kept as:
//
//   caseData.guardianship = { role: ""|petitioner|respondent|relative, person, age: ""|adult|minor, relationship,
//     scope: ""|full|limited|property|person, why, petitionedOn, hearingOn, appointedOn, inventoryDays, inventoryOn,
//     lastReportOn, notes, tried: { poa, healthProxy, supported, representative, trust, other: true },
//     done: { <step id>: true },
//     relatives: [{ id, name, relation, address, noticedOn }],
//     assets: [{ id, what, value (cents), income (cents a month) }] }
//
// Pure logic with no DOM code, shared by the browser (window.Guardianship) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Guardianship = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addYears = (d, n) => { const [y, m, day] = d.split("-").map(Number); const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate(); return `${y + n}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`; };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const num = (v, d, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 && n <= max ? n : d; };

  // What some states say. Short summaries: read the statute and the probate court's forms.
  // inventory: days after appointment to file the inventory; report: what the yearly report is.
  const STATES = {
    GA: { court: "probate court", inventory: 60, cite: "O.C.G.A. §§ 29-4-10, 29-4-22, 29-5-30", report: "The guardian's personal status report within 60 days of appointment and every year after; a conservator files an inventory within two months and a return (accounting) every year", names: "guardian (the person) and conservator (property)" },
    CA: { court: "superior court (probate)", inventory: 90, cite: "Cal. Prob. Code §§ 1800-1801, 2610, 2620", report: "The conservator files an inventory and appraisal within 90 days and an accounting after one year, then at least every two years", names: "conservator of the person and conservator of the estate" },
    TX: { court: "probate or county court", inventory: 30, cite: "Tex. Est. Code §§ 1101.101, 1154.051, 1163.101", report: "An inventory within 30 days of qualifying, and an annual report on the person and an annual account for the estate", names: "guardian of the person and guardian of the estate" },
    FL: { court: "circuit court", inventory: 60, cite: "Fla. Stat. §§ 744.331, 744.362, 744.365, 744.367", report: "An initial report (with the inventory and care plan) within 60 days of the letters, then an annual report and accounting each year", names: "guardian of the person and guardian of the property" },
    NY: { court: "supreme court (Article 81) or surrogate's court (17-A)", inventory: 90, cite: "N.Y. Mental Hyg. Law §§ 81.02, 81.30, 81.31", report: "An initial report within 90 days of the commission, then an annual report by May 31", names: "guardian (Article 81), with powers the court limits to what's needed" },
    VA: { court: "circuit court", inventory: 120, cite: "Va. Code §§ 64.2-2001, 64.2-2020, 64.2-1305", report: "The guardian's annual report to social services; a conservator's inventory within four months and accountings to the commissioner of accounts", names: "guardian (the person) and conservator (property)" },
    NC: { court: "clerk of superior court", inventory: 90, cite: "N.C. Gen. Stat. §§ 35A-1112, 35A-1261, 35A-1264", report: "A general guardian's inventory within three months and an annual account; status reports for a guardian of the person as the clerk orders", names: "guardian of the person, guardian of the estate, or general guardian" },
    OH: { court: "probate court", inventory: 90, cite: "Ohio Rev. Code §§ 2111.02, 2111.14, 2111.49", report: "An inventory within three months, and a guardian's report and an account at least every two years (many courts ask yearly)", names: "guardian of the person, estate, or both" },
    PA: { court: "orphans' court", inventory: 90, cite: "20 Pa. C.S. §§ 5512.1, 5521", report: "An inventory within three months, and an annual report for the person and the estate", names: "guardian of the person and guardian of the estate (limited where it can be)" },
    IL: { court: "circuit court (probate)", inventory: 60, cite: "755 ILCS 5/11a-3, 11a-17, 14-1", report: "An inventory within 60 days, and an annual report and account", names: "guardian of the person and guardian of the estate" }
  };
  const ROLE = { petitioner: "I'm asking to be guardian", respondent: "Someone wants a guardian for me", relative: "A relative is facing a petition; I'm involved" };
  const AGE = { adult: "An adult", minor: "A minor (under 18)" };
  const SCOPE = { full: "Full (person and property)", limited: "Limited to certain decisions", person: "The person only (care, medical, where to live)", property: "Property only (money and bills)" };
  const TRIED = { poa: "Financial power of attorney", healthProxy: "Health care proxy or advance directive", supported: "Supported decision-making agreement", representative: "Representative payee (Social Security, VA)", trust: "A trust or joint account with limits", other: "Other help (in-home care, a care manager)" };
  const TEXT = ["person", "relationship", "why", "notes"];
  const DATES = ["petitionedOn", "hearingOn", "appointedOn", "inventoryOn", "lastReportOn"];

  const STEPS = [
    { id: "alternatives", text: "Look at less restrictive options first (power of attorney, health care proxy, supported decision-making, a representative payee)", when: t => t.role !== "respondent" },
    { id: "petition", text: "File the petition in the court that handles guardianships, with the filing fee or a fee waiver", when: t => t.role !== "respondent" },
    { id: "evaluation", text: "Physician's or evaluator's report (or the court's examining committee) on what the person can and can't do", when: t => t.age !== "minor" },
    { id: "notice", text: "Serve the person personally, and give notice to the relatives and others the law lists", when: t => t.role !== "respondent" },
    { id: "visitor", text: "Court visitor, guardian ad litem or attorney for the person meets with them", when: () => true },
    { id: "hearing", text: "Hearing: the person can attend, speak, have a lawyer and ask for a limited guardianship or another option", when: () => true },
    { id: "bond", text: "Bond, oath and the guardian's training, if the court requires them", when: t => t.role !== "respondent" },
    { id: "letters", text: "Letters of guardianship (the court's paper showing the guardian's authority)", when: t => t.role !== "respondent" },
    { id: "inventory", text: "Inventory of the person's property, filed by the deadline", when: t => t.role !== "respondent" && t.scope !== "person" },
    { id: "report", text: "Yearly report on the person's care and, for property, the accounting", when: t => t.role !== "respondent" },
    { id: "review", text: "Ask the court to review, limit or end the guardianship if things change (restoration of rights)", when: () => true }
  ];

  function read(caseData) {
    const t = caseData && caseData.guardianship && typeof caseData.guardianship === "object" ? caseData.guardianship : {};
    const out = { role: ROLE[t.role] ? t.role : "", age: AGE[t.age] ? t.age : "", scope: SCOPE[t.scope] ? t.scope : "", inventoryDays: num(t.inventoryDays, 0, 365),
      tried: t.tried && typeof t.tried === "object" ? Object.fromEntries(Object.keys(TRIED).filter(k => t.tried[k] === true).map(k => [k, true])) : {},
      done: t.done && typeof t.done === "object" ? Object.fromEntries(STEPS.filter(s => t.done[s.id] === true).map(s => [s.id, true])) : {},
      relatives: (Array.isArray(t.relatives) ? t.relatives : []).filter(x => x && typeof x === "object" && str(x.name)).map(x => ({ id: str(x.id), name: str(x.name), relation: str(x.relation), address: str(x.address), noticedOn: ISO.test(str(x.noticedOn)) ? str(x.noticedOn) : "" })),
      assets: (Array.isArray(t.assets) ? t.assets : []).filter(x => x && typeof x === "object" && str(x.what)).map(x => ({ id: str(x.id), what: str(x.what), value: cents(x.value), income: cents(x.income) })) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.guardianship = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    for (const [k, m] of [["role", ROLE], ["age", AGE], ["scope", SCOPE]]) if (k in f && str(f[k]) && !m[f[k]]) return { error: `${k} is one of: ${Object.keys(m).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    ["role", "age", "scope"].forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("inventoryDays" in f) t.inventoryDays = num(f.inventoryDays, 0, 365);
    save(caseData, t);
    return { record: t };
  }
  function toggle(caseData, group, key, on = true) {
    const list = group === "tried" ? Object.keys(TRIED) : group === "done" ? STEPS.map(s => s.id) : null;
    if (!list) return { error: "group is tried or done." };
    if (!list.includes(key)) return { error: `${group} is one of: ${list.join(", ")}.` };
    const t = read(caseData);
    if (on) t[group][key] = true; else delete t[group][key];
    save(caseData, t);
    return { [group]: key, on: !!on };
  }
  function addRelative(caseData, f = {}) {
    if (!str(f.name)) return { error: "Give the relative's name." };
    if (str(f.noticedOn) && !ISO.test(str(f.noticedOn))) return { error: "noticedOn should be YYYY-MM-DD." };
    const t = read(caseData), x = { id: id(), name: str(f.name).slice(0, 200), relation: str(f.relation).slice(0, 100), address: str(f.address).slice(0, 300), noticedOn: str(f.noticedOn) };
    t.relatives.push(x);
    save(caseData, t);
    return { relative: x };
  }
  function noticed(caseData, rid, on) {
    if (str(on) && !ISO.test(str(on))) return { error: "Date should be YYYY-MM-DD." };
    const t = read(caseData), x = t.relatives.find(r => r.id === rid);
    if (!x) return { error: `No relative ${rid}.` };
    x.noticedOn = str(on);
    save(caseData, t);
    return { relative: x };
  }
  /** value and income are in dollars */
  function addAsset(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what it is (for example, a checking account, the house, Social Security)." };
    const t = read(caseData), x = { id: id(), what: str(f.what).slice(0, 300), value: dollars(f.value), income: dollars(f.income) };
    t.assets.push(x);
    save(caseData, t);
    return { asset: x };
  }
  function remove(caseData, group, rid) {
    if (!["relatives", "assets"].includes(group)) return { error: "group is relatives or assets." };
    const t = read(caseData), n = t[group].length;
    t[group] = t[group].filter(x => x.id !== rid);
    if (t[group].length === n) return { error: `No ${group === "assets" ? "asset" : "relative"} ${rid}.` };
    save(caseData, t);
    return { removed: rid };
  }
  const totals = caseData => { const t = read(caseData); return { value: t.assets.reduce((s, x) => s + x.value, 0), income: t.assets.reduce((s, x) => s + x.income, 0) }; };

  function state(caseData) {
    const j = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() || "GA";
    return STATES[j] ? { id: j, ...STATES[j] } : null;
  }
  const inventoryDays = caseData => { const t = read(caseData), st = state(caseData); return t.inventoryDays || (st ? st.inventory : 90); };

  function dates(caseData) {
    const t = read(caseData), out = { hearingOn: t.hearingOn, inventoryDue: "", reportDue: "" };
    if (t.appointedOn && t.scope !== "person") out.inventoryDue = addDays(t.appointedOn, inventoryDays(caseData));
    if (t.appointedOn) {
      out.reportDue = addYears(t.lastReportOn || t.appointedOn, 1);
    }
    return out;
  }

  const steps = caseData => { const t = read(caseData); return STEPS.filter(s => s.when(t)).map(s => ({ id: s.id, text: s.text, done: !!t.done[s.id] })); };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), st = state(caseData), d = dates(caseData), out = [];
    out.push("If the person is in danger or being abused or exploited right now, call 911 or Adult Protective Services; courts can name a temporary (emergency) guardian quickly.");
    if (t.role === "respondent" || t.role === "relative") {
      out.push("The person facing guardianship has rights: to be served with the petition, to attend the hearing and speak, to a lawyer (many courts appoint one, sometimes free), to object, to ask for an independent evaluation, and to ask for a limited guardianship or a less restrictive option instead.");
      out.push("Name who you'd want as guardian if one is needed, and what you can still decide for yourself. Courts are to choose the least restrictive option that works.");
    }
    if (t.role === "petitioner" && Object.keys(t.tried).length === 0 && t.age !== "minor") out.push("Courts ask what less restrictive options were tried or considered (a power of attorney, health care proxy, supported decision-making, a representative payee). Write down why each won't work.");
    if (t.age === "minor") out.push("For a minor, guardianship is usually needed only when parents can't care for the child or for property the child receives (an inheritance or settlement). Parents' consent or notice matters.");
    if (st) out.push(`${st.id}: guardianships are in the ${st.court}; the roles are ${st.names}. ${st.report}. (${st.cite}; check the statute and the court's forms.)`);
    else out.push("Look up your state's guardianship (or conservatorship) law and the probate court's forms and filing rules.");
    const unnoticed = t.relatives.filter(r => !r.noticedOn).length;
    if (t.role === "petitioner" && unnoticed) out.push(`${unnoticed} relative${unnoticed === 1 ? " hasn't" : "s haven't"} been sent notice yet. The law lists who must get notice (usually the spouse, adult children, parents and others); missing one can delay the hearing.`);
    if (d.hearingOn && d.hearingOn >= today) out.push(`Hearing on ${d.hearingOn}${t.role === "petitioner" ? ": bring the evaluator's report, proof of notice, the list of options tried, and a care plan" : ": come, or ask the court how to attend by video; bring anyone who can speak to what you can do"}.`);
    if (d.inventoryDue && !t.inventoryOn) out.push(d.inventoryDue < today ? `The inventory was due ${d.inventoryDue}. File it as soon as you can and tell the court why it's late.` : `Inventory due ${d.inventoryDue} (${inventoryDays(caseData)} days after appointment).`);
    if (d.reportDue) out.push(d.reportDue < today ? `The yearly report was due ${d.reportDue}.` : `Next yearly report due ${d.reportDue}.`);
    if (t.role === "petitioner" && t.appointedOn) out.push("Keep the person's money separate from yours in an account titled as the court requires, keep every receipt, and don't pay yourself or family without court approval.");
    out.push("Probate court self-help centers, legal aid, and elder law or disability rights organizations can help. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const cell = (s, right) => `<td style="border: 1px solid #000; padding: 4px;${right ? " text-align: right;" : ""}">${s}</td>`;
  const table = (cols, rows) => `<table style="border-collapse: collapse; width: 100%; margin: 0 0 12pt;"><tbody><tr>${cols.map(c => `<th style="border: 1px solid #000; padding: 4px; text-align: left;">${c}</th>`).join("")}</tr>${rows.join("")}</tbody></table>`;

  function petitionHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), st = state(caseData), tried = Object.keys(t.tried).map(k => TRIED[k]);
    return p("<strong>Worksheet: petition for guardianship</strong>") +
      p(`Use the ${esc(st ? st.court : "probate court")}'s petition form. This gathers what it asks.`) +
      p(`<strong>Petitioner:</strong> ${esc(name || "[your name]")}${t.relationship ? `, ${esc(t.relationship)} of the person` : ""}. <strong>The person:</strong> ${esc(t.person || "[name]")}, ${t.age === "minor" ? "a minor" : "an adult"}.`) +
      p(`<strong>Guardianship asked for:</strong> ${esc(SCOPE[t.scope] || "[full, limited, person or property]")}.`) +
      p(`<strong>Why it's needed:</strong> ${esc(t.why || "[what the person can't do safely on their own, with examples and dates]")}`) +
      p(`<strong>Less restrictive options tried or considered:</strong> ${tried.length ? esc(tried.join("; ")) : "[power of attorney, health care proxy, supported decision-making, representative payee]"}. [Why each isn't enough.]`) +
      p(`<strong>Relatives and others to notify:</strong> ${t.relatives.length ? t.relatives.map(r => `${esc(r.name)}${r.relation ? ` (${esc(r.relation)})` : ""}`).join("; ") : "[spouse, adult children, parents, siblings]"}.`) +
      p(`<strong>Property and income (estimate):</strong> ${t.assets.length ? `${esc(money(totals(caseData).value))} in property and ${esc(money(totals(caseData).income))} a month in income` : "[accounts, home, benefits]"}.`) +
      p("<strong>Attach:</strong> the physician's or evaluator's report (if your state requires it with the petition), and any power of attorney or advance directive the person signed.");
  }

  function noticeHtml(caseData) {
    const t = read(caseData);
    const rows = t.relatives.map(r => `<tr>${cell(esc(r.name))}${cell(esc(r.relation))}${cell(esc(r.address) || "[address]")}${cell(r.noticedOn ? esc(longDate(r.noticedOn)) : "")}${cell("")}</tr>`);
    return p("<strong>Notice list: guardianship of " + esc(t.person || "[the person]") + "</strong>") +
      p("Everyone the law requires to get notice of the petition and hearing. The person must be served personally. Keep proof of each notice for the court.") +
      table(["Name", "Relation", "Address", "Notice sent", "How (mail, personal service)"], rows.length ? rows : [`<tr>${cell("[name]")}${cell("")}${cell("")}${cell("")}${cell("")}</tr>`]);
  }

  function inventoryHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), d = dates(caseData), sum = totals(caseData);
    const rows = t.assets.map(x => `<tr>${cell(esc(x.what))}${cell(x.value ? money(x.value) : "", true)}${cell(x.income ? money(x.income) : "", true)}</tr>`);
    rows.push(`<tr>${cell("<strong>Total</strong>")}${cell(`<strong>${money(sum.value)}</strong>`, true)}${cell(`<strong>${money(sum.income)}</strong>`, true)}</tr>`);
    return p(`<strong>Inventory: estate of ${esc(t.person || "[the person]")}</strong>`) +
      p(`Guardian: ${esc(name || "[name]")}. Appointed ${t.appointedOn ? esc(longDate(t.appointedOn)) : "[date]"}${d.inventoryDue ? `; due ${esc(longDate(d.inventoryDue))}` : ""}. Values as of the appointment date. Use the court's inventory form if it has one.`) +
      table(["Property or income source", "Value", "Monthly income"], rows) +
      p("Attach statements for each account, and the deed, title or appraisal for real estate and vehicles.");
  }

  function reportHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), d = dates(caseData);
    return p(`<strong>Outline: annual report on ${esc(t.person || "[the person]")}</strong>`) +
      p(`Guardian: ${esc(name || "[name]")}. Report period ending ${d.reportDue ? esc(longDate(d.reportDue)) : "[date]"}. Use the court's report form; this lists what it usually asks.`) +
      p("<strong>1. Where the person lives</strong> and any moves this year, with reasons.") +
      p("<strong>2. Health:</strong> doctors seen, hospital stays, medicines and changes in condition.") +
      p("<strong>3. Daily life:</strong> activities, visits with family and friends, and how often you saw the person.") +
      p("<strong>4. Decisions you made</strong> and what the person wanted.") +
      p("<strong>5. Is the guardianship still needed,</strong> or could it be limited or ended?") +
      (t.scope !== "person" ? p("<strong>6. Accounting:</strong> starting balance, income received, every payment with receipts, and the ending balance.") : "") +
      p("Sign and file it by the due date, and send copies to those the court lists.");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, type = "filing") => { if (due && due >= today) out.push({ id: eid, type, kind: "guardianship", title, due, rule, steps: [], servedOn: t.appointedOn || t.petitionedOn, method: "", count: 1, done: false }); };
    push("gdn-hearing", "Guardianship hearing", d.hearingOn, "Bring the evaluator's report, proof of notice and the care plan", "event");
    if (!t.inventoryOn) push("gdn-inventory", "Guardianship inventory due", d.inventoryDue, `${inventoryDays(caseData)} days after appointment`);
    push("gdn-report", "Guardian's yearly report due", d.reportDue, "Yearly from appointment");
    return out;
  }

  return { STATES, ROLE, AGE, SCOPE, TRIED, STEPS, read, set, toggle, addRelative, noticed, addAsset, remove, totals, state, inventoryDays, dates, steps, warnings, petitionHtml, noticeHtml, inventoryHtml, reportHtml, deadlineEntries, money };
});
