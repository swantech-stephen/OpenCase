// Function Module: Name change (#815). The person, names, the state's steps and dates from filing, drafts of the
// petition outline, the newspaper notice and letters to agencies after the order. Logic in name-change.js.
window.ncEsc = function ncEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the petition outline ("petition"), the newspaper notice ("notice") or a letter to an agency ("agency",
 *  with agencyId); returns { title } or { error } */
window.draftNameChangeDoc = function draftNameChangeDoc(which = "petition", { agencyId = "" } = {}) {
  const N = NameChange, t = N.read(caseData);
  if (!t.currentName && !t.newName) return { error: "Enter the current and the new name first." };
  let kind, title, html;
  if (which === "petition") [kind, title, html] = ["motion", "Outline: petition to change name", N.petitionOutlineHtml(caseData)];
  else if (which === "notice") [kind, title, html] = ["letter", "Notice of petition to change name (for the newspaper)", N.publicationNoticeHtml(caseData)];
  else if (which === "agency") {
    const a = t.agencies.find(x => x.id === agencyId);
    if (!a) return { error: "Pick an agency from the list (it appears once the order date is entered)." };
    [kind, title, html] = ["letter", `Name change letter to ${a.name}`, N.agencyLetterHtml(caseData, a.id)];
  } else return { error: "Document is petition, notice or agency." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderNameChange = function renderNameChange(wrap) {
  const N = NameChange, e = ncEsc, t = N.read(caseData), tl = N.timeline(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-nc="${k}" value="${e(t[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Many courts have their own name change forms; use them where they exist. The steps below are starting points to check with the clerk.</p>
    <div class="nc-grid">
      <label>State <select class="field-input" data-nc="state"><option value="">Choose…</option>${Object.entries(N.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      <label>Whose name <select class="field-input" data-nc="person"><option value="adult"${t.person === "adult" ? " selected" : ""}>Mine (adult)</option><option value="child"${t.person === "child" ? " selected" : ""}>A child's</option></select></label>
      ${inp("county", "County")}${inp("currentName", "Current name")}${inp("newName", "New name")}${inp("reason", "Reason")}${inp("address", "Address")}
      ${t.person === "child" ? `${inp("otherParent", "Other parent")}<label class="nc-check"><input type="checkbox" data-nc-consent${t.otherParentConsents ? " checked" : ""}> Other parent consents in writing</label>` : ""}
      ${inp("newspaper", "Legal newspaper")}${inp("filedOn", "Filed on", "date")}${inp("publishStartOn", "Publication started", "date")}${inp("hearingOn", "Hearing", "date")}${inp("orderOn", "Order signed", "date")}</div>
    ${tl.publishBy || tl.hearingFrom ? `<p class="nc-dates">${tl.publishBy ? `Publish by <strong>${e(tl.publishBy)}</strong>. ` : ""}${tl.publishEnds ? `Last run about <strong>${e(tl.publishEnds)}</strong>. ` : ""}${tl.hearingFrom ? `Hearing no earlier than <strong>${e(tl.hearingFrom)}</strong>.` : ""}</p>` : ""}
    ${t.agencies.length ? `<h3 class="nc-h">Update your name with</h3><ul class="nc-list">${t.agencies.map(a => `<li class="nc-item"><label class="nc-check"><input type="checkbox" data-nc-agency="${e(a.id)}"${a.doneOn ? " checked" : ""}> ${e(a.name)}${a.doneOn ? ` <span class="nc-meta">done ${e(a.doneOn)}</span>` : ""}</label>
      <button type="button" class="btn btn-small" data-nc-letter="${e(a.id)}">Draft letter</button><button type="button" class="btn btn-small" data-nc-del="${e(a.id)}">Remove</button></li>`).join("")}</ul>
      <div class="nc-add"><input class="field-input" data-nc-new placeholder="Another agency or company"><button type="button" class="btn" data-nc-go>Add</button></div>` : ""}
    <div class="nc-actions">
      <button type="button" class="btn btn-primary" data-nc-doc="petition">Draft: petition outline</button>
      <button type="button" class="btn" data-nc-doc="notice">Draft: newspaper notice</button>
    </div>
    <div class="nc-warn">${N.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Check the current law and the court's forms. Information, not legal advice.</p>`;
};

window.openNameChange = async function openNameChange() {
  const N = NameChange, wrap = document.createElement("div");
  wrap.className = "name-change";
  const draw = () => renderNameChange(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const today = () => new Date().toISOString().slice(0, 10);
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.nc) done(N.set(caseData, { [x.dataset.nc]: x.value }));
    else if (x.hasAttribute("data-nc-consent")) done(N.set(caseData, { otherParentConsents: x.checked }));
    else if (x.dataset.ncAgency) done(N.setAgency(caseData, x.dataset.ncAgency, x.checked ? today() : ""));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const drafted = r => (r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"));
    if (b.dataset.ncDoc) return drafted(draftNameChangeDoc(b.dataset.ncDoc));
    if (b.dataset.ncLetter) return drafted(draftNameChangeDoc("agency", { agencyId: b.dataset.ncLetter }));
    if (b.dataset.ncDel) { N.removeAgency(caseData, b.dataset.ncDel); return done(); }
    if (b.hasAttribute("data-nc-go")) done(N.addAgency(caseData, wrap.querySelector("[data-nc-new]").value));
  });
  await openDialog({ title: "Name change", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
