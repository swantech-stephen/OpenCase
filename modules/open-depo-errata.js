// Function Module: Deposition errata (#657). Evidence → Depositions → Errata on a transcript: the review
// period, each change by page:line beside the original line (changes of substance flagged), and the signed sheet.
window.deEsc = function deEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.deLaw = function deLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };

/** Drafts the errata sheet for a transcript; returns { title } or { error } */
window.draftDepoErrata = function draftDepoErrata(exId) {
  const ex = Depositions.find(caseData, exId);
  if (!ex) return { error: `${exId} isn't marked as a transcript.` };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "ERRATA SHEET";
  const body = DepoErrata.errataHtml(ex, { law: deLaw(), caption: `${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}` });
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${body}</div>`;
  const name = `Errata: ${ex.deposition.witness}`;
  createDraft("deposition-errata", name, html);
  saveCaseState();
  return { title: name };
};

window.renderDepoErrata = function renderDepoErrata(wrap, exId) {
  const ex = Depositions.find(caseData, exId);
  if (!ex) { wrap.innerHTML = `<p class="muted">${deEsc(exId)} isn't marked as a transcript.</p>`; return; }
  const e = DepoErrata.state(ex);
  const due = DepoErrata.dueOn(ex);
  const rule = DepoErrata.RULES[deLaw()].rule;
  wrap.innerHTML = `
    <p class="field-hint">Under ${deEsc(rule)} the witness may read the transcript and sign a sheet of changes within ${e.days} days after the court reporter says it is available, if review was asked for before the deposition ended. Each change needs a reason. Some courts don't allow changes of substance; those are marked.</p>
    <div class="de-fields">
      <label class="de-check"><input type="checkbox" data-de="reviewRequested"${e.reviewRequested ? " checked" : ""}> Review was asked for on the record</label>
      <label>Transcript available <input class="field-input" type="date" data-de="availableOn" value="${deEsc(e.availableOn || "")}"></label>
      <label>Days to review <input class="field-input" type="number" min="1" data-de="days" value="${e.days}"></label>
      <label>Signed <input class="field-input" type="date" data-de="signedOn" value="${deEsc(e.signedOn || "")}"></label>
    </div>
    ${due ? `<p class="de-due"><strong>Due ${deEsc(DiscoveryResponse.formatDate(due) || due)}</strong>${e.signedOn ? " (signed)" : ""}</p>` : ""}
    <ul class="de-changes">${e.changes.map(c => {
      const orig = DepoErrata.original(ex, c.page, c.line);
      const big = DepoErrata.isSubstantive(orig, c.change);
      return `<li><span class="de-ref">${c.page}:${c.line}</span>
        <div class="de-text"><div class="muted">Reads: ${orig ? deEsc(orig) : "<em>line not found</em>"}</div><div>Should read: ${deEsc(c.change)}</div><div class="muted">Reason: ${deEsc(c.reason)}</div>${big ? `<span class="de-flag">Changes the meaning</span>` : ""}</div>
        <button type="button" class="btn-action" data-de-remove="${c.page}:${c.line}" aria-label="Remove change at ${c.page}:${c.line}">✕</button></li>`;
    }).join("") || `<li class="muted">No changes yet.</li>`}</ul>
    <div class="de-add">
      <input class="field-input" data-de-ref placeholder="Page:line (12:4)" aria-label="Page and line">
      <input class="field-input" data-de-change placeholder="What it should say" aria-label="What it should say">
      <input class="field-input" data-de-reason placeholder="Reason" aria-label="Reason for the change">
      <button type="button" class="btn" data-de-add>Add change</button>
    </div>
    <p class="de-orig muted" aria-live="polite"></p>
    ${DepoErrata.missing(ex).map(m => `<p class="field-hint de-missing">${deEsc(m)}</p>`).join("")}
    <button type="button" class="btn btn-primary" data-de-draft>Draft errata sheet</button>`;
};

window.openDepoErrata = async function openDepoErrata(exId) {
  const wrap = document.createElement("div");
  wrap.className = "depo-errata";
  const draw = () => renderDepoErrata(wrap, exId);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.de;
    if (!k) return;
    const ex = Depositions.find(caseData, exId);
    DepoErrata.set(ex, { [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("input", ev => {
    if (!ev.target.matches("[data-de-ref]")) return;
    const ex = Depositions.find(caseData, exId);
    const orig = /^\d+:\d+$/.test(ev.target.value.trim()) ? DepoErrata.original(ex, ev.target.value.trim()) : "";
    const out = wrap.querySelector(".de-orig");
    out.textContent = orig ? `Reads: ${orig}` : "";
    const change = wrap.querySelector("[data-de-change]");
    if (orig && !change.value) change.value = orig;
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const ex = Depositions.find(caseData, exId);
    if (btn.hasAttribute("data-de-add")) {
      const r = DepoErrata.addChange(ex, { page: wrap.querySelector("[data-de-ref]").value.trim(), change: wrap.querySelector("[data-de-change]").value, reason: wrap.querySelector("[data-de-reason]").value });
      if (r.error) { notify(r.error, "error"); return; }
    } else if (btn.dataset.deRemove) {
      DepoErrata.removeChange(ex, btn.dataset.deRemove);
    } else if (btn.hasAttribute("data-de-draft")) {
      const out = draftDepoErrata(exId);
      if (out.error) notify(out.error, "error"); else notify(`Drafted ${out.title}.`, "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Errata sheet", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
