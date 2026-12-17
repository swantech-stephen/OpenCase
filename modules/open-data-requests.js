// Function Module: Personal data requests (#892). Each request to a company, its clock, the answer and the appeal,
// with drafts. Logic in data-requests.js.
window.dsrEsc = function dsrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request ("request"), a follow-up when overdue ("followup"), an appeal ("appeal") or a complaint to the regulator ("complaint") for one request */
window.draftDataRequestDoc = function draftDataRequestDoc(which = "request", rid = "") {
  const D = DataRequests, r = D.list(caseData).find(x => x.id === rid);
  if (!r) return { error: `No request ${rid}.` };
  const party = getDocumentContext?.().activeParty || {}, o = { name: party.name || "", email: party.email || "" };
  const [title, html] = which === "request" ? [`${D.KINDS[r.kind]}: ${r.company}`, D.requestHtml(caseData, rid, o)]
    : which === "followup" ? [`Follow-up on privacy request: ${r.company}`, D.followupHtml(caseData, rid, o)]
    : which === "appeal" ? [`Appeal of privacy request: ${r.company}`, D.appealHtml(caseData, rid, o)]
    : which === "complaint" ? [`Privacy complaint about ${r.company}`, D.complaintHtml(caseData, rid, o)] : [];
  if (!title) return { error: "Document is request, followup, appeal or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDataRequests = function renderDataRequests(wrap) {
  const D = DataRequests, e = dsrEsc, items = D.list(caseData), today = new Date().toISOString().slice(0, 10);
  const opts = (map, v, blank) => `${blank ? '<option value="">—</option>' : ""}${Object.entries(map).map(([k, l]) => `<option value="${k}"${v === k ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("")}`;
  const next = items.map(r => ({ r, s: D.status(r, { today }) })).filter(x => x.s.due && x.s.due >= today).sort((a, b) => a.s.due.localeCompare(b.s.due))[0];
  const late = items.filter(r => D.status(r, { today }).stage === "overdue").length;
  wrap.innerHTML = `
    ${late ? `<p class="dsr-due">${late} request${late === 1 ? " is" : "s are"} overdue.</p>` : next ? `<p class="dsr-due">${e(next.r.company)}: ${e(next.s.text)}</p>` : ""}
    <ul class="dsr-list">${items.map(r => {
      const s = D.status(r, { today }), f = (k, label, type = "text") => `<label>${label}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-dsr="${e(r.id)}" data-field="${k}" value="${e(r[k])}" aria-label="${e(label)}, ${e(r.company)}"></label>`;
      const sel = (k, label, map, blank) => `<label>${label}<select class="field-input" data-dsr="${e(r.id)}" data-field="${k}" aria-label="${e(label)}, ${e(r.company)}">${opts(map, r[k], blank)}</select></label>`;
      const can = { followup: s.stage === "overdue", appeal: ["answered"].includes(s.stage), complaint: ["overdue", "answered", "appeal"].includes(s.stage) };
      return `<li><div class="dsr-head"><strong>${e(r.company)}</strong><span>${e(D.KINDS[r.kind])} · ${e(D.LAWS[r.law].label)}</span></div>
        <p class="dsr-status${s.stage === "overdue" ? " is-late" : s.stage === "done" ? " is-done" : ""}">${e(s.text)}</p>
        <div class="dsr-grid">${sel("kind", "Asking to", D.KINDS)}${sel("law", "Law", D.LAWS)}${f("contact", "Where to send it")}${f("sentOn", "Sent", "date")}${f("method", "How sent")}${f("extendedOn", "They extended", "date")}${f("answeredOn", "Answered", "date")}${sel("result", "Answer", D.RESULT, true)}${f("appealedOn", "Appealed", "date")}</div>
        <div class="dsr-row-actions"><button type="button" class="btn btn-sm${s.stage === "draft" ? " btn-primary" : ""}" data-dsr-doc="request" data-id="${e(r.id)}">Draft request</button>
        ${can.followup ? `<button type="button" class="btn btn-sm btn-primary" data-dsr-doc="followup" data-id="${e(r.id)}">Draft follow-up</button>` : ""}
        ${can.appeal ? `<button type="button" class="btn btn-sm" data-dsr-doc="appeal" data-id="${e(r.id)}">Draft appeal</button>` : ""}
        ${can.complaint ? `<button type="button" class="btn btn-sm" data-dsr-doc="complaint" data-id="${e(r.id)}">Draft complaint to the regulator</button>` : ""}
        <button type="button" class="btn btn-sm" data-dsr-remove="${e(r.id)}" aria-label="Remove ${e(r.company)}">Remove</button></div></li>`;
    }).join("") || '<li class="field-hint">No requests yet. Add a company that holds data about you: a phone carrier, an app, a store, a car maker, a data broker.</li>'}</ul>
    <div class="dsr-add">
      <input class="field-input" data-new="company" placeholder="Company" aria-label="Company">
      <select class="field-input" data-new="kind" aria-label="Asking to">${opts(D.KINDS, "access")}</select>
      <select class="field-input" data-new="law" aria-label="Law">${opts(D.LAWS, "other")}</select>
      <button type="button" class="btn" data-dsr-add>Add request</button></div>
    <div class="dsr-links">
      <button type="button" class="btn-link" data-dsr-open="accounts">Online accounts</button>
      <button type="button" class="btn-link" data-dsr-open="preserve">Preservation letters</button>
      <button type="button" class="btn-link" data-dsr-open="records">Public records requests</button></div>
    <div class="dsr-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDataRequests = async function openDataRequests() {
  const D = DataRequests, wrap = document.createElement("div");
  wrap.className = "data-requests";
  const draw = () => renderDataRequests(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.dsr) done(D.edit(caseData, x.dataset.dsr, { [x.dataset.field]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("dsrAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".dsr-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(D.add(caseData, f)); }
    else if (b.dataset.dsrRemove) done(D.remove(caseData, b.dataset.dsrRemove));
    else if (b.dataset.dsrDoc) { const r = draftDataRequestDoc(b.dataset.dsrDoc, b.dataset.id); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dsrOpen) {
      wrap.closest("dialog")?.close();
      ({ accounts: () => openOnlineAccounts?.(), preserve: () => openPreservationLetters?.(), records: () => openRecordsRequests?.() })[b.dataset.dsrOpen]();
    }
  });
  await openDialog({ title: "Personal data requests", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
