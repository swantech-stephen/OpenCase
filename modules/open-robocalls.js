// Function Module: Robocalls and junk texts (#880). The caller, consent, Do Not Call and stop dates, the call log
// (typed or pasted), which calls may count, the total the law allows and drafts. Logic in robocalls.js.
window.rbcEsc = function rbcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the stop letter ("stop"), the demand letter ("demand") or the small claims statement ("claim") */
window.draftRobocallsDoc = function draftRobocallsDoc(which = "demand") {
  const R = Robocalls;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "stop" ? ["letter", "Stop calling (revoke consent)", R.stopHtml(caseData, { name })]
    : which === "demand" ? ["letter", "TCPA demand letter", R.demandHtml(caseData, { name })]
    : which === "claim" ? ["complaint", "Statement of claim: robocalls (TCPA)", R.smallClaimsHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is stop, demand or claim." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderRobocalls = function renderRobocalls(wrap) {
  const R = Robocalls, e = rbcEsc, t = R.read(caseData), s = R.totals(caseData), f = R.flagged(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-rbc="${k}" value="${e(t[k])}"></label>`;
  const opts = (m, v) => Object.entries(m).map(([k, l]) => `<option value="${k}"${v === k ? " selected" : ""}>${e(l)}</option>`).join("");
  wrap.innerHTML = `
    ${s.violations ? `<p class="rbc-due">${s.violations} possible violation${s.violations === 1 ? "" : "s"}: ${e(R.money(s.low))} to ${e(R.money(s.high))} allowed by law</p>` : ""}
    <div class="rbc-grid">${inp("caller", "Who is calling (company)")}${inp("myNumber", "Your number")}
      <label>Consent <select class="field-input" data-rbc="consent"><option value="">—</option>${opts(R.CONSENT, t.consent)}</select></label>
      ${inp("dncOn", "On Do Not Call list since", "date")}${inp("stopOn", "Told them to stop on", "date")}</div>
    <div class="rbc-checks"><label class="rbc-check"><input type="checkbox" data-rbc="cell"${t.cell ? " checked" : ""}> It's a cell phone</label></div>
    <h4>Calls and texts (${s.calls})</h4>
    <ul class="rbc-list">${f.map(x => `<li><span><strong>${e(x.on)}${x.time ? ` ${e(x.time)}` : ""}</strong> · ${e(x.from || "unknown number")} · ${e(x.kind === "text" ? "Text" : R.VOICE[x.voice])} · ${e(R.PURPOSE[x.purpose])}
        ${x.reasons.length ? `<span class="rbc-yes">${e(x.reasons.map(r => R.LABEL[r]).join("; "))}</span>` : '<span class="field-hint">Doesn\'t count as entered</span>'}</span>
      <button type="button" class="btn btn-sm" data-rbc-remove="${e(x.id)}" aria-label="Remove call on ${e(x.on)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="rbc-add"><input type="date" class="field-input" data-new="on" aria-label="Date"><input type="time" class="field-input" data-new="time" aria-label="Time">
      <input class="field-input" data-new="from" placeholder="From number" aria-label="From number">
      <select class="field-input" data-new="kind" aria-label="Call or text">${opts(R.KIND, "call")}</select>
      <select class="field-input" data-new="voice" aria-label="Voice">${opts(R.VOICE, "prerecorded")}</select>
      <select class="field-input" data-new="purpose" aria-label="Purpose">${opts(R.PURPOSE, "sales")}</select>
      <input class="field-input rbc-span" data-new="said" placeholder="What was said" aria-label="What was said">
      <button type="button" class="btn" data-rbc-add>Add call</button></div>
    <details class="rbc-paste"><summary>Paste a call log</summary>
      <textarea class="field-input" rows="4" data-rbc-log aria-label="Call log" placeholder="One call per line with a date and a number, for example: 5/1/2026 2:03 PM (555) 123-4567 prerecorded"></textarea>
      <button type="button" class="btn btn-sm" data-rbc-import>Add these calls</button></details>
    <div class="rbc-actions">
      <button type="button" class="btn btn-primary" data-rbc-doc="demand">Draft: demand letter</button>
      <button type="button" class="btn" data-rbc-doc="stop">Draft: stop letter</button>
      <button type="button" class="btn" data-rbc-doc="claim">Draft: small claims statement</button>
      <button type="button" class="btn-link" data-rbc-open="small">Small claims</button>
      <button type="button" class="btn-link" data-rbc-open="debt">Debt collector letters</button>
      <button type="button" class="btn-link" data-rbc-open="phone">Search a phone</button>
    </div>
    <div class="rbc-warn">${R.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openRobocalls = async function openRobocalls() {
  const R = Robocalls, wrap = document.createElement("div");
  wrap.className = "robocalls";
  const draw = () => renderRobocalls(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.rbc) done(R.set(caseData, { [x.dataset.rbc]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.rbcDoc) { const r = draftRobocallsDoc(b.dataset.rbcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("rbcAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".rbc-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(R.addCall(caseData, f)); }
    else if ("rbcImport" in b.dataset) { const r = R.importLog(caseData, wrap.querySelector("[data-rbc-log]").value); if (!r.error) notify(`Added ${r.added} call${r.added === 1 ? "" : "s"}${r.skipped ? `; ${r.skipped} already logged` : ""}.`, "success"); done(r); }
    else if (b.dataset.rbcRemove) done(R.removeCall(caseData, b.dataset.rbcRemove));
    else if (b.dataset.rbcOpen) {
      wrap.closest("dialog")?.close();
      ({ small: () => openSmallClaims?.(), debt: () => openDebtCollectors?.(), phone: () => openPhoneSearch?.() })[b.dataset.rbcOpen]();
    }
  });
  await openDialog({ title: "Robocalls and junk texts", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
