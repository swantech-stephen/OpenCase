// Case -> Payments (issue #278): the payment trail read from bank statements, invoices and receipts in the
// exhibits (or a bank's CSV export tied to its exhibit), its flags, and "Add to Damages". Logic: payments.js.
// The agent's tools (agent-tool-payments.js) call the same functions.

/** Reads every exhibit for statement lines, invoices and receipts; returns the lines added */
window.findPaymentsInExhibits = function findPaymentsInExhibits() {
  const added = Payments.add(caseData, Payments.scanExhibits(CaseDocs.exhibits(caseData) || []));
  if (added.length) saveCaseState();
  return added;
};

/** A bank's CSV export, cited to the exhibit it is (or came with); returns { added } or { error } */
window.importPaymentsCsv = function importPaymentsCsv(text, cite) {
  if (!String(cite || "").trim()) return { error: "Pick the exhibit this CSV is, so each line has a citation." };
  const out = Payments.parseCsv(text, cite);
  if (out.error) return out;
  const added = Payments.add(caseData, out.lines);
  if (added.length) saveCaseState();
  return { added };
};

window.addPaymentsToDamages = function addPaymentsToDamages(ids, category) {
  const added = Payments.toDamages(caseData, ids, category);
  if (added.length) { saveCaseState(); renderAll(); }
  return added;
};

