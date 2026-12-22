// Function Module: openSalesLog (#1320). The sales log's window: add a sale (items and prices come from the channel
// board's price list), totals by day, month and item, edit, remove, and a CSV. Logic in sales.js.

window.openSalesLog = function openSalesLog() {
  const content = document.createElement("div");
  content.className = "sales-log";
  const done = openDialog({ title: "Sales log", content, actions: [{ label: "Close", value: null }] });
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  let error = "", editing = "", view = "days", shown = 40;
  const prices = () => ChannelBoard.read(caseData).prices;
  const longDay = d => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const monthName = m => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const split = t => [t.cash ? `cash ${Sales.money(t.cash)}` : "", t.card ? `card ${Sales.money(t.card)}` : "", t.other ? `other ${Sales.money(t.other)}` : ""].filter(Boolean).join(" · ");

  const render = () => {
    const all = Sales.list(caseData), t = today();
    const day = Sales.totals(caseData, { from: t, to: t }), month = Sales.totals(caseData, { from: `${t.slice(0, 7)}-01`, to: `${t.slice(0, 7)}-31` });
    const e = editing ? all.find(x => x.id === editing) : null;
    const table = view === "days" ? Sales.byDay(caseData).map(d => [longDay(d.on), d.sales, Sales.money(d.total), split(d)])
      : view === "months" ? Sales.byMonth(caseData).map(m => [monthName(m.month), m.sales, Sales.money(m.total), split(m)])
      : Sales.byItem(caseData).map(i => [i.item, i.sales, Sales.money(i.total), `${i.qty.toLocaleString()} sold`]);
    content.innerHTML = `
      <p class="sl-intro">What sold, day by day: the item, how many, the price at the time and how it was paid. Tap items sold on your phone with the <strong>Stand board</strong> phone app, or add them here. It's a record of your sales; it doesn't work out any tax.</p>
      <div class="sl-tiles"><div><span>Today</span><strong data-sl-today>${esc(Sales.money(day.total))}</strong><small>${day.sales} sale${day.sales === 1 ? "" : "s"}</small></div>
        <div><span>This month</span><strong data-sl-month>${esc(Sales.money(month.total))}</strong><small>${month.sales} sale${month.sales === 1 ? "" : "s"}</small></div>
        <div><span>All</span><strong>${esc(Sales.money(Sales.totals(caseData).total))}</strong><small>${all.length} sale${all.length === 1 ? "" : "s"}</small></div></div>

      <h3>${e ? `Change sale ${esc(e.id)}` : "Add a sale"}</h3>
      <div class="sl-form">
        <label>Day <input type="date" data-sl-on value="${esc(e ? e.on : t)}" max="${t}"></label>
        <label>Item <input type="text" data-sl-item maxlength="80" list="slItems" autocomplete="off" value="${esc(e ? e.item : "")}" placeholder="Eggs"></label>
        <datalist id="slItems">${prices().map(p => `<option value="${esc(p.item)}"></option>`).join("")}</datalist>
        <label>How many <input type="text" data-sl-qty inputmode="decimal" maxlength="9" value="${esc(e ? e.qty : "1")}"></label>
        <label>Price for one <input type="text" data-sl-price inputmode="decimal" maxlength="12" value="${esc(e ? (e.cents / 100).toFixed(2) : "")}" placeholder="5.00"></label>
        <label>Paid by <select data-sl-paid>${Object.entries(Sales.PAID).map(([k, l]) => `<option value="${k}"${(e ? e.paid : "cash") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="sl-wide">Note <input type="text" data-sl-note maxlength="200" value="${esc(e ? e.note : "")}" placeholder="Optional"></label>
      </div>
      ${error ? `<p class="sl-error" role="alert">${esc(error)}</p>` : ""}
      <div class="sl-row"><button type="button" class="btn btn-primary" data-sl-save>${e ? "Save the change" : "Add the sale"}</button>${e ? `<button type="button" class="btn" data-sl-cancel>Cancel</button>` : ""}</div>

      <h3>Totals</h3>
      ${all.length ? `<div class="sl-row" role="group" aria-label="Totals by">${[["days", "By day"], ["months", "By month"], ["items", "By item"]].map(([k, l]) => `<button type="button" class="btn${view === k ? " btn-primary" : ""}" data-sl-view="${k}" aria-pressed="${view === k}">${l}</button>`).join("")}
          <button type="button" class="btn" data-sl-csv>Download as a spreadsheet (CSV)</button></div>
        <table class="sl-table" data-sl-totals><thead><tr><th scope="col">${view === "items" ? "Item" : view === "months" ? "Month" : "Day"}</th><th scope="col">Sales</th><th scope="col">Total</th><th scope="col">${view === "items" ? "How many" : "Paid by"}</th></tr></thead>
          <tbody>${table.slice(0, 60).map(r => `<tr>${r.map((c, i) => `<td${i === 1 || i === 2 ? ' class="sl-num"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : `<p class="muted">No sales yet. Add the first one above, or set up the Stand board phone app (File → Phone apps).</p>`}

      ${all.length ? `<h3>Each sale</h3>
        <table class="sl-table" data-sl-entries><thead><tr><th scope="col">Day</th><th scope="col">Item</th><th scope="col">How many</th><th scope="col">Price</th><th scope="col">Total</th><th scope="col">Paid by</th><th scope="col"><span class="sr-only">Change</span></th></tr></thead>
          <tbody>${all.slice(0, shown).map(x => `<tr data-id="${esc(x.id)}"><td>${esc(x.on)}</td><td>${esc(x.item)}${x.note ? `<br><small>${esc(x.note)}</small>` : ""}${x.by !== "you" ? `<br><small>${esc(Sales.BY[x.by])}</small>` : ""}</td><td class="sl-num">${esc(x.qty.toLocaleString())}${x.unit ? ` ${esc(x.unit)}` : ""}</td><td class="sl-num">${esc(Sales.money(x.cents))}</td><td class="sl-num">${esc(Sales.money(x.total))}</td><td>${esc(Sales.PAID[x.paid])}</td>
            <td class="sl-acts"><button type="button" class="btn btn-small" data-sl-edit aria-label="Change sale ${esc(x.id)}: ${esc(x.item)}">Change</button> <button type="button" class="btn btn-small" data-sl-remove aria-label="Remove sale ${esc(x.id)}: ${esc(x.item)}">Remove</button></td></tr>`).join("")}</tbody></table>
        ${all.length > shown ? `<button type="button" class="btn" data-sl-more>Show ${Math.min(40, all.length - shown)} more (${all.length - shown} not shown)</button>` : ""}` : ""}`;
  };

  content.addEventListener("input", ev => {
    // picking an item on the price list fills in its price
    if (!ev.target.matches("[data-sl-item]")) return;
    const p = prices().find(x => x.item.toLowerCase() === ev.target.value.trim().toLowerCase());
    const price = content.querySelector("[data-sl-price]");
    if (p && !price.value) price.value = (p.price / 100).toFixed(2);
  });
  content.addEventListener("click", async ev => {
    const t = ev.target;
    const id = (t.closest("tr[data-id]") || {}).dataset?.id;
    if (t.closest("[data-sl-save]")) {
      const v = s => content.querySelector(s).value;
      const item = v("[data-sl-item]").trim();
      const p = prices().find(x => x.item.toLowerCase() === item.toLowerCase());
      const fields = { on: v("[data-sl-on]"), item: p ? p.item : item, qty: v("[data-sl-qty]"), price: v("[data-sl-price]"), unit: p ? p.unit : (editing ? undefined : ""), paid: v("[data-sl-paid]"), note: v("[data-sl-note]") };
      const r = editing ? Sales.edit(caseData, editing, fields) : Sales.add(caseData, fields);
      if (r.error) { error = r.error; render(); return; }
      error = ""; editing = ""; saveCaseState(); render();
      content.querySelector("[data-sl-item]").focus();
      return;
    }
    if (t.closest("[data-sl-cancel]")) { editing = ""; error = ""; render(); return; }
    if (t.closest("[data-sl-edit]") && id) { editing = id; error = ""; render(); content.querySelector("[data-sl-qty]").focus(); return; }
    if (t.closest("[data-sl-remove]") && id) {
      const x = Sales.list(caseData).find(s => s.id === id);
      if (!x || !(await confirmDialog({ title: "Remove this sale?", message: `${x.on}: ${x.qty} × ${x.item}, ${Sales.money(x.total)}. It comes off the log and the totals.`, confirmLabel: "Remove" }))) return;
      Sales.remove(caseData, id); if (editing === id) editing = ""; saveCaseState(); render(); return;
    }
    if (t.closest("[data-sl-view]")) { view = t.closest("[data-sl-view]").dataset.slView; render(); return; }
    if (t.closest("[data-sl-more]")) { shown += 40; render(); return; }
    if (t.closest("[data-sl-csv]")) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([Sales.csv(caseData)], { type: "text/csv" }));
      a.download = "sales-log.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  });
  render();
  return done;
};
