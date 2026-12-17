// Function Module: Pretrial disclosures (#774). Mark each witness will call / may call and each trial exhibit expect
// / may offer, see the due dates and what's missing, and draft the disclosures. Logic in pretrial-disclosures.js.
window.pdEsc = function pdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.pdDate = function pdDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : d; };
window.pdLaw = function pdLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };

/** Drafts the disclosures; returns { title } or { error } */
window.draftPretrialDisclosures = function draftPretrialDisclosures() {
  const PD = PretrialDisclosures;
  if (!PD.witnesses(caseData).some(w => w.listed) && !PD.exhibits(caseData).some(e => e.listed)) return { error: "Mark at least one witness or trial exhibit first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), law = pdLaw();
  const party = ctx.activeRole || "Plaintiff";
  const heading = `${party.toUpperCase()}'S PRETRIAL DISCLOSURES`;
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${PD.disclosuresHtml(caseData, { law, party })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}</div>`;
  const title = `${party}'s Pretrial Disclosures`;
  createDraft("pretrial-disclosures", title, html);
  saveCaseState();
  return { title };
};

window.renderPretrialDisclosures = function renderPretrialDisclosures(wrap) {
  const PD = PretrialDisclosures, e = pdEsc, law = pdLaw(), s = PD.read(caseData);
  const w = PD.witnesses(caseData), x = PD.exhibits(caseData), d = PD.depositions(caseData), check = PD.checklist(caseData, { law });
  const opts = (map, v) => Object.entries(map).map(([k, label]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(label)}</option>`).join("");
  const due = PD.dueOn(caseData, { law });
  wrap.innerHTML = `
    <p class="field-hint">Before trial you list who you'll call, the deposition testimony you'll read and the exhibits you'll offer (${e(PD.RULES[law].cite)}). Something left off may be kept out at trial.</p>
    <div class="pd-grid">
      <label>Trial date <input type="date" class="field-input" data-pd="trialOn" value="${e(PD.trialOn(caseData))}"></label>
      <label>Due date the court set <input type="date" class="field-input" data-pd="dueOn" value="${e(s.dueOn || "")}"></label>
      <label>We served ours <input type="date" class="field-input" data-pd="servedOn" value="${e(s.servedOn || "")}"></label>
      <label>They served theirs <input type="date" class="field-input" data-pd="theirsServedOn" value="${e(s.theirsServedOn || "")}"></label>
      ${s.theirsServedOn ? `<label>We served objections <input type="date" class="field-input" data-pd="objectionsServedOn" value="${e(s.objectionsServedOn || "")}"></label>` : ""}
    </div>
    ${due ? `<p class="pd-due">Ours due <strong>${e(pdDate(due))}</strong>${PD.objectionsDue(caseData, { law }) ? ` · objections to theirs due <strong>${e(pdDate(PD.objectionsDue(caseData, { law })))}</strong>` : ""}</p>` : ""}
    <h3 class="pd-h">Witnesses</h3>
    ${w.length ? `<table class="pd-table"><thead><tr><th>Name</th><th>Contact</th><th>Plan</th></tr></thead><tbody>${w.map(p => `<tr data-pd-person="${e(p.id)}"><td>${e(p.name)} <span class="muted">${e(p.role)}</span></td><td>${p.contact ? e(p.contact) : `<span class="pd-missing">No address or phone</span>`}</td><td><select class="field-input" data-pd-witness aria-label="Plan for ${e(p.name)}">${opts(PD.WITNESS, p.choice)}</select></td></tr>`).join("")}</tbody></table>` : `<p class="muted">No witnesses yet. <button type="button" class="btn btn-sm" data-pd-open="people">Open People</button></p>`}
    <h3 class="pd-h">Deposition testimony</h3>
    ${d.length ? `<ul class="pd-list">${d.map(x2 => `<li>${e(x2.witness || x2.exhibit)}: ${e(x2.ranges.join("; "))}</li>`).join("")}</ul>` : `<p class="muted">None designated. <button type="button" class="btn btn-sm" data-pd-open="depo">Deposition designations</button></p>`}
    <h3 class="pd-h">Exhibits</h3>
    ${x.length ? `<table class="pd-table"><thead><tr><th>No.</th><th>Exhibit</th><th>Plan</th></tr></thead><tbody>${x.map(ex => `<tr data-pd-exhibit="${e(ex.key)}"><td>${e(ex.label)}</td><td>${e(ex.name)}</td><td><select class="field-input" data-pd-ex aria-label="Plan for ${e(ex.label)}">${opts(PD.EXHIBIT, ex.choice)}</select></td></tr>`).join("")}</tbody></table>` : `<p class="muted">No trial exhibits picked. <button type="button" class="btn btn-sm" data-pd-open="exhibits">Trial exhibits</button></p>`}
    <h3 class="pd-h">Steps (${check.filter(c => c.done).length} of ${check.length})</h3>
    <ul class="pd-steps">${check.map(c => `<li class="${c.done ? "is-done" : ""}">${c.done ? "✓" : "○"} ${e(c.text)}</li>`).join("")}</ul>
    <div class="pd-warn">${PD.warnings(caseData, { law }).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="pd-actions"><button type="button" class="btn btn-primary" data-pd-draft>Draft the disclosures</button></div>
    <p class="field-hint">Check your court's rules and orders. Drafts only; this is information, not legal advice.</p>`;
};

window.openPretrialDisclosures = async function openPretrialDisclosures() {
  const wrap = document.createElement("div");
  wrap.className = "pretrial-disclosures";
  const draw = () => renderPretrialDisclosures(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    let r;
    if (t.dataset.pd) r = PretrialDisclosures.set(caseData, { [t.dataset.pd]: t.value });
    else if (t.hasAttribute("data-pd-witness")) r = PretrialDisclosures.set(caseData, { witnesses: { [t.closest("[data-pd-person]").dataset.pdPerson]: t.value } });
    else if (t.hasAttribute("data-pd-ex")) r = PretrialDisclosures.set(caseData, { exhibits: { [t.closest("[data-pd-exhibit]").dataset.pdExhibit]: t.value } });
    else return;
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.pdOpen) {
      b.closest("dialog")?.close("close");
      return ({ people: () => openPeople?.(), depo: () => openDepoDesignations?.(), exhibits: () => openTrialExhibits?.() })[b.dataset.pdOpen]?.();
    }
    if (b.hasAttribute("data-pd-draft")) {
      const r = draftPretrialDisclosures();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
      draw();
    }
  });
  await openDialog({ title: "Pretrial disclosures", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
