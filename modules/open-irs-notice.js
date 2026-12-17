// Function Module: IRS notice (#871). The notice, what it means, the dates, the options and drafts. Logic in irs-notice.js.
window.irsEsc = function irsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the response ("response"), the request for more time ("extension") or the Form 12153 worksheet ("cdp") */
window.draftIrsNoticeDoc = function draftIrsNoticeDoc(which = "response") {
  const I = IrsNotice;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "response" ? ["Response to IRS notice", I.responseHtml(caseData, { name })]
    : which === "extension" ? ["Request for more time to respond to the IRS", I.extensionHtml(caseData, { name })]
    : which === "cdp" ? ["Worksheet: collection due process hearing request (Form 12153)", I.cdpHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is response, extension or cdp." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderIrsNotice = function renderIrsNotice(wrap) {
  const I = IrsNotice, e = irsEsc, t = I.read(caseData), d = I.dates(caseData);
  const val = k => k === "amount" ? (t.amount ? (t.amount / 100).toFixed(2) : "") : t[k] || "";
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-irs="${k}" value="${e(val(k))}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-irs="${k}"><option value="">—</option>${Object.entries(map).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("")}</select></label>`;
  const chk = (k, label) => `<label class="irs-check"><input type="checkbox" data-irs="${k}"${t[k] ? " checked" : ""}> ${e(label)}</label>`;
  const key = d.petitionBy ? `Tax Court petition due ${d.petitionBy}` : d.cdpBy ? `Hearing request due ${d.cdpBy}` : d.mathBy ? `Ask to reverse by ${d.mathBy}` : d.respondBy ? `Respond by ${d.respondBy}${d.respondEstimated ? " (about)" : ""}` : "";
  wrap.innerHTML = `
    ${key ? `<p class="irs-due">${e(key)}</p>` : ""}
    <div class="irs-grid">${sel("notice", "Which notice", I.NOTICES)}${inp("noticeDate", "Date on the notice", "date")}${inp("responseBy", "Response date printed on it", "date")}
      ${inp("taxYear", "Tax year")}${inp("amount", "Amount on the notice ($)")}${sel("agree", "Do you agree?", I.AGREE)}</div>
    <div class="irs-checks">${chk("abroad", "The notice was addressed to me outside the U.S.")}</div>
    <label class="irs-wide">What the notice changed, and what's actually correct <textarea class="field-input" rows="3" data-irs="changed">${e(t.changed)}</textarea></label>
    <h4>Documents to send</h4>
    <ul class="irs-list">${t.docs.map(x => `<li><span>${e(x.what)}</span><button type="button" class="btn btn-sm" data-irs-remove="${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Add each document that shows what\'s correct (a corrected 1099, a receipt, a statement).</li>'}</ul>
    <div class="irs-add"><input class="field-input" data-new="what" placeholder="Document" aria-label="Document"><button type="button" class="btn" data-irs-add>Add document</button></div>
    <h4>What you've done</h4>
    <div class="irs-grid">${inp("responseSentOn", "Response sent", "date")}${inp("extensionAskedOn", "More time asked", "date")}${inp("petitionFiledOn", "Tax Court petition filed", "date")}${inp("cdpRequestedOn", "Hearing requested", "date")}${sel("plan", "If you owe and can't pay", I.PLAN)}</div>
    <div class="irs-checks">${chk("tasContacted", "Contacted the Taxpayer Advocate")}${chk("litcContacted", "Contacted a Low Income Taxpayer Clinic")}</div>
    <div class="irs-actions">
      <button type="button" class="btn btn-primary" data-irs-doc="response">Draft: response letter</button>
      <button type="button" class="btn" data-irs-doc="extension">Draft: request for more time</button>
      <button type="button" class="btn" data-irs-doc="cdp">Draft: hearing request worksheet (Form 12153)</button>
    </div>
    <div class="irs-warn">${I.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openIrsNotice = async function openIrsNotice() {
  const I = IrsNotice, wrap = document.createElement("div");
  wrap.className = "irs-notice";
  const draw = () => renderIrsNotice(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.irs) done(I.set(caseData, { [x.dataset.irs]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.irsDoc) { const r = draftIrsNoticeDoc(b.dataset.irsDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("irsAdd" in b.dataset) done(I.addDoc(caseData, { what: wrap.querySelector('.irs-add [data-new="what"]').value }));
    else if (b.dataset.irsRemove) done(I.removeDoc(caseData, b.dataset.irsRemove));
  });
  await openDialog({ title: "IRS notice", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
