// Exhibit concordance dialog (issue #596): every number each document goes by, a lookup box ("their Exhibit B",
// "DEF000123", "P-4"), a way to add the name it has in a filing or deposition, and a printable copy for a hearing.

window.openConcordance = async function openConcordance() {
  if (!(CaseDocs.exhibits(caseData) || []).length) {
    notify("There are no exhibits yet. Upload documents as evidence first.", "info");
    return;
  }
  const form = document.createElement("div");
  form.className = "concordance";
  const roleOptions = Object.entries(Concordance.ROLES).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("");
  const draw = () => {
    const rows = Concordance.rows(caseData);
    form.querySelector(".concordance-rows").innerHTML = rows.map((row, r) => `
      <div class="concordance-row" data-row="${r}">
        <div class="concordance-head"><strong>${esc(row.ours.join(" / "))}</strong>
          ${row.trial.map(t => `<span class="concordance-chip trial">${esc(t)}</span>`).join("")}
          ${row.bates.map(b => `<span class="concordance-chip">${esc(b)}</span>`).join("")}
          ${row.theirBates.map(b => `<span class="concordance-chip theirs" title="Bates numbers stamped on the pages">${esc(b)}</span>`).join("")}
          <span class="muted concordance-desc">${esc(row.description)}</span></div>
        <ul class="concordance-aliases">${row.aliases.map(a => `<li>${esc(Concordance.aliasText(a))}${a.auto ? "" : ` <button type="button" class="btn-link" data-remove="${esc(a.key)}" data-n="${a.n}" aria-label="Remove ${esc(a.label)}">Remove</button>`}</li>`).join("")}</ul>
        <div class="concordance-add">
          <select data-role aria-label="Where it's an exhibit">${roleOptions}</select>
          <input type="text" data-label placeholder="Called, e.g. Exhibit B" aria-label="What it's called there">
          <input type="text" data-where placeholder="In, e.g. Def. motion to dismiss" aria-label="Which filing or deposition">
          <button type="button" class="btn btn-sm" data-add="${esc(row.keys[0])}">Add</button>
        </div>
      </div>`).join("") || `<p class="muted">No exhibits.</p>`;
  };
  form.innerHTML = `
    <p class="muted">One row per document, with every number it goes by. Copies of the same file or text share a row. Add the name a document has in a filing or deposition so you can find it by that name later.</p>
    <label class="concordance-find">Find <input type="search" id="concordanceFind" placeholder="their Exhibit B, DEF000123, P-4…"></label>
    <div class="concordance-found" aria-live="polite"></div>
    <div class="concordance-rows"></div>`;
  draw();
  const found = form.querySelector(".concordance-found");
  form.querySelector("#concordanceFind").addEventListener("input", e => {
    const q = e.target.value.trim();
    const hits = q ? Concordance.lookup(caseData, q) : [];
    found.innerHTML = !q ? "" : hits.length
      ? hits.slice(0, 3).map(h => `<div class="concordance-hit"><strong>${esc(h.row.ours.join(" / "))}</strong> <span class="muted">matched ${esc(h.why)}</span><br>${esc(Concordance.lineOf(h.row))}</div>`).join("")
      : `<div class="muted">Nothing goes by "${esc(q)}" yet.</div>`;
  });
  form.addEventListener("click", e => {
    const add = e.target.closest("[data-add]");
    const remove = e.target.closest("[data-remove]");
    if (add) {
      const box = add.closest(".concordance-add");
      const res = Concordance.addAlias(caseData, add.dataset.add, { role: box.querySelector("[data-role]").value, label: box.querySelector("[data-label]").value, where: box.querySelector("[data-where]").value });
      if (res.error) return notify(res.error, "error");
      saveCaseState();
      draw();
    } else if (remove) {
      if (Concordance.removeAlias(caseData, remove.dataset.remove, Number(remove.dataset.n))) { saveCaseState(); draw(); }
    }
  });
  const choice = await openDialog({
    title: "Exhibit concordance",
    content: form,
    actions: [{ label: "Close", value: "close" }, { label: "Make printable copy", value: "print", variant: "primary" }]
  });
  if (choice === "print") makeConcordanceDraft();
};

/** The concordance as a draft to print and bring to a hearing */
window.makeConcordanceDraft = function makeConcordanceDraft() {
  const html = `<div data-template="exhibit-concordance" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${Concordance.html(caseData, { title: `EXHIBIT CONCORDANCE — ${esc(caseData.caseName || caseData.caseNumber || "")}`.replace(/ — $/, "") })}
  </div>`;
  createDraft("exhibit-concordance", "Exhibit Concordance", html);
};
