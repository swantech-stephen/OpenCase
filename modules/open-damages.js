// Function Module: openDamages (issue #127)
// The damages table: one line per item with the exhibit page behind it, totals by category, prejudgment interest,
// amounts found in the exhibits to keep or drop, and the total put into the prayer for relief.
window.openDamages = async function openDamages() {
  const d = Damages.state(caseData);
  const wrap = document.createElement("div");
  wrap.className = "damages";
  const categoryOptions = sel => Damages.CATEGORIES.map(c => `<option${c === sel ? " selected" : ""}>${esc(c)}</option>`).join("");

  const draw = () => {
    const kept = d.lines.filter(l => !l.proposed), proposed = d.lines.filter(l => l.proposed);
    const row = l => `
      <tr data-line="${esc(l.id)}"${l.proposed ? ' class="is-proposed"' : ""}>
        <td><select class="field-input" data-field="category" aria-label="Category">${categoryOptions(l.category)}</select></td>
        <td><input class="field-input" data-field="description" value="${esc(l.description)}" aria-label="Item"></td>
        <td><input class="field-input" type="date" data-field="date" value="${esc(l.date)}" aria-label="Date"></td>
        <td><input class="field-input" data-field="cite" value="${esc(l.cite)}" placeholder="Exhibit 2, Pg 1" aria-label="Supported by"></td>
        <td><input class="field-input damages-amount" data-field="amount" value="${esc((l.amount / 100).toFixed(2))}" aria-label="Amount"></td>
        <td>${l.proposed ? `<button type="button" class="btn-action" data-keep="${esc(l.id)}">Keep</button>` : ""}<button type="button" class="btn-action" data-drop="${esc(l.id)}" aria-label="Remove">✕</button></td>
      </tr>`;
    wrap.innerHTML = `
      <table class="damages-table">
        <thead><tr><th>Category</th><th>Item</th><th>Date</th><th>Supported by</th><th>Amount</th><th></th></tr></thead>
        <tbody>${kept.map(row).join("") || `<tr><td colspan="6" class="muted">No damages yet. Add a line, or find the amounts in the exhibits.</td></tr>`}</tbody>
      </table>
      <div class="damages-actions">
        <button type="button" class="btn" data-add>Add a line</button>
        <button type="button" class="btn" data-find>Find amounts in exhibits</button>
      </div>
      ${proposed.length ? `
        <h3 class="damages-heading">Found in the exhibits: keep the ones that are damages</h3>
        <table class="damages-table"><tbody>${proposed.map(row).join("")}</tbody></table>` : ""}
      <div class="damages-interest">
        <label>Prejudgment interest <input class="field-input" data-interest="rate" value="${esc(d.interest.rate || "")}" placeholder="0" size="4" aria-label="Interest rate"> % a year, simple, from each item's date or</label>
        <label><input class="field-input" type="date" data-interest="from" value="${esc(d.interest.from)}" aria-label="Interest from"> if later, to</label>
        <label><input class="field-input" type="date" data-interest="to" value="${esc(d.interest.to)}" aria-label="Interest to"> (blank: today)</label>
      </div>
      <dl class="damages-totals">${totalsHtml()}</dl>`;
  };
  const totalsHtml = () => {
    const t = Damages.totals(caseData);
    return `
        ${t.byCategory.map(c => `<dt>${esc(c.category)}</dt><dd>${Damages.money(c.amount)}</dd>`).join("")}
        <dt><strong>Total damages</strong></dt><dd><strong data-total>${Damages.money(t.principal)}</strong></dd>
        ${t.interest ? `<dt>Interest</dt><dd>${Damages.money(t.interest)}</dd><dt><strong>With interest</strong></dt><dd><strong>${Damages.money(t.total)}</strong></dd>` : ""}`;
  };
  draw();

  const lineOf = el => d.lines.find(l => l.id === el.closest("[data-line]")?.dataset.line);
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.dataset.interest) {
      d.interest[el.dataset.interest] = el.dataset.interest === "rate" ? Math.max(0, Number(el.value) || 0) : el.value;
    } else if (el.dataset.field) {
      const line = lineOf(el);
      if (!line) return;
      if (el.dataset.field === "amount") {
        const cents = Damages.parseAmount(el.value);
        if (cents != null) line.amount = cents;
      } else line[el.dataset.field] = el.value;
    } else return;
    saveCaseState();
    // Only the totals change: redrawing the table would replace the field being typed in
    wrap.querySelector(".damages-totals").innerHTML = totalsHtml();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.keep) { const l = d.lines.find(x => x.id === btn.dataset.keep); if (l) l.proposed = false; }
    else if (btn.dataset.drop) d.lines = d.lines.filter(x => x.id !== btn.dataset.drop);
    else if (btn.hasAttribute("data-add")) Damages.addLine(caseData, { amount: 1, description: "" }).amount = 0;
    else if (btn.hasAttribute("data-find")) {
      const found = proposeDamagesFromExhibits();
      notify(found ? `Found ${found} amount${found === 1 ? "" : "s"} in the exhibits. Keep the ones that are damages.` : "No new amounts found in the exhibits' text.", "info");
    } else return;
    saveCaseState();
    draw();
  });

  const choice = await openDialog({
    title: "Damages",
    content: wrap,
    actions: [{ label: "Close", value: "close" }, { label: "Use total in prayer for relief", value: "prayer", variant: "primary" }]
  });
  // Lines added but left empty aren't damages
  d.lines = d.lines.filter(l => l.amount);
  saveCaseState();
  renderAll();
  if (choice === "prayer") useDamagesInPrayer();
};

/** Proposed lines for the money amounts in the exhibits' text that aren't in the table yet; returns how many */
window.proposeDamagesFromExhibits = function proposeDamagesFromExhibits() {
  const d = Damages.state(caseData);
  let added = 0;
  (CaseDocs.exhibits(caseData) || []).forEach(ex => {
    const pages = (ex.pages || []).map(p => p.rawText || p.textExtract || p.extractedText || "");
    Damages.findAmounts(pages, ex.id, { max: 5 }).forEach(f => {
      if (d.lines.some(l => l.amount === f.amount && l.cite === f.cite)) return;
      Damages.addLine(caseData, { ...f, proposed: true });
      added++;
    });
  });
  return added;
};

/** Puts (or updates) the total as a line of the prayer for relief */
window.useDamagesInPrayer = function useDamagesInPrayer() {
  const text = Damages.prayerText(caseData);
  if (!text) return notify("Keep at least one damages line first.", "info");
  const lines = (Array.isArray(caseData.relief) ? caseData.relief : String(caseData.relief || "").split("\n")).map(s => String(s).trim()).filter(Boolean);
  const at = lines.findIndex(l => l.startsWith(Damages.PRAYER_PREFIX));
  if (at >= 0) lines[at] = text; else lines.unshift(text);
  caseData.relief = lines;
  saveCaseState();
  renderAll();
  notify(`Prayer for relief: ${text}.`, "success");
};
