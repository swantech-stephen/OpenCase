// Function Module: Whistleblower retaliation (#883). The report, the retaliation, the laws and their deadlines, a
// timeline and drafts. Logic in whistleblower.js.
window.wblEsc = function wblEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the complaint worksheet ("complaint"), the timeline ("timeline") or the preservation letter ("preserve") */
window.draftWhistleblowerDoc = function draftWhistleblowerDoc(which = "complaint") {
  const W = Whistleblower;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "complaint" ? ["complaint", "Worksheet: whistleblower retaliation complaint", W.complaintHtml(caseData, { name })]
    : which === "timeline" ? ["exhibit", "Timeline: report and retaliation", W.timelineHtml(caseData, { name })]
    : which === "preserve" ? ["letter", "Request to keep employment records", W.preserveHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is complaint, timeline or preserve." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderWhistleblower = function renderWhistleblower(wrap) {
  const W = Whistleblower, e = wblEsc, t = W.read(caseData), dl = W.deadlines(caseData), sug = new Set(W.suggest(caseData));
  const byId = Object.fromEntries(dl.map(d => [d.id, d]));
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-wbl="${k}" value="${e(t[k])}"></label>`;
  const next = dl.find(d => d.due && d.due >= new Date().toISOString().slice(0, 10));
  wrap.innerHTML = `
    ${next && !t.filedOn ? `<p class="wbl-due">File by ${e(next.due)}: ${e(next.label)}</p>` : ""}
    <div class="wbl-grid">${inp("employer", "Employer")}${inp("reported", "What you reported")}${inp("reportedTo", "Reported to")}${inp("reportedOn", "Reported on", "date")}
      ${inp("retaliation", "What they did to you")}${inp("retaliationOn", "When (the day you were told)", "date")}${inp("filedOn", "Complaint filed", "date")}${inp("filedWith", "Filed with")}</div>
    <h4>Laws that may apply</h4>
    <ul class="wbl-laws">${Object.entries(W.LAWS).map(([k, l]) => `<li><label class="wbl-check"><input type="checkbox" data-wbl-law="${k}"${t.laws.includes(k) ? " checked" : ""}> ${e(l.label)}${sug.has(k) && !t.laws.includes(k) ? ' <span class="wbl-sug">suggested</span>' : ""}</label>
      <span class="field-hint">${e(W.period(l))} · ${e(l.agency)}${byId[k] && byId[k].due ? ` · <strong>by ${e(byId[k].due)}</strong>` : ""}</span></li>`).join("")}</ul>
    <h4>Timeline</h4>
    <ul class="wbl-list">${t.events.map(x => `<li><span><strong>${e(x.on)}</strong> · ${e(x.what)} <span class="field-hint">${e(W.KIND[x.kind])}</span></span><button type="button" class="btn btn-sm" data-wbl-remove="${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button></li>`).join("") || '<li class="field-hint">Add each report, reaction and step taken against you.</li>'}</ul>
    <div class="wbl-add"><input type="date" class="field-input" data-new="on" aria-label="Date"><input class="field-input" data-new="what" placeholder="What happened" aria-label="What happened">
      <select class="field-input" data-new="kind" aria-label="Kind">${Object.entries(W.KIND).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <button type="button" class="btn" data-wbl-add>Add to timeline</button></div>
    <div class="wbl-actions">
      <button type="button" class="btn btn-primary" data-wbl-doc="complaint">Draft: complaint worksheet</button>
      <button type="button" class="btn" data-wbl-doc="timeline">Draft: timeline</button>
      <button type="button" class="btn" data-wbl-doc="preserve">Draft: keep-records letter</button>
      <button type="button" class="btn-link" data-wbl-open="charge">Job discrimination charge</button>
      <button type="button" class="btn-link" data-wbl-open="wages">Unpaid wages</button>
      <button type="button" class="btn-link" data-wbl-open="limits">Time limits to file</button>
    </div>
    <div class="wbl-warn">${W.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openWhistleblower = async function openWhistleblower() {
  const W = Whistleblower, wrap = document.createElement("div");
  wrap.className = "whistleblower";
  const draw = () => renderWhistleblower(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.wbl) done(W.set(caseData, { [x.dataset.wbl]: x.value }));
    else if (x.dataset.wblLaw) done(W.toggleLaw(caseData, x.dataset.wblLaw, x.checked));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.wblDoc) { const r = draftWhistleblowerDoc(b.dataset.wblDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("wblAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".wbl-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(W.addEvent(caseData, f)); }
    else if (b.dataset.wblRemove) done(W.removeEvent(caseData, b.dataset.wblRemove));
    else if (b.dataset.wblOpen) {
      wrap.closest("dialog")?.close();
      ({ charge: () => openAgencyCharge?.(), wages: () => openWageClaim?.(), limits: () => openLimitations?.() })[b.dataset.wblOpen]();
    }
  });
  await openDialog({ title: "Whistleblower retaliation", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
