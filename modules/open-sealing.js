// Function Module: Filing under seal (#631). Lists the exhibits that would expose private information if filed,
// drafts the motion to seal or for leave to file redacted, tracks its ruling, and warns before exporting a draft
// that cites one whose request isn't granted.

window.sealToday = function sealToday() { return DiscoveryResponse.todayIso(); };
window.sealLaw = function sealLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || "US"; };
window.sealTerms = function sealTerms() { return typeof piiTerms === "function" ? piiTerms() : []; };

/** Drafts the motion for the chosen exhibits and records the request. Returns { request, draft } or { error }. */
window.draftMotionToSeal = function draftMotionToSeal({ exhibits = [], mode = "seal", filing = "" } = {}) {
  const items = Sealing.needs(caseData, { ids: exhibits, terms: sealTerms() }).map(n => ({ ...n, why: Sealing.reasonText(n) }));
  // An exhibit with nothing found can still be asked for; the person gives the reason in the draft
  exhibits.filter(id => !items.some(i => i.id === id)).forEach(id => {
    const ex = CaseDocs.exhibits(caseData).find(e => e.id === id);
    if (ex) items.push({ id, name: ex.name || "", designated: [], pii: [], why: "[say what private information this exhibit contains]" });
  });
  if (!items.length) return { error: "Pick at least one exhibit." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = mode === "redact" ? "MOTION FOR LEAVE TO FILE REDACTED EXHIBITS" : "MOTION FOR LEAVE TO FILE EXHIBITS UNDER SEAL";
  const movant = ctx.activeRole || "Movant";
  let n = 0;
  const para = text => `<p style="text-indent: 36pt; margin: 10pt 0;"><strong>${++n}.</strong> ${text}</p>`;
  const paras = Sealing.motionParagraphs({ mode, items, law: sealLaw(), movant, filing });
  const html = `<div data-template="motion-to-seal" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">COMES NOW ${chrome.appearance(ctx)} and moves the Court as follows:</p>
    ${paras.map(para).join("")}
    <p style="text-indent: 36pt;">WHEREFORE, ${esc(movant)} respectfully requests that the Court grant this motion${mode === "redact" ? " and accept the redacted exhibits for filing" : " and direct the clerk to keep the listed exhibits under seal"}.</p>
    ${chrome.signatureBlock(ctx)}
    ${chrome.certificateOfService(ctx, title)}
  </div>`;
  const before = (caseData.drafts || []).length;
  createDraft("motion-to-seal", mode === "redact" ? "Motion for Leave to File Redacted Exhibits" : "Motion to File Under Seal", html);
  const draft = (caseData.drafts || []).length > before ? caseData.drafts[0] : null;
  const request = Sealing.add(caseData, { exhibits: items.map(i => i.id), mode, reasons: items.map(i => `${i.id}: ${i.why}`).join("\n"), draftId: draft ? draft.id : "", today: sealToday() });
  saveCaseState();
  return { request, draft, items };
};

/** Before exporting a draft: warns about private exhibits it cites without a granted request. Resolves true to go on. */
window.sealingGate = async function sealingGate(container) {
  if (!container || container.querySelector('[data-template="motion-to-seal"], [data-template="protective-order"]')) return true;
  const warn = Sealing.warnings(caseData, container.innerHTML, { terms: sealTerms() });
  if (!warn.length) return true;
  const box = document.createElement("div");
  box.className = "seal-gate";
  box.innerHTML = `<p>This draft cites ${warn.length === 1 ? "an exhibit" : `${warn.length} exhibits`} with private information, and no request to file ${warn.length === 1 ? "it" : "them"} under seal or redacted has been granted:</p>
    <ul>${warn.map(w => `<li><strong>${esc(w.id)}</strong>: ${esc(w.why)}${w.request ? ` <em>(request ${esc(Sealing.STATUSES[w.request.status].toLowerCase())})</em>` : ""}</li>`).join("")}</ul>
    <p class="field-hint">Many courts require redacting this information or asking to seal it before it's filed.</p>`;
  const v = await openDialog({ title: "Private information in this filing", content: box, actions: [
    { label: "Ask to seal or redact", value: "seal", variant: "primary" },
    { label: "Continue anyway", value: "go" },
    { label: "Cancel", value: "cancel" }
  ] });
  if (v === "seal") { openSealing({ exhibits: warn.map(w => w.id) }); return false; }
  return v === "go";
};

window.renderSealing = function renderSealing(box, picked) {
  const needs = Sealing.needs(caseData, { terms: sealTerms() });
  const reqs = Array.isArray(caseData.sealing) ? caseData.sealing : [];
  const all = CaseDocs.exhibits(caseData).filter(e => e && e.id);
  const others = all.filter(e => !needs.some(n => n.id === e.id));
  const row = (id, name, why, extra = "") => `<li class="seal-ex">
      <label><input type="checkbox" data-seal-ex="${esc(id)}"${picked.has(id) ? " checked" : ""}> <strong>${esc(id)}</strong>${name ? ` <span class="seal-name">${esc(name)}</span>` : ""}</label>
      ${why ? `<div class="seal-why">${esc(why)}</div>` : ""}${extra}</li>`;
  box.innerHTML = `
    <p class="field-hint">Exhibits with information courts usually keep out of the public file: documents designated confidential under the protective order, and pages with Social Security, account or card numbers, birth dates or names you listed in Find personal info. Tick the ones a filing will attach.</p>
    ${needs.length ? `<ul class="seal-list">${needs.map(n => {
      const req = Sealing.requestFor(caseData, n.id);
      return row(n.id, n.name, Sealing.reasonText(n), `${n.redacted ? `<div class="seal-note">${n.redacted} redaction${n.redacted === 1 ? "" : "s"} already drawn</div>` : ""}${req ? `<div class="seal-note">Request: ${esc(Sealing.STATUSES[req.status])}</div>` : ""}`);
    }).join("")}</ul>` : `<p class="seal-empty">Nothing private found in the exhibits.</p>`}
    ${others.length ? `<details class="seal-others"><summary>Other exhibits (${others.length})</summary><ul class="seal-list">${others.map(e => row(e.id, e.name, "")).join("")}</ul></details>` : ""}
    <div class="seal-actions">
      <label class="field-label" for="sealMode">Ask to</label>
      <select id="sealMode" class="field-input"><option value="seal">${esc(Sealing.MODES.seal)}</option><option value="redact">${esc(Sealing.MODES.redact)}</option></select>
      <input id="sealFiling" class="field-input" placeholder="With which filing (optional), e.g. my motion for summary judgment" aria-label="With which filing">
      <button type="button" class="btn btn-primary" data-seal-do="draft"${picked.size ? "" : " disabled"}>Draft the motion (${picked.size})</button>
      <button type="button" class="btn" data-seal-do="pii">Black out personal info…</button>
    </div>
    <h3 class="seal-title">Requests</h3>
    ${reqs.length ? `<ul class="seal-reqs">${reqs.map(r => `<li class="seal-req is-${esc(r.status)}" data-seal-req="${esc(r.id)}">
        <strong>${esc(Sealing.MODES[r.mode])}</strong>: ${esc(r.exhibits.join(", "))}${r.createdOn ? ` <span class="seal-name">${esc(r.createdOn)}</span>` : ""}
        <select data-seal-status aria-label="Ruling on ${esc(r.exhibits.join(", "))}">${Object.entries(Sealing.STATUSES).map(([k, l]) => `<option value="${k}"${k === r.status ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <button type="button" class="btn btn-small" data-seal-do="remove">Remove</button></li>`).join("")}</ul>
      <p class="field-hint">Until a request is granted, exporting a draft that cites one of its exhibits asks first.</p>` : `<p class="seal-empty">None yet.</p>`}`;
};

window.openSealing = async function openSealing({ exhibits = [] } = {}) {
  const box = document.createElement("div");
  box.className = "sealing";
  box.id = "sealingBox";
  const picked = new Set(exhibits);
  box.addEventListener("change", ev => {
    const cb = ev.target.closest("[data-seal-ex]");
    if (cb) { if (cb.checked) picked.add(cb.dataset.sealEx); else picked.delete(cb.dataset.sealEx); renderSealing(box, picked); return; }
    const st = ev.target.closest("[data-seal-status]");
    if (st) { Sealing.setStatus(caseData, st.closest("[data-seal-req]").dataset.sealReq, st.value, { today: sealToday() }); saveCaseState(); renderSealing(box, picked); }
  });
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-seal-do]");
    if (!b) return;
    if (b.dataset.sealDo === "remove") { Sealing.remove(caseData, b.closest("[data-seal-req]").dataset.sealReq); saveCaseState(); renderSealing(box, picked); }
    if (b.dataset.sealDo === "pii") openPiiScan();
    if (b.dataset.sealDo === "draft") {
      const out = draftMotionToSeal({ exhibits: [...picked], mode: box.querySelector("#sealMode").value, filing: box.querySelector("#sealFiling").value.trim() });
      if (out.error) { notify(out.error, "error"); return; }
      picked.clear();
      renderSealing(box, picked);
      notify(`Drafted the motion for ${out.items.length} exhibit${out.items.length === 1 ? "" : "s"}. Set the ruling here when the court decides.`, "success");
    }
  });
  const done = openDialog({ title: "File under seal or redacted", content: box, actions: [{ label: "Close", value: "close" }] });
  renderSealing(box, picked);
  await done;
};
