// Tax-time packet (#1117, part of #1071). At year end, gathers the records a tax preparer usually asks for from the
// areas that already hold them: money in and out by category (Expenses), mileage (Vehicle log), pay periods (Hours and
// pay), equipment bought, sold and repaired (Equipment), program payments (Farm programs), sales settlements (Grain and
// livestock sales) and insurance premiums. Builds a cover summary, one CSV per area and a list of what's missing.
// Records only: it doesn't say what is deductible, which form a number goes on, or how to file.
// Pure logic: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TaxPacket = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => { try { return isNode ? require(`./${file}`) : self[name]; } catch { return null; } };
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === "object" ? v : {});
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = c => `${c < 0 ? "-" : ""}$${(Math.abs(Math.round(Number(c) || 0)) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const dollars = c => (Math.round(Number(c) || 0) / 100).toFixed(2);
  const cell = v => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csvOf = rows => rows.map(r => r.map(cell).join(",")).join("\n") + "\n";
  const inYear = (d, y) => str(d).startsWith(String(y));

  /** Years that have any dated record in these areas, newest first */
  function years(caseData) {
    const c = obj(caseData), ys = new Set();
    const add = d => { const y = str(d).slice(0, 4); if (/^\d{4}$/.test(y)) ys.add(y); };
    arr(obj(c.payments).lines).forEach(l => add(l.date));
    arr(c.vehicleTrips).forEach(t => add(t.on));
    arr(obj(c.payrollRecords).periods).forEach(p => add(p.paidOn || p.to));
    arr(c.equipment).forEach(e => { add(e.bought); add(e.gone); arr(e.log).forEach(l => add(l.date)); });
    arr(obj(c.farmPrograms).programs).forEach(p => arr(p.payments).forEach(x => add(x.on)));
    arr(obj(c.farmMarketing).settlements).forEach(s => add(s.on));
    arr(obj(c.sales).entries).forEach(e => add(e && e.on));
    arr(c.taxForms).forEach(f => { if (/^\d{4}$/.test(str(f.year))) ys.add(str(f.year)); });
    return [...ys].sort().reverse();
  }

  function money_(c, y) {
    const X = mod("expenses", "Expenses"); if (!X) return null;
    const s = X.yearSummary(c, y);
    return { income: s.income, expenses: s.expenses, byCategory: s.byCategory, unsorted: s.unsorted, csv: s.income || s.expenses ? X.csv(c, y) : "" };
  }
  function mileage(c, y) {
    const V = mod("vehicle-log", "VehicleLog"); if (!V) return null;
    const t = V.totals(c, { year: y }), name = id => (V.vehicles(c).find(v => v.id === id) || {}).name || id;
    const rows = Object.entries(t).map(([id, o]) => ({ vehicle: name(id), trips: o.trips, miles: o.miles, business: o.business, personal: o.personal }));
    return { rows, csv: rows.length ? V.tripsCsv(c, { year: y }) : "" };
  }
  function payroll(c, y) {
    const p = obj(c.payrollRecords), workers = arr(p.workers);
    const periods = arr(p.periods).filter(x => inYear(x.paidOn || x.to, y));
    const by = new Map();
    for (const x of periods) {
      const w = workers.find(v => v.id === x.workerId) || { name: x.workerId };
      const o = by.get(x.workerId) || { worker: w.name, periods: 0, gross: 0, deductions: 0, noStub: 0 };
      o.periods++; o.gross += Number(x.gross) || 0; o.deductions += Number(x.deductions) || 0; if (!x.stub) o.noStub++;
      by.set(x.workerId, o);
    }
    const rows = [...by.values()];
    const csv = periods.length ? csvOf([["Worker", "From", "To", "Paid on", "Gross", "Deductions", "Net", "Stub"], ...periods.sort((a, b) => str(a.from).localeCompare(str(b.from))).map(x => [(workers.find(v => v.id === x.workerId) || {}).name || x.workerId, x.from, x.to, x.paidOn, dollars(x.gross), dollars(x.deductions), dollars((Number(x.gross) || 0) - (Number(x.deductions) || 0)), x.stub ? "yes" : "no"])]) : "";
    return { rows, csv };
  }
  function equipment(c, y) {
    const items = arr(c.equipment).filter(e => e && e.name);
    const bought = items.filter(e => inYear(e.bought, y)).map(e => ({ name: e.name, on: e.bought, price: Number(e.price) || 0, from: e.from }));
    const gone = items.filter(e => inYear(e.gone, y)).map(e => ({ name: e.name, on: e.gone }));
    const upkeep = items.flatMap(e => arr(e.log).filter(l => inYear(l.date, y) && Number(l.cost) > 0).map(l => ({ name: e.name, on: l.date, what: l.what, text: l.text, cost: Number(l.cost) })));
    const rows = [...bought.map(b => [b.on, b.name, "bought", b.from, dollars(b.price)]), ...gone.map(g => [g.on, g.name, "sold or gone", "", ""]), ...upkeep.map(u => [u.on, u.name, u.what || "upkeep", u.text, dollars(u.cost)])].sort((a, b) => str(a[0]).localeCompare(str(b[0])));
    return { bought, gone, upkeep, upkeepTotal: upkeep.reduce((s, u) => s + u.cost, 0), csv: rows.length ? csvOf([["Date", "Item", "What", "Detail", "Amount"], ...rows]) : "" };
  }
  function programs(c, y) {
    const ps = arr(obj(c.farmPrograms).programs);
    const rows = ps.flatMap(p => arr(p.payments).filter(x => inYear(x.on, y)).map(x => ({ program: p.name || p.number || p.id, agency: p.agency, on: x.on, amount: Number(x.amount) || 0, note: x.note })));
    return { rows, total: rows.reduce((s, r) => s + r.amount, 0), csv: rows.length ? csvOf([["Date", "Program", "Agency", "Amount", "Note"], ...rows.map(r => [r.on, r.program, r.agency, dollars(r.amount), r.note])]) : "" };
  }
  function sales(c, y) {
    const m = obj(c.farmMarketing), cs = arr(m.contracts);
    const rows = arr(m.settlements).filter(s => inYear(s.on, y)).map(s => { const k = cs.find(x => x.id === s.contractId) || {}; return { on: s.on, buyer: k.buyer || "", commodity: k.commodity || "", gross: Number(s.gross) || 0, discounts: Number(s.discounts) || 0, paidOn: s.paidOn || "" }; });
    return { rows, gross: rows.reduce((s, r) => s + r.gross, 0), discounts: rows.reduce((s, r) => s + r.discounts, 0), csv: rows.length ? csvOf([["Settled on", "Buyer", "Commodity", "Gross", "Discounts", "Net", "Paid on"], ...rows.map(r => [r.on, r.buyer, r.commodity, dollars(r.gross), dollars(r.discounts), dollars(r.gross - r.discounts), r.paidOn])]) : "" };
  }
  /** Counter sales (#1320): the sales log's year by month */
  function counter(c, y) {
    const S = mod("sales", "Sales"); if (!S) return null;
    const o = { from: `${y}-01-01`, to: `${y}-12-31` }, t = S.totals(c, o);
    return { sales: t.sales, total: t.total, cash: t.cash, card: t.card, other: t.other, months: S.byMonth(c, o).reverse(), csv: t.sales ? S.csv(c, { year: y }) : "" };
  }
  function insurance(c) {
    const I = mod("insurance-policies", "InsurancePolicies"); if (!I) return { rows: [], csv: "" };
    const rows = I.list(c).filter(p => p.premium).map(p => ({ policy: `${I.KINDS[p.kind] || p.kind}: ${p.carrier}`, premium: p.premium, every: p.every || 12, cancelledOn: p.cancelledOn }));
    return { rows, csv: rows.length ? csvOf([["Policy", "Premium per term", "Term (months)", "Cancelled on"], ...rows.map(r => [r.policy, dollars(r.premium), r.every, r.cancelledOn])]) : "" };
  }

  function forms(c, y) {
    const T = mod("tax-forms", "TaxForms"); if (!T) return null;
    return T.forYear(c, y);
  }

  /** Everything for one year: { year, money, mileage, payroll, equipment, programs, sales, insurance, missing[], files[] } */
  function build(caseData, year, { farm = true } = {}) {
    const c = obj(caseData), y = String(year || "");
    if (!/^\d{4}$/.test(y)) return { error: "Choose a year, like 2026." };
    const safe = f => { try { return f(); } catch { return null; } };
    const out = { year: y, money: safe(() => money_(c, y)), mileage: safe(() => mileage(c, y)), payroll: safe(() => payroll(c, y)), equipment: safe(() => equipment(c, y)), insurance: safe(() => insurance(c)), forms: safe(() => forms(c, y)), counter: safe(() => counter(c, y)) };
    if (farm) { out.programs = safe(() => programs(c, y)); out.sales = safe(() => sales(c, y)); }
    const missing = [];
    if (out.money && out.money.unsorted.count) missing.push(`${out.money.unsorted.count} money line${out.money.unsorted.count === 1 ? " has" : "s have"} no category yet (${money(out.money.unsorted.total)}).`);
    if (out.money && !out.money.income && !out.money.expenses) missing.push(`No money lines dated ${y}. Add statements or receipts in Money.`);
    const noStub = out.payroll ? out.payroll.rows.reduce((s, r) => s + r.noStub, 0) : 0;
    if (noStub) missing.push(`${noStub} pay period${noStub === 1 ? " has" : "s have"} no pay stub attached.`);
    if (out.equipment && out.equipment.bought.some(b => !b.price)) missing.push("Equipment bought this year with no price entered.");
    if (out.sales && out.sales.rows.some(r => !r.paidOn)) missing.push("A sales settlement has no paid date.");
    if (out.forms && out.forms.unconfirmed) missing.push(`${out.forms.unconfirmed} tax form${out.forms.unconfirmed === 1 ? " was" : "s were"} read but not checked and confirmed yet.`);
    if (out.forms && out.forms.duplicates.length) missing.push(`Possibly the same form twice: ${out.forms.duplicates.join("; ")}.`);
    const files = [["expenses", out.money], ["mileage", out.mileage], ["payroll", out.payroll], ["equipment", out.equipment], ["program-payments", out.programs], ["sales", out.sales], ["counter-sales", out.counter], ["insurance", out.insurance], ["tax-forms", out.forms]]
      .filter(([, s]) => s && s.csv).map(([n, s]) => ({ name: `${n}-${y}.csv`, text: s.csv }));
    return { ...out, missing, files };
  }

  /** The cover page */
  function coverHtml(p, { owner = "" } = {}) {
    if (!p || p.error) return "";
    const sec = (t, body) => `<h3>${esc(t)}</h3>${body}`;
    const ul = items => (items.length ? `<ul>${items.map(i => `<li>${i}</li>`).join("")}</ul>` : "<p>[None for this year.]</p>");
    let h = `<h2>Records for ${esc(p.year)}${owner ? `: ${esc(owner)}` : ""}</h2><p>Gathered from what was recorded. Totals are sums of the entries; categories are the ones chosen in Money.</p>`;
    if (p.money) h += sec("Money in and out", `<p>Money in: <strong>${money(p.money.income)}</strong> · Money out: <strong>${money(p.money.expenses)}</strong></p>` + ul([...p.money.byCategory.map(c => `${esc(c.category)}: ${money(c.total)} (${c.count})`), ...(p.money.unsorted.count ? [`Not sorted: ${money(p.money.unsorted.total)} (${p.money.unsorted.count})`] : [])]));
    if (p.mileage) h += sec("Mileage", ul(p.mileage.rows.map(r => `${esc(r.vehicle)}: ${r.miles} miles in ${r.trips} trip${r.trips === 1 ? "" : "s"} (marked business ${r.business}, personal ${r.personal})`)));
    if (p.payroll) h += sec("Pay", ul(p.payroll.rows.map(r => `${esc(r.worker)}: ${r.periods} pay period${r.periods === 1 ? "" : "s"}, gross ${money(r.gross)}, deductions ${money(r.deductions)}`)));
    if (p.equipment) h += sec("Equipment", ul([...p.equipment.bought.map(b => `Bought ${esc(b.on)}: ${esc(b.name)}${b.price ? `, ${money(b.price)}` : ""}${b.from ? ` from ${esc(b.from)}` : ""}`), ...p.equipment.gone.map(g => `Sold or gone ${esc(g.on)}: ${esc(g.name)}`), ...(p.equipment.upkeep.length ? [`Repairs and service: ${money(p.equipment.upkeepTotal)} in ${p.equipment.upkeep.length} entr${p.equipment.upkeep.length === 1 ? "y" : "ies"}`] : [])]));
    if (p.programs) h += sec("Program payments", p.programs.rows.length ? `<p>Total received: <strong>${money(p.programs.total)}</strong></p>${ul(p.programs.rows.map(r => `${esc(r.on)} ${esc(r.program)}${r.agency ? ` (${esc(r.agency)})` : ""}: ${money(r.amount)}`))}` : ul([]));
    if (p.sales) h += sec("Sales settlements", p.sales.rows.length ? `<p>Gross ${money(p.sales.gross)} · discounts ${money(p.sales.discounts)} · net ${money(p.sales.gross - p.sales.discounts)}</p>` : ul([]));
    if (p.counter && p.counter.sales) h += sec("Counter sales", `<p>${p.counter.sales} sale${p.counter.sales === 1 ? "" : "s"} recorded in the sales log: <strong>${money(p.counter.total)}</strong> (cash ${money(p.counter.cash)}, card ${money(p.counter.card)}${p.counter.other ? `, other ${money(p.counter.other)}` : ""})</p>` + ul(p.counter.months.map(m => `${esc(m.month)}: ${money(m.total)} in ${m.sales} sale${m.sales === 1 ? "" : "s"}`)));
    if (p.insurance) h += sec("Insurance premiums", ul(p.insurance.rows.map(r => `${esc(r.policy)}: ${money(r.premium)} every ${r.every} month${r.every === 1 ? "" : "s"}${r.cancelledOn ? `, cancelled ${esc(r.cancelledOn)}` : ""}`)));
    if (p.forms && p.forms.byForm.length) h += sec("Tax forms received", ul(p.forms.byForm.map(o => `${esc(o.form)} × ${o.count}: ${o.boxes.map(b => `box ${esc(b.box)} (${esc(b.label)}) ${money(b.total)}`).join("; ")}`)));
    if (p.missing.length) h += sec("Still to fill in", ul(p.missing.map(esc)));
    if (p.files.length) h += sec("Files", ul(p.files.map(f => esc(f.name))));
    return h + "<p><em>These are records, not tax advice. Whether and where anything goes on a return is for you or your tax preparer to decide.</em></p>";
  }

  function summaryText(p) {
    if (!p || p.error) return p ? p.error : "";
    const parts = [];
    if (p.money) parts.push(`money in ${money(p.money.income)}, out ${money(p.money.expenses)}`);
    if (p.mileage && p.mileage.rows.length) parts.push(`${p.mileage.rows.reduce((s, r) => s + r.miles, 0)} miles logged`);
    if (p.payroll && p.payroll.rows.length) parts.push(`${p.payroll.rows.length} worker${p.payroll.rows.length === 1 ? "" : "s"} paid`);
    if (p.programs && p.programs.rows.length) parts.push(`program payments ${money(p.programs.total)}`);
    if (p.forms && p.forms.byForm.length) parts.push(`${p.forms.byForm.reduce((s, o) => s + o.count, 0)} tax form${p.forms.byForm.reduce((s, o) => s + o.count, 0) === 1 ? "" : "s"} received`);
    if (p.sales && p.sales.rows.length) parts.push(`${p.sales.rows.length} sales settlement${p.sales.rows.length === 1 ? "" : "s"}`);
    return `${p.year}: ${parts.join("; ") || "nothing recorded"}.${p.missing.length ? ` Still to fill in: ${p.missing.join(" ")}` : ""}`;
  }

  return { years, build, coverHtml, summaryText, money };
});
