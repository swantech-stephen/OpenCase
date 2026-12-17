// Function Module: Subpoena in another state (#760). Subpoenas → Another state: the UIDDA steps (or a commission), the
// 100-mile rule in federal court, and the letter to the other state's clerk. The logic is in out-of-state-subpoena.js.
window.osEsc = function osEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

window.draftClerkRequest = function draftClerkRequest(id) {
  const r = OutOfStateSubpoena.review(caseData, id);
  if (r.error) return r;
  if (r.path !== "uidda") return { error: "The letter to the clerk is for a state that uses the UIDDA." };
  const ctx = getDocumentContext();
  const title = `Request to ${r.recipientState} clerk to issue a subpoena for ${r.recipient}`;
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.4; padding: 20px;">${OutOfStateSubpoena.clerkRequestHtml(caseData, id, { sender: ctx.signerName || "" })}</div>`;
  const draft = createDraft("letter", title, html);
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderOutOfStateSubpoena = function renderOutOfStateSubpoena(wrap, id) {
  const e = osEsc, r = OutOfStateSubpoena.review(caseData, id);
  if (r.error) { wrap.innerHTML = `<p>${e(r.error)}</p>`; return; }
  const f = r.foreign, all = (Jurisdictions.ALL_STATES || []).filter(s => s.id !== "US");
  const name = id2 => (all.find(s => s.id === id2) || {}).name || id2 || "unknown";
  wrap.innerHTML = `
    <p class="os-head"><strong>${e(r.recipient)}</strong> is in <strong>${e(name(r.recipientState))}</strong>; your case is ${r.federal ? "in federal court" : "in"} ${e(name(r.caseState))}.</p>
    <div class="os-grid">
      <label>Their state <select class="field-input" data-os="state"><option value="">From the address${r.recipientState && !f.state ? ` (${e(r.recipientState)})` : ""}</option>${all.map(s => `<option value="${e(s.id)}"${f.state === s.id ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      ${r.federal ? `<label>Place to comply <input class="field-input" data-os="place" value="${e(f.place || "")}" placeholder="Within 100 miles of them, or by mail or email"></label>` : `
      <label>Their county <input class="field-input" data-os="county" value="${e(f.county || "")}"></label>
      <label>Uses the UIDDA? <select class="field-input" data-os="uidda"><option value="">Not checked yet</option><option value="yes"${f.uidda === "yes" ? " selected" : ""}>Yes</option><option value="no"${f.uidda === "no" ? " selected" : ""}>No</option></select></label>
      <label>${r.path === "commission" ? "Commission requested" : "Sent to their clerk"} <input type="date" class="field-input" data-os="requestedOn" value="${e(f.requestedOn || "")}"></label>
      <label>Local subpoena issued <input type="date" class="field-input" data-os="issuedOn" value="${e(f.issuedOn || "")}"></label>
      <label>Local case number <input class="field-input" data-os="localCaseNo" value="${e(f.localCaseNo || "")}"></label>`}
    </div>
    ${r.steps.length ? `<h3 class="os-h">Steps</h3><ol class="os-steps">${r.steps.map(s => `<li class="${s.done ? "is-done" : ""}">${s.done ? "✓ " : ""}${e(s.text)}</li>`).join("")}</ol>` : `<p class="muted">This subpoena doesn't cross state lines.</p>`}
    <div class="os-warn">${r.warnings.map(t => `<p>${e(t)}</p>`).join("")}</div>
    ${r.path === "uidda" ? `<div class="os-actions"><button type="button" class="btn btn-primary" data-os-draft>Draft the letter to their clerk</button></div>` : ""}`;
};

window.openOutOfStateSubpoena = async function openOutOfStateSubpoena(id) {
  const wrap = document.createElement("div");
  wrap.className = "out-of-state-subpoena";
  const draw = () => renderOutOfStateSubpoena(wrap, id);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.os;
    if (!k) return;
    const r = OutOfStateSubpoena.set(caseData, id, { [k]: ev.target.value });
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-os-draft]")) return;
    const r = draftClerkRequest(id);
    if (r.error) return notify(r.error, "error");
    notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Subpoena someone in another state", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
