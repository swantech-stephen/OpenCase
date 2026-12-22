// Stipulations window (#478): facts both sides agree on, suggestions from what they admitted and from
// correspondence, and a joint stipulation of facts to send for signature. The logic is in stipulations.js.
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Adds a stipulation (same as the Add button); returns { entry } or { error } */
window.addStipulation = function addStipulation(fields) {
  const out = Stipulations.add(caseData, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Drafts the joint stipulation of facts with both sides' signature lines; returns the draft */
window.draftJointStipulation = function draftJointStipulation(ids = null) {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const ours = ctx.activeParty || ctx.activeRole || "Plaintiff";
  const theirs = ctx.opposingParty || ctx.opposingRole || "Defendant";
  const body = Stipulations.bodyHtml(caseData, { ours, theirs, ids });
  if (!body) return null;
  const title = "JOINT STIPULATION OF FACTS";
  const html = `<div data-template="stipulation" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${body}
    ${chrome.signatureBlock(ctx)}
    <p style="margin-top: 36pt;">Agreed:</p>
    <p>______________________________<br>${esc(theirs)}${ctx.opposingRole && ctx.opposingParty ? `, ${esc(ctx.opposingRole)}` : ""}<br>Date: ________________</p>
  </div>`;
  createDraft("stipulation", "Joint Stipulation of Facts", html);
  saveCaseState(); renderAll();
  return caseData.drafts[0];
};

window.openStipulations = function openStipulations() {
  const wrap = document.createElement("div");
  wrap.className = "stip";
  let pendingRef = "";   // the correspondence a reworded suggestion came from
  const draw = () => {
    const all = Stipulations.list(caseData);
    const sug = Stipulations.candidates(caseData);
    const sum = Stipulations.summary(caseData);
    wrap.innerHTML = `
      <p class="field-hint">Facts the other side agrees to don't have to be proved at trial. Keep each one with where the agreement came from, and get the important ones signed. A stipulated fact counts as proved in the proof chart.</p>
      <div class="stip-add">
        <textarea class="field-input" rows="2" data-new-text placeholder="The fact both sides agree on, worded exactly as agreed"></textarea>
        <div class="stip-add-row">
          <select class="field-input" data-new-source aria-label="Where it was agreed">${Object.entries(Stipulations.SOURCES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select>
          <input class="field-input" data-new-label placeholder="Where (email of May 2, RFA 4…)">
          <button type="button" class="btn btn-sm btn-primary" data-add>Add</button>
        </div>
      </div>
      <h3>Stipulated <span class="stip-count">${sum.total}${sum.total ? ` · ${sum.signed} signed` : ""}</span></h3>
      ${all.length ? `<ul class="stip-list">${all.map(s => `<li data-id="${esc(s.id)}">
          <div class="stip-text">${esc(s.text)}</div>
          <div class="stip-meta">${esc(s.id)} · ${esc(Stipulations.SOURCES[s.source])}${s.sourceLabel ? `: ${esc(s.sourceLabel)}` : ""}</div>
          <div class="stip-row">
            <label><input type="checkbox" data-signed ${s.signed ? "checked" : ""}> Signed</label>
            ${s.signed ? `<input type="date" class="field-input" data-signed-on value="${esc(s.signedOn)}" aria-label="Signed on">` : ""}
            <button type="button" class="btn btn-sm btn-danger" data-remove>Remove</button>
          </div></li>`).join("")}</ul>` : `<p class="empty-state">None yet.</p>`}
      ${sug.length ? `<h3>Could be stipulated</h3><p class="field-hint">From facts they admitted and letters or conferences whose notes say you agreed. Reword one from correspondence to the exact fact before adding it.</p>
        <ul class="stip-list stip-suggest">${sug.map((c, i) => `<li data-sug="${i}">
          <div class="stip-text">${esc(c.text)}</div>
          <div class="stip-meta">${esc(c.sourceLabel)}</div>
          <div class="stip-row"><button type="button" class="btn btn-sm" data-take>${c.needsRewording ? "Reword and add" : "Add"}</button></div></li>`).join("")}</ul>` : ""}
      <div class="stip-actions"><button type="button" class="btn btn-sm" data-draft ${all.length ? "" : "disabled"}>Draft joint stipulation</button></div>`;
  };
  const save = () => { saveCaseState(); renderAll(); draw(); };
  wrap.addEventListener("click", ev => {
    const li = ev.target.closest("li[data-id]");
    if (ev.target.closest("[data-add]")) {
      const out = Stipulations.add(caseData, { text: wrap.querySelector("[data-new-text]").value, source: wrap.querySelector("[data-new-source]").value, sourceLabel: wrap.querySelector("[data-new-label]").value, ref: pendingRef });
      if (out.error) return notify(out.error, "error");
      pendingRef = "";
      return save();
    }
    if (ev.target.closest("[data-remove]") && li) { Stipulations.remove(caseData, li.dataset.id); return save(); }
    if (ev.target.closest("[data-take]")) {
      const c = Stipulations.candidates(caseData)[Number(ev.target.closest("li").dataset.sug)];
      if (!c) return;
      if (c.needsRewording) {
        wrap.querySelector("[data-new-text]").value = c.text;
        wrap.querySelector("[data-new-source]").value = c.source;
        wrap.querySelector("[data-new-label]").value = c.sourceLabel;
        pendingRef = c.ref;
        wrap.querySelector("[data-new-text]").focus();
        return;
      }
      const out = Stipulations.add(caseData, c);
      if (out.error) return notify(out.error, "error");
      return save();
    }
    if (ev.target.closest("[data-draft]")) {
      if (draftJointStipulation()) notify("Joint stipulation saved to Drafts.", "success");
    }
  });
  wrap.addEventListener("change", ev => {
    const li = ev.target.closest("li[data-id]");
    if (!li) return;
    if (ev.target.matches("[data-signed]")) { Stipulations.update(caseData, li.dataset.id, { signed: ev.target.checked, signedOn: ev.target.checked ? new Date().toISOString().slice(0, 10) : "" }); save(); }
    if (ev.target.matches("[data-signed-on]")) { Stipulations.update(caseData, li.dataset.id, { signedOn: ev.target.value }); saveCaseState(); }
  });
  draw();
  openDialog({ title: "Stipulations", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
