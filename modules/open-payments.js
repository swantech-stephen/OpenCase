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
  const money = c => Damages.money(c);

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
      ${note ? `<p class="pay-note">${esc(note)}</p>` : ""}
      ${flags.length ? `<ul class="pay-flags">${flags.map(f => `<li class="pay-${f.level}">${esc(f.text)}</li>`).join("")}</ul>` : ""}
      ${lines.length ? `
      <div class="pay-scroll"><table class="pay-table">
        <thead><tr><th><span class="sr-only">Pick</span></th><th>Date</th><th>Description</th><th>Kind</th><th class="num">Amount</th><th class="num">Paid out so far</th><th>Source</th><th></th></tr></thead>
        <tbody>${lines.map(l => `
          <tr class="${flagged.has(l.id) ? "pay-flagged" : ""}" data-id="${esc(l.id)}">
            <td><input type="checkbox" data-pay-check aria-label="Pick ${esc(l.description)}"${checked.has(l.id) ? " checked" : ""}></td>
            <td>${esc(l.date)}</td><td>${esc(l.description)}</td><td>${esc(Payments.KINDS[l.kind])}</td>
            <td class="num">${money(l.amount)}</td><td class="num">${l.kind === "payment" ? money(l.paidSoFar) : ""}</td>
            <td>${l.cite ? `<a href="#" data-pay-ref="${esc(l.cite)}">${esc(l.cite)}</a>` : ""}</td>
            <td><button type="button" class="btn-action" data-pay-drop aria-label="Remove">✕</button></td>
          </tr>`).join("")}</tbody>
      </table></div>
      <div class="pay-damages">
        <label>Category <select data-pay-category>${Damages.CATEGORIES.map(c => `<option${c === "Out-of-pocket" ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-primary" data-pay-to-damages${checked.size ? "" : " disabled"}>Add ${checked.size || ""} to Damages</button>
      </div>` : `<p>Nothing yet. Press <strong>Find in exhibits</strong> after uploading statements, invoices or receipts, or import a bank's CSV.</p>`}`;
  }

  content.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-pay-scan]")) {
      const n = findPaymentsInExhibits().length;
      note = n ? `Found ${n} new line${n === 1 ? "" : "s"}.` : "Nothing new found in the exhibits' text.";
      return render();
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
    if (t.matches("[data-pay-csv]") && t.files[0]) {
      const out = importPaymentsCsv(await t.files[0].text(), content.querySelector("[data-pay-csv-exhibit]").value);
      note = out.error || `Imported ${out.added.length} line${out.added.length === 1 ? "" : "s"}.`;
      render();
    }
  });

  render();
  await done;
};
