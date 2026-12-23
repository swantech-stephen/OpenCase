// Divorce on your own (#881). A person filing for divorce, or answering a spouse's petition, without a lawyer.
// Keeps the marriage and separation dates, residency, children, whether it's agreed, the papers (petition or
// response, service, financial disclosures, parenting plan and child support worksheets), and a list of property and
// debts marked marital or separate with who should get each one. Works out the response deadline after service, the
// disclosure deadline and the waiting period, and drafts a financial disclosure worksheet, a settlement agreement
// outline and a proposed property division. Kept as:
//
//   caseData.divorce = { role: ""|filing|responding, spouse, marriedOn, separatedOn, filedOn, servedOn, disclosedOn,
//     myResidenceSince, county, agreed: ""|agreed|contested|unsure, children (true/false), notes,
//     done: { <step id>: true }, items: [{ id, kind: asset|debt, what, holder: me|spouse|both, value (cents),
//     owed (cents, for an asset with a loan), type: marital|separate|unsure, why, to: me|spouse|sell|split|"" }] }
//
// Pure logic with no DOM code, shared by the browser (window.Divorce) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Divorce = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const x = new Date(`${d}T12:00:00Z`), day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(day, last)); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const dollars = v => { const n = Number(String(v == null ? "" : v).replace(/[$,\s]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };
  const cents = v => (typeof v === "number" ? Math.max(0, Math.round(v)) : dollars(v));
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const id = () => Math.random().toString(36).slice(2, 10);
  const truthy = v => v === true || v === "true" || v === "on";

  // What some states say. Short summaries: read the statute and the court's self-help pages.
  // residency: months living in the state before filing; respond: days to answer after service;
  // wait: { days, from: "service"|"filing", text }; property: how property is divided.
  const STATES = {
    GA: { residency: 6, respond: 30, wait: { days: 30, from: "service", text: "A final decree can't be entered until 30 days after service" }, property: "equitable", cite: "O.C.G.A. §§ 19-5-2, 19-5-3, 19-5-10", disclosure: "Domestic Relations Financial Affidavit (Uniform Superior Court Rule 24.2)" },
    CA: { residency: 6, county: 3, respond: 30, wait: { days: 0, months: 6, from: "service", text: "The marriage can't end sooner than six months after the respondent was served or appeared" }, property: "community", cite: "Cal. Fam. Code §§ 2320, 2339, 2104", disclosure: "Preliminary Declaration of Disclosure (FL-140) with Schedule of Assets and Debts (FL-142) and Income and Expense Declaration (FL-150), served within 60 days of filing the petition or response" , discloseDays: 60 },
    TX: { residency: 6, county: 3, respond: 20, mondayRule: true, wait: { days: 60, from: "filing", text: "The court can't grant the divorce until 60 days after the petition was filed" }, property: "community", cite: "Tex. Fam. Code §§ 6.301, 6.702, 7.001", disclosure: "Sworn inventory and appraisement, if the court orders it or the local rules require it" },
    FL: { residency: 6, respond: 20, wait: { days: 20, from: "filing", text: "A final judgment can't be entered until 20 days after the petition was filed" }, property: "equitable", cite: "Fla. Stat. §§ 61.021, 61.19, 61.075", disclosure: "Financial Affidavit (Form 12.902(b) or (c)) and the mandatory disclosure documents (Rule 12.285), within 45 days of service", discloseDays: 45 },
    NY: { residency: 12, respond: 20, wait: { days: 0, from: "", text: "" }, property: "equitable", cite: "N.Y. Dom. Rel. Law §§ 230, 170(7), 236(B)", disclosure: "Statement of Net Worth" , residencyText: "Generally one or two years, depending on where the marriage happened and where the grounds arose" },
    VA: { residency: 6, respond: 21, wait: { days: 0, from: "", text: "" }, property: "equitable", cite: "Va. Code §§ 20-97, 20-91(A)(9), 20-107.3", disclosure: "Financial disclosures as the court or the other side asks", separationText: "A no-fault divorce needs one year living separate and apart, or six months if there are no minor children and a signed separation agreement" },
    NC: { residency: 6, respond: 30, wait: { days: 0, from: "", text: "" }, property: "equitable", cite: "N.C. Gen. Stat. §§ 50-6, 50-8, 50-20", disclosure: "Equitable distribution inventory affidavit, if property division is asked for", separationText: "An absolute divorce needs one year living separate and apart" },
    OH: { residency: 6, respond: 28, wait: { days: 0, from: "", text: "" }, property: "equitable", cite: "Ohio Rev. Code §§ 3105.03, 3105.171", disclosure: "Financial Disclosure/Affidavit (Uniform Domestic Relations Form 2)" },
    PA: { residency: 6, respond: 20, wait: { days: 90, from: "service", text: "A mutual-consent divorce needs 90 days after service before both affidavits of consent are filed" }, property: "equitable", cite: "23 Pa. C.S. §§ 3104, 3301, 3502", disclosure: "Inventory and income and expense statement, if property or support is asked for" },
    AZ: { residency: 3, respond: 20, wait: { days: 60, from: "service", text: "The court can't grant the decree until 60 days after service" }, property: "community", cite: "A.R.S. §§ 25-312, 25-329, 25-211", disclosure: "Affidavit of Financial Information and the mandatory disclosure under Family Rule 49, within 40 days of the response", discloseDays: 40 },
    WA: { residency: 0, respond: 20, wait: { days: 90, from: "service", text: "The court can't finalize until 90 days after filing and service" }, property: "community", cite: "RCW 26.09.030, 26.09.080", disclosure: "Financial Declaration (FL Divorce 231)" },
    IL: { residency: 3, respond: 30, wait: { days: 0, from: "", text: "" }, property: "equitable", cite: "750 ILCS 5/401, 5/503", disclosure: "Financial Affidavit (statewide form), exchanged within the time local rules set" }
  };
  const ROLE = { filing: "I'm filing", responding: "My spouse filed; I'm responding" };
  const AGREED = { agreed: "We agree on everything (uncontested)", contested: "We don't agree (contested)", unsure: "Not sure yet" };
  const KIND = { asset: "Asset", debt: "Debt" };
  const HOLDER = { me: "Me", spouse: "Spouse", both: "Both" };
  const TYPE = { marital: "Marital", separate: "Separate", unsure: "Not sure" };
  const TO = { me: "Me", spouse: "Spouse", sell: "Sell and split", split: "Split" };
  const TEXT = ["spouse", "county", "notes"];
  const DATES = ["marriedOn", "separatedOn", "filedOn", "servedOn", "disclosedOn", "myResidenceSince"];

  // The papers, in order. `when` decides whether a step applies.
  const STEPS = [
    { id: "residency", text: "Check the residency rule for filing in your state and county", when: () => true },
    { id: "petition", text: "File the petition (complaint) for divorce, with the cover sheet and filing fee or a fee waiver", when: t => t.role !== "responding" },
    { id: "service", text: "Have the spouse served, or have them sign an acceptance or waiver of service; file the proof", when: t => t.role !== "responding" },
    { id: "response", text: "File the response (answer), and any counter-petition, by the deadline", when: t => t.role === "responding" },
    { id: "disclosure", text: "Exchange financial disclosures: a financial affidavit or statement, and a list of assets and debts with statements", when: () => true },
    { id: "parenting", text: "Parenting plan (custody and parenting time)", when: t => t.children },
    { id: "support", text: "Child support worksheet, with both incomes and the costs of health insurance and child care", when: t => t.children },
    { id: "class", text: "Parenting class, if the court requires one", when: t => t.children },
    { id: "agreement", text: "Settlement agreement (marital settlement agreement), if you agree; mediation, if you don't", when: () => true },
    { id: "final", text: "Final hearing or affidavit, and the proposed final decree (judgment) for the judge to sign", when: () => true },
    { id: "after", text: "After the decree: transfer titles, refinance or close joint debts, divide retirement (a QDRO if needed), update beneficiaries, and change your name if the decree allows", when: () => true }
  ];

  function readItem(x) {
    return { id: str(x.id), kind: KIND[x.kind] ? x.kind : "asset", what: str(x.what), holder: HOLDER[x.holder] ? x.holder : "", value: cents(x.value), owed: cents(x.owed),
      type: TYPE[x.type] ? x.type : "unsure", why: str(x.why), to: TO[x.to] ? x.to : "" };
  }
  function read(caseData) {
    const t = caseData && caseData.divorce && typeof caseData.divorce === "object" ? caseData.divorce : {};
    const out = { role: ROLE[t.role] ? t.role : "", agreed: AGREED[t.agreed] ? t.agreed : "", children: t.children === true,
      done: t.done && typeof t.done === "object" ? Object.fromEntries(Object.entries(t.done).filter(([k, v]) => v === true && STEPS.some(s => s.id === k))) : {},
      items: (Array.isArray(t.items) ? t.items : []).filter(x => x && typeof x === "object" && str(x.what)).map(readItem) };
    TEXT.forEach(k => { out[k] = str(t[k]); });
    DATES.forEach(k => { out[k] = ISO.test(str(t[k])) ? str(t[k]) : ""; });
    return out;
  }
  const save = (caseData, t) => { caseData.divorce = t; return t; };

  function set(caseData, f = {}) {
    const t = read(caseData);
    for (const k of DATES) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return { error: `${k} should be YYYY-MM-DD.` };
    if ("role" in f && str(f.role) && !ROLE[f.role]) return { error: `role is one of: ${Object.keys(ROLE).join(", ")}.` };
    if ("agreed" in f && str(f.agreed) && !AGREED[f.agreed]) return { error: `agreed is one of: ${Object.keys(AGREED).join(", ")}.` };
    TEXT.forEach(k => { if (k in f) t[k] = str(f[k]).slice(0, 3000); });
    DATES.forEach(k => { if (k in f) t[k] = str(f[k]); });
    if ("role" in f) t.role = str(f.role);
    if ("agreed" in f) t.agreed = str(f.agreed);
    if ("children" in f) t.children = truthy(f.children);
    save(caseData, t);
    return { record: t };
  }
  function check(caseData, step, on = true) {
    if (!STEPS.some(s => s.id === step)) return { error: `Step is one of: ${STEPS.map(s => s.id).join(", ")}.` };
    const t = read(caseData);
    if (on) t.done[step] = true; else delete t.done[step];
    save(caseData, t);
    return { step, done: !!on };
  }
  /** value and owed are in dollars */
  function addItem(caseData, f = {}) {
    if (!str(f.what)) return { error: "Say what it is (for example, the house, a car, a 401(k), a credit card)." };
    for (const [k, m] of [["kind", KIND], ["holder", HOLDER], ["type", TYPE], ["to", TO]]) if (str(f[k]) && !m[f[k]]) return { error: `${k} is one of: ${Object.keys(m).join(", ")}.` };
    const t = read(caseData), x = readItem({ ...f, id: id(), what: str(f.what).slice(0, 300), why: str(f.why).slice(0, 500), value: dollars(f.value), owed: dollars(f.owed) });
    t.items.push(x);
    save(caseData, t);
    return { item: x };
  }
  function updateItem(caseData, iid, f = {}) {
    const t = read(caseData), x = t.items.find(i => i.id === iid);
    if (!x) return { error: `No item ${iid}.` };
    for (const [k, m] of [["kind", KIND], ["holder", HOLDER], ["type", TYPE], ["to", TO]]) if (k in f && str(f[k]) && !m[f[k]]) return { error: `${k} is one of: ${Object.keys(m).join(", ")}.` };
    ["kind", "holder", "type", "to", "what", "why"].forEach(k => { if (k in f) x[k] = str(f[k]); });
    ["value", "owed"].forEach(k => { if (k in f) x[k] = dollars(f[k]); });
    t.items = t.items.map(readItem).filter(i => i.what);
    save(caseData, t);
    return { item: t.items.find(i => i.id === iid) || null };
  }
  function removeItem(caseData, iid) {
    const t = read(caseData), n = t.items.length;
    t.items = t.items.filter(x => x.id !== iid);
    if (t.items.length === n) return { error: `No item ${iid}.` };
    save(caseData, t);
    return { removed: iid };
  }

  /** Net value of an item: an asset's value less what's owed on it, or minus a debt's balance */
  const net = x => (x.kind === "debt" ? -x.value : x.value - x.owed);

  /** Totals of the marital estate and what each side would get under the proposal (sell/split go half each) */
  function totals(caseData) {
    const t = read(caseData), out = { marital: 0, separateMine: 0, separateSpouse: 0, unsure: 0, me: 0, spouse: 0, unassigned: 0 };
    for (const x of t.items) {
      const n = net(x);
      if (x.type === "separate") { if (x.holder === "spouse") out.separateSpouse += n; else out.separateMine += n; continue; }
      if (x.type === "unsure") out.unsure += n;
      else out.marital += n;
      if (x.to === "me") out.me += n;
      else if (x.to === "spouse") out.spouse += n;
      else if (x.to === "sell" || x.to === "split") { out.me += n / 2; out.spouse += n / 2; }
      else out.unassigned += n;
    }
    Object.keys(out).forEach(k => { out[k] = Math.round(out[k]); });
    out.difference = out.me - out.spouse;
    return out;
  }

  function state(caseData) {
    const j = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() || "GA";
    return STATES[j] ? { id: j, ...STATES[j] } : null;
  }

  // The day a response is due: `respond` days after service; Texas is 10 a.m. on the Monday after 20 days.
  function responseDue(st, servedOn) {
    if (!servedOn) return "";
    if (!st) return "";
    const d = addDays(servedOn, st.respond);
    if (!st.mondayRule) return d;
    const day = new Date(`${d}T12:00:00Z`).getUTCDay();
    return addDays(d, ((8 - day) % 7) || 7);
  }

  function dates(caseData) {
    const t = read(caseData), st = state(caseData), out = { responseDue: "", waitingEnds: "", disclosureDue: "", residencyMet: "" };
    out.responseDue = responseDue(st, t.servedOn);
    if (st && st.wait) {
      const from = st.wait.from === "service" ? t.servedOn : st.wait.from === "filing" ? t.filedOn : "";
      if (from) out.waitingEnds = st.wait.months ? addMonths(from, st.wait.months) : st.wait.days ? addDays(from, st.wait.days) : "";
    }
    if (st && st.discloseDays) {
      const from = st.id === "FL" ? t.servedOn : st.id === "AZ" ? out.responseDue : (t.role === "responding" ? (t.servedOn ? out.responseDue : "") : t.filedOn);
      if (from) out.disclosureDue = addDays(from, st.discloseDays);
    }
    if (st && t.myResidenceSince && st.residency) out.residencyMet = addMonths(t.myResidenceSince, st.residency);
    return out;
  }

  const steps = caseData => { const t = read(caseData); return STEPS.filter(s => s.when(t)).map(s => ({ id: s.id, text: s.text, done: !!t.done[s.id] })); };

  function warnings(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), st = state(caseData), d = dates(caseData), out = [];
    out.push("If you or your children are in danger, call 911. A protective order is separate from the divorce and can be asked for right away; see Protection from abuse or stalking.");
    if (t.role === "responding" && !t.servedOn) out.push("Write down the date you were served: the time to respond counts from it.");
    if (d.responseDue && t.role === "responding" && !t.done.response) out.push(d.responseDue < today ? `Your response was due ${d.responseDue}. Ask the clerk right away whether a default has been entered and what you can still file.` : `Your response is due ${d.responseDue}${st && st.mondayRule ? " (by 10 a.m. on the Monday after 20 days)" : ""}. If you don't respond, the court can grant what the petition asks.`);
    if (st) {
      out.push(`${st.id}: ${st.residencyText || (st.residency ? `live in the state at least ${st.residency} months before filing${st.county ? ` (and ${st.county} months in the county)` : ""}` : "no minimum time living in the state, but you must live there when you file")}. ${st.property === "community" ? "Community property state: property and debts from the marriage are generally split equally." : "Equitable distribution: marital property and debts are divided fairly, which isn't always equally."} (${st.cite}; check the statute.)`);
      if (st.separationText) out.push(st.separationText + ".");
      if (st.wait && st.wait.text) out.push(`${st.wait.text}${d.waitingEnds ? `: the earliest date is ${d.waitingEnds}` : ""}.`);
      out.push(`Financial disclosure: ${st.disclosure}.`);
    } else out.push("Look up your state's residency rule, waiting period and the financial disclosure form on the court's self-help pages.");
    if (d.residencyMet && d.residencyMet > today && t.role !== "responding" && !t.filedOn) out.push(`You'd meet the residency time on ${d.residencyMet}.`);
    if (d.disclosureDue && !t.disclosedOn) out.push(d.disclosureDue < today ? `Financial disclosures were due ${d.disclosureDue}.` : `Financial disclosures are due ${d.disclosureDue}.`);
    const unsure = t.items.filter(x => x.type === "unsure").length;
    if (unsure) out.push(`${unsure} item${unsure === 1 ? " isn't" : "s aren't"} marked marital or separate yet. Property owned before the marriage, or received as a gift or inheritance and kept apart, is usually separate; things acquired during the marriage usually are marital, whoever's name is on them.`);
    if (t.items.some(x => /401|ira|pension|retire|403|tsp/i.test(x.what))) out.push("Retirement accounts often need a separate order (a QDRO) to divide without taxes or penalties; the plan administrator can send its requirements.");
    if (t.items.some(x => x.kind === "debt" && x.holder === "both")) out.push("A decree that gives a joint debt to one spouse doesn't change the contract with the lender: refinance or close joint accounts where you can.");
    if (t.children) out.push("With children, the court decides custody and support by the child's best interests and the state's support guidelines; see Parenting plan and Child support change.");
    if (t.agreed === "agreed") out.push("Agreed (uncontested) cases often finish with a signed settlement agreement and a short hearing or an affidavit; many courts have a packet for this.");
    if (t.agreed === "contested") out.push("Contested cases often go to mediation first; ask the clerk whether mediation is required and whether there's a free or sliding-scale program.");
    out.push("Courts' self-help centers, family law facilitators and legal aid can help with the forms. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const cell = (s, right) => `<td style="border: 1px solid #000; padding: 4px;${right ? " text-align: right;" : ""}">${s}</td>`;
  const head = cols => `<tr>${cols.map(c => `<th style="border: 1px solid #000; padding: 4px; text-align: left;">${c}</th>`).join("")}</tr>`;
  const table = (cols, rows) => `<table style="border-collapse: collapse; width: 100%; margin: 0 0 12pt;"><tbody>${head(cols)}${rows.join("")}</tbody></table>`;
  const parties = (t, name) => `${esc(name || "[Your name]")} and ${esc(t.spouse || "[Spouse]")}`;

  function disclosureHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), st = state(caseData);
    const rows = kind => t.items.filter(x => x.kind === kind).map(x => `<tr>${cell(esc(x.what))}${cell(esc(HOLDER[x.holder] || ""))}${cell(esc(TYPE[x.type]))}${cell(x.value ? money(x.value) : "[amount]", true)}${kind === "asset" ? cell(x.owed ? money(x.owed) : "", true) : ""}</tr>`);
    const a = rows("asset"), b = rows("debt");
    return p("<strong>Financial disclosure worksheet</strong>") +
      p(`For ${parties(t, name)}. ${st ? `Your court's form: ${esc(st.disclosure)}.` : "Use your court's financial affidavit or statement form."} This worksheet gathers what those forms ask; copy it onto the official form and sign it as the form says.`) +
      p("<strong>Income (monthly)</strong>") + table(["Source", "Gross", "Taxes and deductions", "Net"], ["Job", "Self-employment", "Other (benefits, rent, support received)"].map(s => `<tr>${cell(s)}${cell("", true)}${cell("", true)}${cell("", true)}</tr>`)) +
      p("<strong>Expenses (monthly)</strong>") + table(["Expense", "Amount"], ["Housing (rent or mortgage, taxes, insurance)", "Utilities", "Food", "Transportation", "Health insurance and medical", "Child care", "Children's expenses", "Debt payments", "Other"].map(s => `<tr>${cell(s)}${cell("", true)}</tr>`)) +
      p("<strong>Assets</strong>") + (a.length ? table(["Item", "In whose name", "Marital or separate", "Value", "Owed on it"], a) : p("[List each account, vehicle, home, retirement account and valuable item.]")) +
      p("<strong>Debts</strong>") + (b.length ? table(["Debt", "In whose name", "Marital or separate", "Balance"], b) : p("[List each loan, credit card and other debt.]")) +
      p("Attach: recent pay stubs, the last two or three tax returns, and recent statements for each account and debt.");
  }

  function agreementHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), sum = totals(caseData);
    const list = (who, label) => { const xs = t.items.filter(x => x.type !== "separate" && x.to === who); return p(`<strong>${label}:</strong> ${xs.length ? xs.map(x => esc(x.what)).join("; ") : "[items]"}`); };
    return p("<strong>Outline: marital settlement agreement</strong>") +
      p(`Between ${parties(t, name)}, married ${t.marriedOn ? esc(longDate(t.marriedOn)) : "[date]"}${t.separatedOn ? `, separated ${esc(longDate(t.separatedOn))}` : ""}. Most courts have a form agreement; use it if yours does. Each section below is a point to settle and write out in full.`) +
      p("<strong>1. Grounds and the parties.</strong> The marriage is irretrievably broken (or your state's no-fault ground). Names, addresses, date of marriage and separation.") +
      p(`<strong>2. Children.</strong> ${t.children ? "Custody and parenting time are in the attached parenting plan. Child support is set by the attached guidelines worksheet, with health insurance, uninsured medical costs and child care." : "There are no minor children of the marriage."}`) +
      p("<strong>3. Property.</strong> Each spouse keeps their separate property.") + list("me", `To ${esc(name || "[Your name]")}`) + list("spouse", `To ${esc(t.spouse || "[Spouse]")}`) +
      (t.items.some(x => x.to === "sell" || x.to === "split") ? p(`<strong>To sell or split:</strong> ${t.items.filter(x => x.to === "sell" || x.to === "split").map(x => esc(x.what)).join("; ")}. Say who handles the sale, how costs are shared, and the deadline.`) : "") +
      p(`<strong>4. Debts.</strong> Each spouse pays the debts given to them and holds the other harmless. Joint accounts are refinanced or closed by [date].`) +
      p(`<strong>5. Equalization.</strong> Under the proposed division the difference is ${esc(money(Math.abs(sum.difference)))}${sum.difference ? ` in favor of ${sum.difference > 0 ? esc(name || "[Your name]") : esc(t.spouse || "[Spouse]")}` : ""}. Say whether a payment evens it out, and when.`) +
      p("<strong>6. Retirement.</strong> How each account is divided, and who prepares any QDRO.") +
      p("<strong>7. Spousal support (alimony).</strong> Amount and length, or a waiver.") +
      p("<strong>8. Taxes.</strong> Who files how for the current year, and who claims the children.") +
      p("<strong>9. Name.</strong> Whether either spouse goes back to a former name.") +
      p("<strong>10. Full disclosure, signatures and notary.</strong> Each spouse says they have disclosed all assets and debts and signs before a notary.");
  }

  function divisionHtml(caseData, { name = "" } = {}) {
    const t = read(caseData), sum = totals(caseData), me = esc(name || "Me"), sp = esc(t.spouse || "Spouse");
    const share = (x, who) => { const n = net(x); return x.to === who ? n : x.to === "sell" || x.to === "split" ? n / 2 : 0; };
    const rows = t.items.filter(x => x.type !== "separate").map(x => `<tr>${cell(`${esc(x.what)}${x.kind === "debt" ? " (debt)" : ""}${x.type === "unsure" ? " *" : ""}`)}${cell(money(net(x)), true)}${cell(x.to ? esc(TO[x.to]) : "[who]")}${cell(money(Math.round(share(x, "me"))), true)}${cell(money(Math.round(share(x, "spouse"))), true)}</tr>`);
    rows.push(`<tr>${cell("<strong>Total</strong>")}${cell(`<strong>${money(sum.marital + sum.unsure)}</strong>`, true)}${cell("")}${cell(`<strong>${money(sum.me)}</strong>`, true)}${cell(`<strong>${money(sum.spouse)}</strong>`, true)}</tr>`);
    const sep = t.items.filter(x => x.type === "separate");
    return p("<strong>Proposed division of marital property and debts</strong>") +
      p(`${parties(t, name)}. Values are net of what's owed. Items marked * aren't settled as marital or separate.`) +
      table(["Item", "Net value", "Goes to", me, sp], rows) +
      p(`Difference: ${esc(money(Math.abs(sum.difference)))}${sum.difference ? ` more to ${sum.difference > 0 ? me : sp}` : ""}.${sum.unassigned ? ` Not yet assigned: ${esc(money(sum.unassigned))}.` : ""}`) +
      (sep.length ? p(`<strong>Separate property each keeps:</strong> ${sep.map(x => `${esc(x.what)} (${esc(HOLDER[x.holder] || "?")}${x.why ? `: ${esc(x.why)}` : ""})`).join("; ")}.`) : "");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const t = read(caseData), d = dates(caseData), out = [];
    const push = (eid, title, due, rule, type = "filing") => { if (due && due >= today) out.push({ id: eid, type, kind: "divorce", title, due, rule, steps: [], servedOn: t.servedOn, method: "", count: 1, done: false }); };
    if (t.role === "responding" && !t.done.response) push("dvc-response", "Divorce response due", d.responseDue, "Time to respond after service");
    if (!t.disclosedOn) push("dvc-disclosure", "Financial disclosures due", d.disclosureDue, "Disclosure rule for the state");
    push("dvc-waiting", "Divorce waiting period ends", d.waitingEnds, "Earliest date a final decree can be entered", "event");
    return out;
  }

  return { STATES, ROLE, AGREED, KIND, HOLDER, TYPE, TO, STEPS, read, set, check, addItem, updateItem, removeItem, net, totals, state, dates, steps, warnings, disclosureHtml, agreementHtml, divisionHtml, deadlineEntries, money };
});
