// Credit report errors (#785). Under the Fair Credit Reporting Act a consumer can dispute wrong information with each
// credit bureau and with the company that reported it (the furnisher). A bureau has 30 days from receiving the dispute
// to investigate, 45 if the consumer sends more information during those 30 days (15 U.S.C. § 1681i(a)(1)); a
// furnisher has the same time for a direct dispute (§ 1681s-2(a)(8)). A suit against a furnisher generally needs a
// dispute through a bureau first (§ 1681s-2(b)), and must be brought within 2 years of discovering the violation and
// 5 years of it (§ 1681p). This tracks each wrong item, each dispute and its result, and drafts the letters. Kept as:
//
//   caseData.creditDisputes = { items: [{ id, account, furnisher, bureaus: [], problem, proof, discoveredOn }],
//                               disputes: [{ id, itemIds: [], to, sentOn, receivedOn, moreInfoOn, result, resultOn }] }
//
// Pure logic with no DOM code, shared by the browser (window.CreditDispute) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CreditDispute = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const addYears = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y + n, m - 1, day)).toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const norm = v => str(v).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const BUREAUS = { equifax: "Equifax", experian: "Experian", transunion: "TransUnion" };
  const PROBLEMS = { notMine: "Not my account", wrongBalance: "Wrong balance or amount", wrongLate: "Reported late when I paid on time", paidShownUnpaid: "Paid or settled but shown as unpaid", tooOld: "Too old to be reported (over 7 years)", duplicate: "Listed twice", identityTheft: "Opened by identity theft", other: "Other" };
  const RESULTS = { pending: "Waiting", fixed: "Corrected", deleted: "Deleted", verified: "Verified as accurate (not changed)", noResponse: "No response" };
  const DAYS = 30, MORE_INFO_DAYS = 45, MAIL_DAYS = 5;

  function state(caseData) {
    const s = caseData.creditDisputes && typeof caseData.creditDisputes === "object" && !Array.isArray(caseData.creditDisputes) ? caseData.creditDisputes : {};
    if (!Array.isArray(s.items)) s.items = [];
    if (!Array.isArray(s.disputes)) s.disputes = [];
    caseData.creditDisputes = s;
    return s;
  }
  const read = caseData => { const s = (caseData && caseData.creditDisputes) || {}; return { items: Array.isArray(s.items) ? s.items : [], disputes: Array.isArray(s.disputes) ? s.disputes : [] }; };
  const nextId = (list, p) => `${p}${list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(p.length)) || 0), 0) + 1}`;
  const date = (v, k) => { const d = str(v); return d && !ISO.test(d) ? { error: `${k} must be a date (YYYY-MM-DD).` } : { value: d }; };

  function addItem(caseData, { account, furnisher, bureaus = [], problem = "other", proof = "", discoveredOn = "" } = {}) {
    if (!str(furnisher)) return { error: "Which company reported it (the furnisher)?" };
    if (!(problem in PROBLEMS)) return { error: `Problem is one of ${Object.keys(PROBLEMS).join(", ")}.` };
    const list = (Array.isArray(bureaus) ? bureaus : [bureaus]).map(b => str(b).toLowerCase().replace(/\s+/g, "")).filter(Boolean);
    const bad = list.find(b => !(b in BUREAUS));
    if (bad) return { error: `Unknown bureau ${bad}. Use equifax, experian or transunion.` };
    const d = date(discoveredOn, "discoveredOn"); if (d.error) return d;
    const s = state(caseData);
    const item = { id: nextId(s.items, "I"), account: str(account).slice(0, 60), furnisher: str(furnisher).slice(0, 120), bureaus: [...new Set(list)], problem, proof: str(proof).slice(0, 600), discoveredOn: d.value };
    s.items.push(item);
    return { item };
  }
  function removeItem(caseData, id) {
    const s = state(caseData), n = s.items.length;
    s.items = s.items.filter(i => i.id !== id);
    s.disputes.forEach(d => { d.itemIds = d.itemIds.filter(x => x !== id); });
    return s.items.length < n;
  }

  /** to: a bureau key or "furnisher:<name>" */
  function addDispute(caseData, { itemIds, to, sentOn, receivedOn = "", moreInfoOn = "", result = "pending", resultOn = "" } = {}) {
    const s = state(caseData);
    const ids = (Array.isArray(itemIds) ? itemIds : [itemIds]).map(str).filter(id => s.items.some(i => i.id === id));
    if (!ids.length) return { error: "Which wrong items does this dispute cover?" };
    const target = str(to);
    if (!(target in BUREAUS) && !/^furnisher:.+/.test(target)) return { error: "Send it to equifax, experian, transunion, or furnisher:<company>." };
    for (const [k, v] of Object.entries({ sentOn, receivedOn, moreInfoOn, resultOn })) { const d = date(v, k); if (d.error) return d; }
    if (!ISO.test(str(sentOn))) return { error: "When was it sent? (YYYY-MM-DD)" };
    if (!(result in RESULTS)) return { error: `Result is one of ${Object.keys(RESULTS).join(", ")}.` };
    const dispute = { id: nextId(s.disputes, "D"), itemIds: ids, to: target, sentOn: str(sentOn), receivedOn: str(receivedOn), moreInfoOn: str(moreInfoOn), result, resultOn: str(resultOn) };
    s.disputes.push(dispute);
    return { dispute };
  }
  function updateDispute(caseData, id, fields = {}) {
    const d = state(caseData).disputes.find(x => x.id === id);
    if (!d) return { error: `No dispute ${id}.` };
    for (const k of ["receivedOn", "moreInfoOn", "resultOn"]) if (k in fields) { const r = date(fields[k], k); if (r.error) return r; d[k] = r.value; }
    if ("result" in fields) {
      if (!(fields.result in RESULTS)) return { error: "Unknown result." };
      d.result = fields.result;
    }
    return { dispute: d };
  }

  const toLabel = to => BUREAUS[to] || str(to).replace(/^furnisher:/, "");
  /** The investigation deadline: received + 30 (45 with more info); assumes 5 days of mail when the receipt date is unknown */
  function dueOn(d) {
    const start = d.receivedOn || (d.sentOn ? addDays(d.sentOn, MAIL_DAYS) : "");
    if (!start) return "";
    const more = d.moreInfoOn && d.moreInfoOn <= addDays(start, DAYS);
    return addDays(start, more ? MORE_INFO_DAYS : DAYS);
  }
  function disputes(caseData, { today = todayIso() } = {}) {
    return read(caseData).disputes.map(d => {
      const due = dueOn(d);
      return { ...d, toLabel: toLabel(d.to), bureau: d.to in BUREAUS, due, estimated: !d.receivedOn, overdue: d.result === "pending" && !!due && today > due };
    });
  }

  /** The time to sue: 2 years from discovering it, no more than 5 from the violation (approximated by the first dispute's due date) */
  function timeLimit(caseData) {
    const s = read(caseData), found = s.items.map(i => i.discoveredOn).filter(Boolean).sort()[0];
    return found ? { from: found, by: addYears(found, 2) } : null;
  }

  function warnings(caseData, { today = todayIso() } = {}) {
    const s = read(caseData), list = disputes(caseData, { today }), out = [];
    if (!s.items.length) return ["Get your free reports (annualcreditreport.com) and add each wrong item: who reported it, which bureaus show it, and what's wrong."];
    s.items.forEach(i => {
      const mine = list.filter(d => d.itemIds.includes(i.id));
      const missing = i.bureaus.filter(b => !mine.some(d => d.to === b));
      if (missing.length) out.push(`${i.furnisher}${i.account ? ` (${i.account})` : ""}: not yet disputed with ${missing.map(b => BUREAUS[b]).join(", ")}.`);
      if (i.problem === "identityTheft") out.push(`${i.furnisher}: for identity theft, an FTC identity theft report (IdentityTheft.gov) lets you ask the bureaus to block the item within 4 business days (§ 1681c-2).`);
    });
    list.filter(d => d.overdue).forEach(d => out.push(`${d.toLabel} hasn't answered: the ${d.moreInfoOn ? 45 : 30} days ended ${longDate(d.due)}${d.estimated ? " (counting 5 days for mail; enter the date it was received)" : ""}.`));
    if (list.some(d => d.result === "verified")) out.push("Where a bureau verified it without changing it: you can ask how it was verified (the method of verification) and add a short statement of dispute to your file (§ 1681i(a)(7), (b)). A suit against the furnisher for a poor investigation needs that bureau dispute first.");
    if (s.items.some(i => s.disputes.some(d => d.itemIds.includes(i.id) && !(d.to in BUREAUS)) && !s.disputes.some(d => d.itemIds.includes(i.id) && d.to in BUREAUS))) out.push("A dispute sent only to the company that reported it doesn't let you sue that company under the FCRA; dispute through the bureaus too.");
    const lim = timeLimit(caseData);
    if (lim) out.push(`Time to sue under the FCRA: within 2 years of discovering the violation (here, by ${longDate(lim.by)} counting from ${longDate(lim.from)}) and no more than 5 years after it.`);
    const debt = caseData.debtCase;
    if (debt && s.items.some(i => [debt.originalCreditor, debt.plaintiff, debt.buyer].some(n => n && norm(n) === norm(i.furnisher)))) out.push("The same company is suing you over a debt: keep copies of these disputes for that case too (see Sued over a debt).");
    return out;
  }

  function letterHtml(caseData, { to, itemIds, name = "", address = "", today = todayIso() } = {}) {
    const s = read(caseData), items = s.items.filter(i => !itemIds || itemIds.includes(i.id)).filter(i => !(to in BUREAUS) || !i.bureaus.length || i.bureaus.includes(to));
    const p = x => `<p>${x}</p>`;
    const furn = !(to in BUREAUS);
    return [
      p(esc(longDate(today))), p(`To: ${esc(toLabel(to))}${furn ? "" : " (dispute department)"}`),
      p(`From: ${esc(name || "[your full name]")}${address ? `<br>${esc(address).replace(/\n/g, "<br>")}` : "<br>[your address, date of birth and last four of your Social Security number]"}`),
      p(`<strong>Re: Dispute of inaccurate information${furn ? "" : " in my credit report"}</strong>`),
      p(`I am disputing the following information, which is inaccurate or incomplete. ${furn ? "Under 15 U.S.C. § 1681s-2(a)(8), please investigate and correct what you report to the credit bureaus." : "Under 15 U.S.C. § 1681i, please investigate and delete or correct it, and send me the results and an updated copy of my report."}`),
      `<ol>${items.map(i => `<li><strong>${esc(i.furnisher)}</strong>${i.account ? `, account ${esc(i.account)}` : ""}: ${esc(PROBLEMS[i.problem])}.${i.proof ? ` ${esc(i.proof)}` : ""}</li>`).join("")}</ol>`,
      p("Copies of my proof are enclosed. Please keep the originals of this letter and the enclosures in my file."),
      p(`Sincerely,<br><br>${esc(name || "[your name]")}`),
      p("<em>Enclosures: a copy of my ID, proof of address, the report page with the items marked, and supporting documents.</em>")
    ].join("");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    return disputes(caseData, { today }).filter(d => d.result === "pending" && d.due).map(d => ({
      id: `credit-${d.id}`, type: "watch", kind: "credit-dispute", title: `${d.toLabel}: results of the credit dispute due`, due: d.due,
      rule: `${d.moreInfoOn ? 45 : 30} days from receipt (15 U.S.C. § ${d.bureau ? "1681i(a)(1)" : "1681s-2(a)(8)"})${d.estimated ? ", counting 5 days for mail" : ""}`,
      steps: ["Check your mail and the bureau's site for the results.", "If nothing comes, write again and note it."], servedOn: d.sentOn, method: "", count: 1, done: false
    }));
  }

  return { BUREAUS, PROBLEMS, RESULTS, DAYS, MORE_INFO_DAYS, state, read, addItem, removeItem, addDispute, updateDispute, dueOn, disputes, timeLimit, warnings, letterHtml, deadlineEntries };
});
