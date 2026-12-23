// Function Module: matter type on screen. Marks <body data-matter> so CSS hides the court tools ([data-court]) on a
// matter that isn't a lawsuit and shows the records tools ([data-records-only]). "Show court tools" brings them back
// for this browser. openMatterType is the chooser (Case → Get started, the Records menu and the guided start).
window.MATTER_COURT_TOOLS_KEY = "opencase.showCourtTools";

window.applyMatterType = function applyMatterType() {
  const type = MatterType.of(window.caseData);
  document.body.dataset.matter = type;
  let show = false;
  try { show = localStorage.getItem(MATTER_COURT_TOOLS_KEY) === "1"; } catch {}
  document.body.classList.toggle("show-court-tools", show);
  // Labels that read one way for a lawsuit and another for records (the Evidence menu is Documents); the page's
  // translator picks up the new words as they are drawn
  const wording = MatterType.isCourt(window.caseData) ? "court" : "records";
  document.querySelectorAll("[data-records-text]").forEach(el => {
    if (el.dataset.wording === wording || (wording === "court" && !el.dataset.wording)) return;
    el.dataset.wording = wording;
    el.textContent = wording === "court" ? el.dataset.courtText : el.dataset.recordsText;
  });
  // The same for the windows (#1380): with the court tools showing, a lawsuit's words stay
  setScreenDialect(wording === "records" && !show ? "records" : "court");
  const label = document.getElementById("matterTypeLabel");
  if (label) {
    const t = MatterType.find(type);
    label.textContent = t.court ? "" : tr(t.short);
    label.hidden = t.court;
  }
};

/**
 * Text that leaves the app (a CSV, a copied page, a draft for someone else), in this matter's words (#1395): on a
 * records matter "Exhibit 3, Pg 1" reads "Document 3, Pg 1", as it does on the screen. Only a document's label
 * changes, never other words. A lawsuit, or a records matter with the court tools showing, keeps Exhibit.
 */
window.exportDocText = function exportDocText(text) {
  const t = text == null ? "" : String(text);
  return window.screenDialect === "records" ? t.replace(/\bExhibit(?= (?:\d+|[A-Z]{1,2})\b)/g, "Document") : t;
};

window.setShowCourtTools = function setShowCourtTools(on) {
  try { localStorage.setItem(MATTER_COURT_TOOLS_KEY, on ? "1" : "0"); } catch {}
  applyMatterType();
  if (!document.body.classList.contains("show-court-tools") && !MatterType.tabAllowed(caseData, currentWorkspaceTab())) setWorkspaceTab("overview", { scroll: false });
  else renderWorkspaceTabs();
};

/** Sets the matter type, with undo, and redraws. Returns true when it changed. */
window.setMatterType = function setMatterType(id) {
  const probe = { matterType: caseData.matterType };
  if (!MatterType.set(probe, id)) return false;
  checkpointCase("changing what kind of matter this is");
  MatterType.set(caseData, id);
  saveCaseState();
  applyMatterType();
  if (!MatterType.tabAllowed(caseData, currentWorkspaceTab())) setWorkspaceTab("overview", { scroll: false });
  renderAll();
  return true;
};

/** Names the matter, with undo, and redraws the heading. Returns true when it changed. */
window.setMatterName = function setMatterName(name) {
  const probe = { caseInfo: { ...(caseData.caseInfo || {}) } };
  if (!MatterType.setName(probe, name)) return false;
  checkpointCase("naming this matter");
  MatterType.setName(caseData, name);
  saveCaseState();
  renderMatterHeader();
  return true;
};

window.openMatterType = async function openMatterType() {
  const current = MatterType.of(caseData);
  let show = false;
  try { show = localStorage.getItem(MATTER_COURT_TOOLS_KEY) === "1"; } catch {}
  const wrap = document.createElement("div");
  wrap.className = "matter-type";
  wrap.innerHTML = `
    <label class="matter-type-name"><span>${esc(tr("Name"))}</span>
      <input type="text" class="field-input" name="matterName" maxlength="120" value="${esc(MatterType.nameOf(caseData))}" placeholder="${esc(tr("For example: Our household, or the farm's name"))}">
      <span class="muted">${esc(tr("Shown at the top when the matter has no parties. A lawsuit goes by its parties' names."))}</span></label>
    <fieldset class="matter-type-choices"><legend>What is this matter?</legend>
      ${MatterType.TYPES.map(t => `<label class="matter-type-option"><input type="radio" name="matterType" value="${esc(t.id)}"${t.id === current ? " checked" : ""}>
        <span><strong>${esc(tr(t.label))}</strong><span class="muted">${esc(tr(t.detail))}</span></span></label>`).join("")}
    </fieldset>
    <label class="matter-type-court"><input type="checkbox" name="showCourtTools"${show ? " checked" : ""}>
      <span>${esc(tr("Show the court tools anyway"))}<span class="muted">${esc(tr("For records you may take to court later. Only on this computer."))}</span></span></label>
    <p class="muted">${esc(tr("Nothing is deleted when you change this; it only changes which tools are shown."))}</p>`;
  const result = await openDialog({ title: "Kind of matter", content: wrap,
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Save", value: "save", variant: "primary" }] });
  if (result !== "save") return false;
  setShowCourtTools(wrap.querySelector('input[name="showCourtTools"]').checked);
  setMatterName(wrap.querySelector('input[name="matterName"]').value);
  const picked = wrap.querySelector('input[name="matterType"]:checked');
  if (picked) setMatterType(picked.value);
  else applyMatterType();
  return true;
};
