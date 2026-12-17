// Function Module: Licensing board complaint (#931). Who, what happened (from the chronology), the exhibits to
// attach, the status log and drafts. Logic in board-complaint.js.
window.lbcEsc = function lbcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the complaint ("complaint"), the cover letter ("cover") or a fund or bond claim ("fund") */
window.draftBoardComplaintDoc = function draftBoardComplaintDoc(which = "complaint") {
  const B = BoardComplaint;
  const name = getDocumentContext?.().activeParty?.name || "";
  const docs = { complaint: ["Licensing board complaint", B.narrativeHtml], cover: ["Cover letter to the licensing board", B.coverHtml], fund: ["Recovery fund or bond claim", B.fundHtml] };
  if (!docs[which]) return { error: "Document is complaint, cover or fund." };
  const [title, fn] = docs[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

window.renderBoardComplaint = function renderBoardComplaint(wrap) {
  const B = BoardComplaint, e = lbcEsc, t = B.read(caseData), P = B.PROFESSIONS[t.profession], S = B.status(caseData), ex = B.exhibits(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-lbc="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k])}"${k === "board" ? ` placeholder="${e(P.board)}"` : ""}></label>`;
  const hasTimeline = Array.isArray(caseData.timeline) && caseData.timeline.length;
  wrap.innerHTML = `
    <h4 class="lbc-first">Who</h4>
    <div class="lbc-grid"><label>Profession <select class="field-input" data-lbc="profession">${Object.entries(B.PROFESSIONS).map(([v, x]) => `<option value="${v}"${t.profession === v ? " selected" : ""}>${e(x.label)}</option>`).join("")}</select></label>
      ${inp("name", "Their name")}${inp("business", "Business name")}${inp("license", "License number")}${inp("state", "State (two letters)")}${inp("board", "Board")}${inp("harm", "My loss ($)", "num")}</div>
    <div class="lbc-info"><p><strong>${e(t.board || P.board)}</strong>${t.state ? ` · ${e(t.state)}` : ""}</p>
      ${P.fund ? `<p class="lbc-fund">${e(P.fund)}</p>` : ""}
      ${S.filedOn ? `<p>Filed ${e(S.filedOn)}${S.decided ? " · decided" : S.followUp ? ` · ask for an update by ${e(S.followUp)}` : ""}</p>` : ""}</div>
    <h4>What happened</h4>
    ${t.events.length ? `<ol class="lbc-list">${t.events.map(x => `<li><span>${x.date ? `${e(x.date)} · ` : ""}${e(x.text)}</span><button type="button" class="btn btn-sm" data-lbc-remove-event="${e(x.id)}" aria-label="Remove event: ${e(x.text.slice(0, 40))}">Remove</button></li>`).join("")}</ol>` : ""}
    <div class="lbc-add">
      <input type="date" class="field-input" data-event="date" aria-label="Event date">
      <input class="field-input lbc-wide" data-event="text" placeholder="What they did or didn't do" aria-label="What happened">
      <button type="button" class="btn" data-lbc-add-event>Add</button></div>
    ${hasTimeline ? `<div class="lbc-pull"><input class="field-input" data-pull placeholder="Only entries with this word (optional)" aria-label="Only chronology entries with this word"><button type="button" class="btn" data-lbc-pull>Copy from the chronology</button></div>` : ""}
    <h4>Documents to attach</h4>
    ${ex.length ? `<div class="lbc-ex">${ex.map(x => `<label><input type="checkbox" data-lbc-attach="${e(x.id)}"${x.attached ? " checked" : ""}> <strong>${e(x.id)}</strong> ${e(x.name)}</label>`).join("")}</div>` : '<p class="field-hint">Add exhibits to the case (contracts, receipts, photos, messages) and they show up here to attach.</p>'}
    <h4>Status</h4>
    ${t.log.length ? `<ul class="lbc-list">${t.log.map(x => `<li><span>${e(x.date)} · ${e(B.STEPS[x.step])}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-lbc-remove-step="${e(x.id)}" aria-label="Remove the ${e(x.date)} status">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="lbc-add">
      <input type="date" class="field-input" data-step="date" aria-label="Status date">
      <select class="field-input" data-step="step" aria-label="Status">${Object.entries(B.STEPS).map(([v, l]) => `<option value="${v}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" data-step="note" placeholder="Complaint number, investigator, what they asked" aria-label="Status note">
      <button type="button" class="btn" data-lbc-add-step>Add status</button></div>
    <div class="lbc-actions">
      <button type="button" class="btn btn-primary" data-lbc-doc="complaint">Draft: the complaint</button>
      <button type="button" class="btn" data-lbc-doc="cover">Draft: cover letter</button>
      ${P.fund ? '<button type="button" class="btn" data-lbc-doc="fund">Draft: fund or bond claim</button>' : ""}</div>
    <div class="lbc-links">
      <button type="button" class="btn-link" data-lbc-open="contractor">Contractor dispute</button>
      <button type="button" class="btn-link" data-lbc-open="dealer">Car dealer problems</button>
      <button type="button" class="btn-link" data-lbc-open="medical">Medical bills</button></div>
    <div class="lbc-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openBoardComplaint = async function openBoardComplaint() {
  const B = BoardComplaint, wrap = document.createElement("div");
  wrap.className = "board-complaint";
  const draw = () => renderBoardComplaint(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderBoardComplaint(fresh);
    ["lbc-info", "lbc-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  const fields = sel => { const f = {}; wrap.querySelectorAll(sel).forEach(i => { f[i.dataset.event || i.dataset.step] = i.value; }); return f; };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.lbc && x.tagName === "INPUT") B.set(caseData, { [x.dataset.lbc]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.lbc) done(B.set(caseData, { [x.dataset.lbc]: x.value }), x.tagName !== "INPUT");
    else if (x.dataset.lbcAttach) done(B.setAttached(caseData, x.dataset.lbcAttach, x.checked), false);
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("lbcAddEvent" in b.dataset) done(B.addEvent(caseData, fields("[data-event]")));
    else if ("lbcAddStep" in b.dataset) done(B.addStep(caseData, fields("[data-step]")));
    else if ("lbcPull" in b.dataset) { const r = B.pullTimeline(caseData, { word: wrap.querySelector("[data-pull]")?.value || "" }); notify(r.added ? `Copied ${r.added} entr${r.added === 1 ? "y" : "ies"} from the chronology.` : "Nothing new to copy.", r.added ? "success" : "info"); done(r); }
    else if (b.dataset.lbcRemoveEvent) done(B.removeEvent(caseData, b.dataset.lbcRemoveEvent));
    else if (b.dataset.lbcRemoveStep) done(B.removeStep(caseData, b.dataset.lbcRemoveStep));
    else if (b.dataset.lbcDoc) { const r = draftBoardComplaintDoc(b.dataset.lbcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.lbcOpen) { wrap.closest("dialog")?.close(); ({ contractor: () => openContractorDispute?.(), dealer: () => openCarDealer?.(), medical: () => openMedicalBills?.() })[b.dataset.lbcOpen]?.(); }
  });
  await openDialog({ title: "Licensing board complaint", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
