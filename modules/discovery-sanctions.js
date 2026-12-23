// Discovery sanctions (#644): after the court orders them to answer discovery (a granted motion to compel, or any
// discovery order with a date to comply), track whether they did, then draft a motion for the expenses of the motion
// (Fed. R. Civ. P. 37(a)(5)(A); O.C.G.A. § 9-11-37(a)(4)) or, when the order was not followed, a motion for sanctions
// (37(b)(2)(A); § 9-11-37(b)(2)) with the history of the dispute and a proposed order. Pure logic shared with tests.
//
//   caseData.discoveryOrders = [{ id, title, enteredOn, complyBy, requests: [deficiency keys], complied: "" | "yes" |
//     "partly" | "no", compliedOn, note, expensesAwarded, sanctions: [SANCTIONS id], filedOn }]
//
//   DiscoverySanctions.add(caseData, fields) -> order | { error }; edit(caseData, id, fields); remove(caseData, id)
//   DiscoverySanctions.list(caseData) / find(caseData, id)
//   DiscoverySanctions.status(order, today) -> { state: "waiting" | "today" | "overdue" | "complied" | "partly" | "ignored", daysLeft, text }
//   DiscoverySanctions.costs(caseData, order, { include }) -> { entries, total, fees, costs } from Time and costs on or after the dispute began
//   DiscoverySanctions.rules(law) -> { expenses, sanctions, conference, contempt }
//   DiscoverySanctions.expensesHtml / sanctionsHtml / proposedOrderHtml(caseData, order, opts) -> motion bodies
//   DiscoverySanctions.deadlineEntries(caseData) -> compliance dates for the deadline list
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DiscoverySanctions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const timeCosts = () => (isNode ? require("./time-costs") : self.TimeCosts);
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  let seq = 0;

  const RULES = {
    US: { expenses: "Fed. R. Civ. P. 37(a)(5)(A)", sanctions: "Fed. R. Civ. P. 37(b)(2)(A)", sanctionsExpenses: "Fed. R. Civ. P. 37(b)(2)(C)", conference: "Fed. R. Civ. P. 37(a)(1)" },
    GA: { expenses: "O.C.G.A. § 9-11-37(a)(4)(A)", sanctions: "O.C.G.A. § 9-11-37(b)(2)", sanctionsExpenses: "O.C.G.A. § 9-11-37(b)(2)", conference: "Uniform Superior Court Rule 6.4(B)" }
  };
  const rules = law => RULES[str(law).toUpperCase()] || RULES.US;

  /** What a court can order when a discovery order is not obeyed, mildest first (the list in Rule 37(b)(2)(A)) */
  const SANCTIONS = {
    expenses: { label: "Pay the expenses caused by not obeying", order: "pay the reasonable expenses, including any attorney's fees, caused by the failure to obey the Court's order" },
    established: { label: "Treat certain facts as established", order: "treat the following matters as established for purposes of this action: [list the facts]" },
    preclude: { label: "Bar them from supporting or opposing certain claims or using certain evidence", order: "bar the disobedient party from supporting or opposing the designated claims or defenses, or from introducing the designated matters in evidence: [list them]" },
    strike: { label: "Strike their pleadings in whole or in part", order: "strike the disobedient party's pleadings in whole or in part" },
    stay: { label: "Stay their part of the case until they obey", order: "stay further proceedings until the order is obeyed" },
    terminating: { label: "Dismiss their claims or enter a default against them", order: "dismiss the action or proceeding in whole or in part, or render a default judgment against the disobedient party" },
    contempt: { label: "Hold them in contempt", order: "treat the failure to obey as contempt of court" }
  };
  const COMPLIED = { "": "Not checked yet", yes: "They complied", partly: "They complied in part", no: "They did not comply" };

  function list(caseData) {
    if (!Array.isArray(caseData.discoveryOrders)) caseData.discoveryOrders = [];
    caseData.discoveryOrders = caseData.discoveryOrders.filter(o => o && typeof o === "object");
    return caseData.discoveryOrders;
  }
  const find = (caseData, id) => list(caseData).find(o => o.id === id) || null;

  function clean(o, f) {
    if ("title" in f) o.title = str(f.title).trim().slice(0, 300) || "Order on motion to compel";
    if ("enteredOn" in f) o.enteredOn = iso(f.enteredOn);
    if ("complyBy" in f) o.complyBy = iso(f.complyBy);
    if ("requests" in f) o.requests = (Array.isArray(f.requests) ? f.requests : []).map(str).filter(Boolean);
    if ("complied" in f) o.complied = str(f.complied) in COMPLIED ? str(f.complied) : "";
    if ("compliedOn" in f) o.compliedOn = iso(f.compliedOn);
    if ("note" in f) o.note = str(f.note).trim().slice(0, 4000);
    if ("expensesAwarded" in f) o.expensesAwarded = !!f.expensesAwarded;
    if ("sanctions" in f) o.sanctions = (Array.isArray(f.sanctions) ? f.sanctions : []).filter(s => SANCTIONS[s]);
    if ("filedOn" in f) o.filedOn = iso(f.filedOn);
    return o;
  }

  function add(caseData, fields = {}) {
    if (!iso(fields.enteredOn)) return { error: "Enter the date the order was entered." };
    const o = clean({ id: `dso-${Date.now().toString(36)}-${(seq++).toString(36)}`, title: "", enteredOn: "", complyBy: "", requests: [], complied: "", compliedOn: "", note: "", expensesAwarded: false, sanctions: [], filedOn: "" }, { title: "", ...fields });
    list(caseData).push(o);
    return o;
  }
  function edit(caseData, id, fields = {}) {
    const o = find(caseData, id);
    if (!o) return { error: `No discovery order ${id}.` };
    return clean(o, fields);
  }
  function remove(caseData, id) {
    const all = list(caseData);
    const i = all.findIndex(o => o.id === id);
    if (i < 0) return false;
    all.splice(i, 1);
    return true;
  }

  const fmtDate = d => { if (!iso(d)) return ""; const [y, m, day] = d.split("-").map(Number); return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${day}, ${y}`; };

  /** Where the order stands on compliance */
  function status(o, today = todayIso()) {
    if (o.complied === "yes") return { state: "complied", daysLeft: null, text: `They complied${o.compliedOn ? ` on ${fmtDate(o.compliedOn)}` : ""}.` };
    if (o.complied === "partly") return { state: "partly", daysLeft: null, text: "They complied only in part. You can ask for sanctions for the rest." };
    if (o.complied === "no") return { state: "ignored", daysLeft: null, text: "They did not comply. You can ask for sanctions." };
    if (!o.complyBy) return { state: "waiting", daysLeft: null, text: "Enter the date the order gave them to comply." };
    const daysLeft = daysBetween(today, o.complyBy);
    if (daysLeft > 0) return { state: "waiting", daysLeft, text: `They have until ${fmtDate(o.complyBy)} (${daysLeft} day${daysLeft === 1 ? "" : "s"}).` };
    if (daysLeft === 0) return { state: "today", daysLeft, text: "Their time to comply ends today." };
    return { state: "overdue", daysLeft, text: `Their time to comply ended ${fmtDate(o.complyBy)}. Did they serve complete responses?` };
  }

  /**
   * The expenses of the dispute from Time and costs, from `since` (the first deficiency letter or the motion) on.
   * A person without a lawyer usually can't recover their own time as attorney's fees, so time is left out unless
   * include is "both".
   */
  function costs(caseData, o, { since = "", include = "costs" } = {}) {
    const T = timeCosts();
    const start = iso(since);
    const entries = T.list(caseData).filter(e => (e.kind === "cost" || include === "both") && (!start || !e.date || e.date >= start));
    const fees = entries.filter(e => e.kind === "time").reduce((n, e) => n + T.valueOf(e), 0);
    const cost = entries.filter(e => e.kind === "cost").reduce((n, e) => n + T.valueOf(e), 0);
    return { entries, fees, costs: cost, total: fees + cost };
  }

  const moneyOf = c => damages().money(c);

  function costTable(entries) {
    if (!entries.length) return `<p style="text-indent: 36pt;">[List each expense: the date, what it was for, and the amount, with receipts attached.]</p>`;
    const T = timeCosts();
    const cell = "border: 1px solid #000; padding: 4pt 6pt; text-align: left;";
    return `<table style="width: 100%; border-collapse: collapse; font-size: 11pt; line-height: 1.3;"><thead><tr><th style="${cell}">Date</th><th style="${cell}">Expense</th><th style="${cell}">Amount</th></tr></thead><tbody>
      ${entries.map(e => `<tr><td style="${cell}">${esc(e.date)}</td><td style="${cell}">${esc(e.description || e.category || (e.kind === "time" ? `${e.hours} hours` : ""))}</td><td style="${cell} text-align: right;">${moneyOf(T.valueOf(e))}</td></tr>`).join("")}
      <tr><td colspan="2" style="${cell} font-weight: bold;">Total</td><td style="${cell} text-align: right; font-weight: bold;">${moneyOf(entries.reduce((n, e) => n + T.valueOf(e), 0))}</td></tr></tbody></table>`;
  }

  const p = t => `<p style="text-indent: 36pt;">${t}</p>`;

  /** The motion for the expenses of the motion to compel */
  function expensesHtml(caseData, o, { law = "US", role = "Movant", other = "the opposing party", since = "", include = "costs", history = [] } = {}) {
    const r = rules(law);
    const c = costs(caseData, o, { since, include });
    return [
      p(`${esc(role)} moves the Court under ${esc(r.expenses)} for an award of the reasonable expenses incurred in making the motion to compel that the Court granted in its ${esc(o.title)}, entered ${esc(fmtDate(o.enteredOn))}.`),
      p(`When a motion to compel is granted, or the requested discovery is provided after the motion was filed, the court must, after giving an opportunity to be heard, require the party whose conduct necessitated the motion to pay the movant's reasonable expenses in making it, unless the movant filed before attempting in good faith to obtain the discovery without court action, the opposing party's position was substantially justified, or other circumstances make an award unjust.`),
      history.length ? p(`${esc(role)} tried in good faith to obtain the discovery without court action: ${history.map(esc).join(" ")}`) : p(`[Describe the good-faith efforts to get the discovery before filing the motion.]`),
      p(`${esc(other)}'s position was not substantially justified. [Say why: for example, the responses were served late, contained only boilerplate objections, or were not supplemented after the deficiency letter.]`),
      p(`${esc(role)} incurred the following expenses in making the motion${include === "both" ? "" : ". As a party without a lawyer, " + esc(role) + " seeks only out-of-pocket expenses, not attorney's fees"}:`),
      costTable(c.entries),
      p(`${esc(role)} asks the Court to order ${esc(other)} to pay ${c.total ? moneyOf(c.total) : "[amount]"} within thirty days.`)
    ].join("");
  }

  /** The motion for sanctions when the order was not obeyed */
  function sanctionsHtml(caseData, o, { law = "US", role = "Movant", other = "the opposing party", requests = [], history = [], since = "" } = {}) {
    const r = rules(law);
    const chosen = (o.sanctions && o.sanctions.length ? o.sanctions : ["expenses"]).filter(s => SANCTIONS[s]);
    const c = costs(caseData, o, { since });
    const st = status(o);
    return [
      p(`${esc(role)} moves the Court under ${esc(r.sanctions)} for sanctions against ${esc(other)} for failing to obey the Court's ${esc(o.title)}, entered ${esc(fmtDate(o.enteredOn))}.`),
      p(`The order required ${esc(other)} to ${o.complyBy ? `serve complete responses by ${esc(fmtDate(o.complyBy))}` : "serve complete responses"}${requests.length ? ` to ${requests.map(esc).join(", ")}` : ""}. ${o.complied === "partly" ? `${esc(other)} complied only in part.` : `${esc(other)} did not comply.`}${o.note ? ` ${esc(o.note)}` : ""}${st.state === "overdue" ? " The time to comply has passed." : ""}`),
      history.length ? p(`The history of this dispute: ${history.map(esc).join(" ")}`) : "",
      p(`When a party fails to obey an order to provide discovery, the court may issue further just orders, and must order the disobedient party to pay the reasonable expenses caused by the failure unless the failure was substantially justified or other circumstances make an award unjust${r.sanctionsExpenses && r.sanctionsExpenses !== r.sanctions ? ` (${esc(r.sanctionsExpenses)})` : ""}.`),
      p(`${esc(role)} asks the Court to:`),
      `<ol style="margin-left: 36pt;">${chosen.map(s => `<li>${esc(SANCTIONS[s].order.charAt(0).toUpperCase() + SANCTIONS[s].order.slice(1))}${s === "expenses" && c.total ? ` (${moneyOf(c.total)}, itemized below)` : ""};</li>`).join("")}<li>Order ${esc(other)} to serve complete responses within ten days; and</li><li>Grant any other relief the Court finds just.</li></ol>`,
      chosen.includes("expenses") ? costTable(c.entries) : ""
    ].filter(Boolean).join("");
  }

  function proposedOrderHtml(caseData, o, { kind = "sanctions", other = "the opposing party", role = "Movant", since = "", include = "costs" } = {}) {
    const c = costs(caseData, o, { since, include });
    const lines = kind === "expenses"
      ? [`${esc(role)}'s motion for expenses is GRANTED. ${esc(other)} shall pay ${esc(role)} ${c.total ? moneyOf(c.total) : "$________"} within ____ days of this order.`]
      : [`${esc(role)}'s motion for sanctions is GRANTED.`, ...(o.sanctions && o.sanctions.length ? o.sanctions : ["expenses"]).filter(s => SANCTIONS[s]).map(s => `The Court orders that ${esc(other)} ${esc(SANCTIONS[s].order.replace(/the disobedient party/g, other))}.`), `${esc(other)} shall serve complete responses within ____ days of this order.`];
    return lines.map(p).join("") + p("SO ORDERED this ____ day of ____________, 20__.");
  }

  /** Compliance dates for the deadline list */
  function deadlineEntries(caseData) {
    return list(caseData).filter(o => o.complyBy && !o.complied).map(o => ({
      id: `discovery-order-${o.id}`, type: "court", kind: "discovery-order", title: `Their compliance with ${o.title}`, due: o.complyBy, rule: "",
      steps: [`Entered ${o.enteredOn}. Once the date passes, record whether they complied; if not, you can ask for sanctions.`],
      servedOn: o.enteredOn, method: "", count: 1, done: false
    }));
  }

  return { SANCTIONS, COMPLIED, RULES, rules, list, find, add, edit, remove, status, costs, expensesHtml, sanctionsHtml, proposedOrderHtml, deadlineEntries };
});