window.openPayments = async function openPayments() {
  const content = document.createElement("div");
  content.className = "payments";
  const done = openDialog({ title: "Payments", content, actions: [{ label: "Close", value: null }] });
  const checked = new Set();
  let note = "";
  let year = "";
  const money = c => Damages.money(c);
  const catOptions = (l) => {
    const names = [Expenses.INCOME, ...Expenses.categories(expenseMatter())];
    if (l.category && !names.includes(l.category)) names.push(l.category);
    return `<option value="">Not sorted</option>${names.map(n => `<option${n === l.category ? " selected" : ""}>${esc(n)}</option>`).join("")}`;
  };

  function yearPart() {
    const years = Expenses.years(caseData);
    if (!years.length) return "";
    if (!years.includes(year)) year = years[0];
    const s = Expenses.yearSummary(caseData, year);
    return `
      <section class="pay-year" aria-label="Money by category for a year">
        <div class="pay-year-head">
          <h3>By category</h3>
          <label>Year <select data-pay-year>${years.map(y => `<option${y === year ? " selected" : ""}>${esc(y)}</option>`).join("")}</select></label>
          <button type="button" class="btn" data-pay-guess>Guess categories</button>
          <button type="button" class="btn" data-pay-year-csv>Download CSV</button>
        </div>
        <p class="pay-year-totals">Money in <strong>${money(s.income)}</strong> · Money out <strong>${money(s.expenses)}</strong> · Difference <strong>${money(s.net)}</strong></p>
        ${s.byCategory.length || s.unsorted.count ? `<table class="pay-year-table"><tbody>
          ${s.byCategory.map(c => `<tr><td>${esc(c.category)}</td><td class="num">${c.count}</td><td class="num">${money(c.total)}</td></tr>`).join("")}
          ${s.unsorted.count ? `<tr class="pay-unsorted"><td>Not sorted</td><td class="num">${s.unsorted.count}</td><td class="num">${money(s.unsorted.total)}</td></tr>` : ""}
        </tbody></table>` : ""}
        <p class="field-hint">Categories are a starting point for organizing. Where each cost goes on a tax return is for you or your tax preparer to decide.</p>
      </section>`;
  }

  function render() {
    const lines = Payments.trail(caseData);
    const flags = Payments.flags(caseData);
    const flagged = new Set(flags.flatMap(f => f.ids));
    const exhibits = CaseDocs.exhibits(caseData) || [];
    content.innerHTML = `
      <p class="pay-intro">Payments, invoices and receipts read from your bank statements and bills, in date order, each with the page it's on.</p>
      <div class="pay-actions">
        <button type="button" class="btn" data-pay-scan>Find in exhibits</button>
        <label class="pay-csv">Import CSV for <select data-pay-csv-exhibit aria-label="Exhibit the CSV is"><option value="">Pick an exhibit</option>${exhibits.map(ex => `<option value="${esc(ex.id)}">${esc(ex.id)}${ex.userDescription ? `: ${esc(String(ex.userDescription).slice(0, 40))}` : ""}</option>`).join("")}</select>
          <input type="file" accept=".csv,text/csv" data-pay-csv aria-label="Bank CSV file"></label>
      </div>
      <details class="pay-hand"><summary>Add a line by hand</summary>
        <div class="pay-hand-row">
          <label>Date <input type="date" data-hand-date></label>
          <label>What <input type="text" data-hand-desc placeholder="Cash for fence posts"></label>
          <label>Amount <input type="text" inputmode="decimal" data-hand-amount placeholder="0.00"></label>
          <label>Kind <select data-hand-kind><option value="payment">Money out</option><option value="deposit">Money in</option></select></label>
          <button type="button" class="btn" data-hand-add>Add</button>
        </div>
      </details>
      ${note ? `<p class="pay-note">${esc(note)}</p>` : ""}
      ${flags.length ? `<ul class="pay-flags">${flags.map(f => `<li class="pay-${f.level}">${esc(f.text)}</li>`).join("")}</ul>` : ""}
      ${lines.length ? `
      <div class="pay-scroll"><table class="pay-table">
        <thead><tr><th><span class="sr-only">Pick</span></th><th>Date</th><th>Description</th><th>Kind</th><th class="num">Amount</th><th class="num">Paid out so far</th><th>Category</th><th>Source</th><th></th></tr></thead>
        <tbody>${lines.map(l => `
          <tr class="${flagged.has(l.id) ? "pay-flagged" : ""}" data-id="${esc(l.id)}">
            <td><input type="checkbox" data-pay-check aria-label="Pick ${esc(l.description)}"${checked.has(l.id) ? " checked" : ""}></td>
            <td>${esc(l.date)}</td><td>${esc(l.description)}</td><td>${esc(Payments.KINDS[l.kind])}</td>
            <td class="num">${money(l.amount)}</td><td class="num">${l.kind === "payment" ? money(l.paidSoFar) : ""}</td>
            <td>${l.kind === "invoice" ? "" : `<select data-pay-cat aria-label="Category for ${esc(l.description)}">${catOptions(l)}</select>`}</td>
            <td>${l.cite ? `<a href="#" data-pay-ref="${esc(l.cite)}">${esc(l.cite)}</a>` : l.source === "you" ? "By hand" : ""}</td>
            <td><button type="button" class="btn-action" data-pay-drop aria-label="Remove">✕</button></td>
          </tr>`).join("")}</tbody>
      </table></div>
      ${MatterType.isCourt(caseData) ? "" : yearPart()}
      <div class="pay-damages" data-court>
        <label>Category <select data-pay-category>${Damages.CATEGORIES.map(c => `<option${c === "Out-of-pocket" ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-primary" data-pay-to-damages${checked.size ? "" : " disabled"}>Add ${checked.size || ""} to Damages</button>
      </div>
      ${MatterType.isCourt(caseData) ? yearPart() : ""}` : `<p>Nothing yet. Press <strong>Find in exhibits</strong> after uploading statements, invoices or receipts, or import a bank's CSV, or add a line by hand.</p>`}`;
  }

  content.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-pay-scan]")) {
      const n = findPaymentsInExhibits().length;
      note = n ? `Found ${n} new line${n === 1 ? "" : "s"}.` : "Nothing new found in the exhibits' text.";
      return render();
    }
    if (t.closest("[data-pay-guess]")) {
      const n = guessExpenseCategories();
      note = n ? `Guessed a category for ${n} line${n === 1 ? "" : "s"}. Check them and change any that are wrong.` : "No new guesses. Pick a category for the rest yourself.";
      return render();
    }
    if (t.closest("[data-pay-year-csv]")) return downloadTaxYearCsv(year);
    if (t.closest("[data-hand-add]")) {
      const q = s => content.querySelector(s).value;
      const out = addPaymentByHand({ date: q("[data-hand-date]"), description: q("[data-hand-desc]"), amount: q("[data-hand-amount]"), kind: q("[data-hand-kind]") });
      note = out.error || `Added ${out.added.description}.`;
      render();
      if (out.error) content.querySelector(".pay-hand").open = true;
      return;
    }
    const ref = t.closest("[data-pay-ref]");
    if (ref) { e.preventDefault(); return goToExhibitRef(ref.dataset.payRef); }
    if (t.closest("[data-pay-drop]")) {
      const id = t.closest("tr").dataset.id;
      const p = Payments.state(caseData);
      p.lines = p.lines.filter(l => l.id !== id);
      checked.delete(id); saveCaseState(); return render();
    }
    if (t.closest("[data-pay-to-damages]")) {
      const added = addPaymentsToDamages([...checked], content.querySelector("[data-pay-category]").value);
      note = added.length ? `Added ${added.length} line${added.length === 1 ? "" : "s"} to Damages (${money(added.reduce((s, l) => s + l.amount, 0))}).` : "Those are already in Damages.";
      checked.clear(); return render();
    }
  });

  content.addEventListener("change", async e => {
    const t = e.target;
    if (t.matches("[data-pay-check]")) {
      const id = t.closest("tr").dataset.id;
      t.checked ? checked.add(id) : checked.delete(id);
      const b = content.querySelector("[data-pay-to-damages]");
      b.disabled = !checked.size; b.textContent = `Add ${checked.size || ""} to Damages`;
      return;
    }
    if (t.matches("[data-pay-cat]")) { setExpenseCategory(t.closest("tr").dataset.id, t.value); return render(); }
    if (t.matches("[data-pay-year]")) { year = t.value; return render(); }
    if (t.matches("[data-pay-csv]") && t.files[0]) {
      const out = importPaymentsCsv(await t.files[0].text(), content.querySelector("[data-pay-csv-exhibit]").value);
      note = out.error || `Imported ${out.added.length} line${out.added.length === 1 ? "" : "s"}.`;
      render();
    }
  });

  render();
  await done;
};
