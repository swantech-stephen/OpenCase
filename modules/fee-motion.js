// Fees and expenses after the case (issue #661): after a judgment or dismissal the time to ask for attorney's fees
// or litigation expenses is short (Fed. R. Civ. P. 54(d)(2): 14 days after judgment; O.C.G.A. § 9-15-14: 45 days
// after final disposition). Lists the grounds for the court, their deadlines from the final ruling, the itemized
// fees and expenses from Time and costs, the facts the user picks to show bad faith or a frivolous position, and
// drafts the motion, the declaration and a proposed order. Pure logic shared by the browser and the tests.
//
//   caseData.feeMotion = { finalOn, grounds: [id], facts: [timeline index], excluded: [entry id], basis, filedOn }
//   FeeMotion.GROUNDS / state / set / finalOn / grounds / deadlines / lines / totals / factCandidates / missing / motionHtml / declarationHtml / proposedOrderHtml / deadlineEntries
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FeeMotion = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const timeCosts = () => (isNode ? require("./time-costs") : self.TimeCosts);
  const ruling = () => (isNode ? require("./after-ruling") : self.AfterRuling);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const money = c => `$${((Number(c) || 0) / 100).toFixed(2)}`;
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

  /** Grounds by jurisdiction. days: from the final ruling (0 = no fixed time here) */
  const GROUNDS = {
    US: [
      { id: "rule54", label: "Fees allowed by a statute, rule or contract", cite: "Fed. R. Civ. P. 54(d)(2)", days: 14,
        explain: "A motion within 14 days after judgment, naming the statute, rule or contract that allows fees (for example a fee-shifting statute or a fee clause in the contract) and the amount sought." },
      { id: "bad-faith", label: "The court's power to sanction bad faith", cite: "the court's inherent power", days: 0,
        explain: "Rare: for a party who acted in bad faith, vexatiously or for oppressive reasons. File it promptly; many courts expect it with the Rule 54 motion." }
    ],
    GA: [
      { id: "9-15-14", label: "Frivolous or bad-faith claims or defenses", cite: "O.C.G.A. § 9-15-14", days: 45,
        explain: "Fees and expenses of litigation against a party who pressed a claim or defense with no justiciable issue of law or fact, lacked substantial justification, or acted to delay or harass. A motion within 45 days after final disposition." },
      { id: "13-6-11", label: "Expenses of litigation for bad faith or stubborn litigiousness", cite: "O.C.G.A. § 13-6-11", days: 0,
        explain: "Claimed by the plaintiff as damages in the complaint and decided at trial, not by motion after judgment. If it wasn't pleaded and tried, it usually can't be added now." }
    ]
  };
  const lawOf = l => (str(l).toUpperCase() === "GA" ? "GA" : "US");

  function state(caseData) {
    const f = caseData.feeMotion && typeof caseData.feeMotion === "object" && !Array.isArray(caseData.feeMotion) ? caseData.feeMotion : {};
    f.grounds = Array.isArray(f.grounds) ? f.grounds.map(String) : [];
    f.facts = Array.isArray(f.facts) ? f.facts.map(Number).filter(Number.isInteger) : [];
    f.excluded = Array.isArray(f.excluded) ? f.excluded.map(String) : [];
    caseData.feeMotion = f;
    return f;
  }
  function set(caseData, fields = {}) {
    const f = state(caseData);
    for (const k of ["finalOn", "filedOn"]) if (k in fields) f[k] = iso(fields[k]);
    if ("basis" in fields) f.basis = str(fields.basis).trim().slice(0, 1000);
    for (const k of ["grounds", "excluded"]) if (Array.isArray(fields[k])) f[k] = fields[k].map(String);
    if (Array.isArray(fields.facts)) f.facts = fields.facts.map(Number).filter(Number.isInteger);
    return f;
  }

  /** The final ruling's date: entered here, else the latest judgment in After a ruling, else the judgment on record */
  function finalOn(caseData) {
    const f = state(caseData);
    if (f.finalOn) return f.finalOn;
    const judgments = (ruling() ? ruling().list(caseData) : []).filter(r => r.kind === "judgment" && ISO.test(str(r.enteredOn))).map(r => r.enteredOn).sort();
    if (judgments.length) return judgments[judgments.length - 1];
    return [caseData.judgment && caseData.judgment.enteredOn].map(str).find(d => ISO.test(d)) || "";
  }

  const grounds = l => GROUNDS[lawOf(l)];
  const chosen = (caseData, l) => {
    const g = grounds(l), ids = state(caseData).grounds;
    return ids.length ? g.filter(x => ids.includes(x.id)) : [g[0]];
  };

  /** Each chosen ground with its due date, when it has a fixed time */
  function deadlines(caseData, l = "US") {
    const on = finalOn(caseData);
    return chosen(caseData, l).map(g => ({ ...g, due: on && g.days ? addDays(on, g.days) : "" }));
  }

  /** Time and costs entries, fees (time) and expenses (costs), with the ones the user left out */
  function lines(caseData) {
    const T = timeCosts(), out = new Set(state(caseData).excluded);
    return T.list(caseData).map(e => ({ id: e.id, date: e.date, kind: e.kind === "time" ? "fee" : "expense", who: e.who || "", hours: e.hours || 0,
      category: e.kind === "time" ? "Time" : e.category, description: e.description, amount: T.valueOf(e), receipt: e.receipt || "", included: !out.has(e.id) }));
  }
  function totals(caseData) {
    const inc = lines(caseData).filter(l => l.included);
    const sum = k => inc.filter(l => l.kind === k).reduce((n, l) => n + l.amount, 0);
    const fees = sum("fee"), expenses = sum("expense");
    return { fees, expenses, total: fees + expenses, hours: inc.filter(l => l.kind === "fee").reduce((n, l) => n + l.hours, 0), count: inc.length };
  }

  const BAD = /\b(refus\w*|ignor\w*|frivolous|bad faith|delay\w*|false\w*|lie[ds]?|lying|misrepresent\w*|sanction\w*|fail\w* to (comply|respond|produce|appear)|withh[eo]ld\w*|harass\w*|stonewall\w*|without basis|no evidence|knew|despite)\b/i;

  /** Chronology facts that may show bad faith, delay or a position without basis, for the user to pick */
  function factCandidates(caseData) {
    return (caseData.timeline || []).map((t, i) => ({ index: i, date: str(t.date), text: str(t.event).replace(/#\[[^\]]+\]/g, "").trim(), cites: (str(t.event).match(/#\[[^\]]+\]/g) || []).map(c => c.slice(2, -1)) }))
      .filter(f => BAD.test(f.text));
  }

  function missing(caseData, { law: l = "US", today = todayIso() } = {}) {
    const out = [];
    const f = state(caseData);
    if (!finalOn(caseData)) out.push("Enter the date the judgment or dismissal was entered; the time runs from it.");
    deadlines(caseData, l).forEach(d => { if (d.due && d.due < today && !f.filedOn) out.push(`The time under ${d.cite} ended on ${d.due}.`); });
    const t = totals(caseData);
    if (!t.count) out.push("No fees or expenses to claim yet. Add them under Time and costs, each with its receipt.");
    if (t.fees) out.push("Attorney's fees are for a lawyer's work. A party without a lawyer usually can't recover fees for their own time, though expenses may be recoverable.");
    if (lawOf(l) === "US" && chosen(caseData, l).some(g => g.id === "rule54") && !f.basis) out.push("Name the statute, rule or contract clause that allows fees; Rule 54(d)(2) needs one.");
    if (chosen(caseData, l).some(g => g.id !== "rule54") && !f.facts.length) out.push("Pick the facts that show bad faith, delay or a claim or defense without basis.");
    return out;
  }

  const table = (caseData, exhibitOf) => {
    const cell = "border:1px solid #000;padding:4px 6px;";
    const inc = lines(caseData).filter(l => l.included);
    const rows = inc.map(l => { const ex = exhibitOf(l.receipt); return `<tr><td style="${cell}">${esc(l.date)}</td><td style="${cell}">${l.kind === "fee" ? `Fees (${l.hours} h${l.who ? `, ${esc(l.who)}` : ""})` : esc(l.category)}</td><td style="${cell}">${esc(l.description)}</td><td style="${cell}">${esc(ex)}</td><td style="${cell}text-align:right;">${money(l.amount)}</td></tr>`; }).join("");
    const t = totals(caseData);
    return `<table style="border-collapse:collapse;width:100%;font-size:11pt;"><thead><tr><th style="${cell}">Date</th><th style="${cell}">Kind</th><th style="${cell}">Description</th><th style="${cell}">Receipt</th><th style="${cell}">Amount</th></tr></thead>
      <tbody>${rows}${t.fees ? `<tr><td colspan="4" style="${cell}">Fees</td><td style="${cell}text-align:right;">${money(t.fees)}</td></tr>` : ""}${t.expenses ? `<tr><td colspan="4" style="${cell}">Expenses</td><td style="${cell}text-align:right;">${money(t.expenses)}</td></tr>` : ""}<tr><td colspan="4" style="${cell}font-weight:bold;">Total</td><td style="${cell}text-align:right;font-weight:bold;">${money(t.total)}</td></tr></tbody></table>`;
  };

  function motionHtml(caseData, { law: l = "US", role = "Plaintiff", other = "Defendant", exhibitOf = () => "" } = {}) {
    const f = state(caseData), on = finalOn(caseData), t = totals(caseData);
    const gs = deadlines(caseData, l);
    const facts = f.facts.map(i => (caseData.timeline || [])[i]).filter(Boolean);
    return `<p>${esc(role)} moves under ${gs.map(g => esc(g.cite)).join(" and ")} for an award of ${t.fees ? "attorney's fees and " : ""}expenses of litigation against ${esc(other)} in the amount of ${money(t.total)}.</p>
      ${on ? `<p>${lawOf(l) === "GA" ? "Final disposition" : "Judgment"} was entered on ${esc(on)}. This motion is filed within the time allowed.</p>` : ""}
      ${f.basis ? `<p><strong>Basis for the award.</strong> ${esc(f.basis)}</p>` : ""}
      ${gs.map(g => `<p><strong>${esc(g.label)} (${esc(g.cite)}).</strong> ${esc(g.explain)}</p>`).join("")}
      ${facts.length ? `<p><strong>The conduct.</strong></p><ol>${facts.map(x => `<li>${x.date ? `${esc(x.date)}: ` : ""}${esc(str(x.event).replace(/#\[([^\]]+)\]/g, "($1)").trim())}</li>`).join("")}</ol>` : ""}
      <p><strong>The amount.</strong> The ${t.fees ? "fees and " : ""}expenses below were reasonably and necessarily incurred because of that conduct, as shown in the declaration filed with this motion.</p>
      ${table(caseData, exhibitOf)}
      <p>${esc(role)} asks the Court to award ${money(t.total)} against ${esc(other)}${lawOf(l) === "GA" ? " and, if the Court finds it helpful, to hold an evidentiary hearing" : ""}.</p>`;
  }

  function declarationHtml(caseData, { law: l = "US", name = "", exhibitOf = () => "" } = {}) {
    const sig = lawOf(l) === "GA" ? `<p>Sworn to and subscribed before me this ____ day of __________, 20__.</p><p>______________________________<br>Notary Public</p>` : `<p>I declare under penalty of perjury that the foregoing is true and correct.</p>`;
    return `<p>I, ${esc(name || "[name]")}, state:</p>
      <ol><li>I have personal knowledge of the fees and expenses listed below, which were incurred in this case.</li>
      <li>Each was reasonable and necessary. Receipts are attached where listed.</li></ol>
      ${table(caseData, exhibitOf)}${sig}
      <p>Date: ____________</p><p>______________________________<br>${esc(name)}</p>`;
  }

  function proposedOrderHtml(caseData, { law: l = "US", role = "Plaintiff", other = "Defendant" } = {}) {
    const gs = deadlines(caseData, l);
    return `<p>Having considered ${esc(role)}'s motion for fees and expenses under ${gs.map(g => esc(g.cite)).join(" and ")}, the Court finds that an award is warranted and ORDERS ${esc(other)} to pay ${esc(role)} ${money(totals(caseData).total)} within ______ days.</p>
      <p>SO ORDERED this ____ day of __________, 20__.</p><p>______________________________<br>Judge</p>`;
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso() } = {}) {
    const f = state(caseData);
    if (f.filedOn || !totals(caseData).count) return [];
    return deadlines(caseData, l).filter(d => d.due && d.due >= today).map(d => ({ id: `fees-${d.id}`, type: "motion", kind: "fees", title: `Motion for fees and expenses (${d.cite})`, due: d.due,
      rule: `${d.days} days after ${lawOf(l) === "GA" ? "final disposition" : "judgment"} (${d.cite}); check your court's rules`, steps: ["Itemize fees and expenses with receipts.", "Pick the facts showing the conduct.", "File the motion, declaration and proposed order."], servedOn: finalOn(caseData), method: "", count: 1, done: false }));
  }

  return { GROUNDS, state, set, finalOn, grounds, deadlines, lines, totals, factCandidates, missing, motionHtml, declarationHtml, proposedOrderHtml, deadlineEntries, lawOf };
});
