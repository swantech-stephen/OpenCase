// Function Module: Change of address (#776). Enter the new address, phone or email; every new draft's signature block
// uses it, and the notice to the court and the other side is tracked and drafted. Logic in contact-change.js.
window.ccEsc = function ccEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ccWatching = function ccWatching() { return !!(caseData.docketWatch && caseData.docketWatch.url); };

/** Drafts the notice for a change (the latest by default); returns { title } or { error } */
window.draftContactChange = function draftContactChange(id) {
  const c = id ? ContactChange.list(caseData).find(x => x.id === id) : ContactChange.latest(caseData);
  if (!c) return { error: "Enter the new address, phone or email first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const party = ctx.activeRole || "Plaintiff", heading = "NOTICE OF CHANGE OF ADDRESS";
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${ContactChange.noticeHtml(caseData, c.id, { party, name: ctx.activeParty || "" })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}</div>`;
  createDraft("notice", "Notice of Change of Address", html);
  saveCaseState();
  return { title: "Notice of Change of Address" };
};

window.renderContactChange = function renderContactChange(wrap) {
  const CC = ContactChange, e = ccEsc, now = CC.current(caseData), c = CC.latest(caseData);
  const steps = CC.checklist(c, { watching: ccWatching() });
  wrap.innerHTML = `
    <p class="field-hint">Moved, or have a new phone or email? Tell the court and the other side, or you can miss notices, hearings and orders.</p>
    <div class="cc-now"><strong>On file now</strong><div>${e(now.address || "No address").replace(/\n/g, "<br>")}</div><div>${e(now.phone || "No phone")} · ${e(now.email || "No email")}</div></div>
    <h3 class="cc-h">New contact info</h3>
    <div class="cc-grid">
      <label class="cc-wide">New mailing address <textarea class="field-input" rows="2" data-cc-new="address" placeholder="Leave blank to keep the current one"></textarea></label>
      <label>New phone <input class="field-input" data-cc-new="phone" inputmode="tel"></label>
      <label>New email <input class="field-input" data-cc-new="email" inputmode="email"></label>
      <label>Starting <input type="date" class="field-input" data-cc-new="effectiveOn"></label>
    </div>
    <div class="cc-actions"><button type="button" class="btn btn-primary" data-cc-save>Save the change</button></div>
    ${c ? `
    <h3 class="cc-h">Telling everyone (new info starting ${e(new Date(`${c.effectiveOn}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }))})</h3>
    <div class="cc-grid">
      <label>Filed with the clerk <input type="date" class="field-input" data-cc-date="filedOn" value="${e(c.filedOn || "")}"></label>
      <label>Served on the other side <input type="date" class="field-input" data-cc-date="servedOn" value="${e(c.servedOn || "")}"></label>
    </div>
    <ul class="cc-steps">${steps.map(s => s.key ? `<li><label><input type="checkbox" data-cc-step="${e(s.key)}"${s.done ? " checked" : ""}> ${e(s.text)}</label></li>` : `<li class="${s.done ? "is-done" : ""}">${s.done ? "✓" : "○"} ${e(s.text)}</li>`).join("")}</ul>
    <div class="cc-actions"><button type="button" class="btn" data-cc-draft>Draft the notice</button></div>` : ""}
    <div class="cc-warn">${CC.warnings(caseData).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <p class="field-hint">New drafts use the new info in the signature block. Check your court's rules; this is information, not legal advice.</p>`;
};

window.openContactChange = async function openContactChange() {
  const wrap = document.createElement("div");
  wrap.className = "contact-change";
  const draw = () => renderContactChange(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, c = ContactChange.latest(caseData);
    let r;
    if (t.dataset.ccDate && c) r = ContactChange.update(caseData, c.id, { [t.dataset.ccDate]: t.value });
    else if (t.dataset.ccStep && c) r = ContactChange.update(caseData, c.id, { done: { [t.dataset.ccStep]: t.checked } });
    else return;
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-cc-save")) {
      const fields = {};
      wrap.querySelectorAll("[data-cc-new]").forEach(i => { if (i.value.trim()) fields[i.dataset.ccNew] = i.value; });
      const r = ContactChange.record(caseData, fields);
      if (r.error) return notify(r.error, "error");
      saveCaseState(); renderAll?.(); notify("Saved. New drafts will use it; now file the notice.", "success"); draw();
    }
    if (b.hasAttribute("data-cc-draft")) {
      const r = draftContactChange();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
      draw();
    }
  });
  await openDialog({ title: "Change of address", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
