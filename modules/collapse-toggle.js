// Function Module: collapse helper shared by Actions required and the Evidence sidebar.
// A section is a header button (aria-expanded) plus a body element. Choices are saved per case in localStorage.
window.collapseStore = function collapseStore() {
  const key = CollapseState.storageKey(window.caseData);
  if (!window.collapseCache || window.collapseCache.key !== key) {
    window.collapseCache = { key, state: CollapseState.load(window.localStorage, key) };
  }
  return window.collapseCache;
};

window.collapseIsOpen = function collapseIsOpen(id, defaultOpen) {
  return CollapseState.isOpen(collapseStore().state, id, defaultOpen);
};

window.collapseBodyId = function collapseBodyId(id) {
  return "collapse-body-" + String(id).replace(/[^a-zA-Z0-9_-]+/g, "-");
};

/** Button that shows/hides the body from collapseBodyAttrs(id). labelHtml must already be escaped. */
window.collapseButtonHtml = function collapseButtonHtml(id, open, labelHtml, extraClass) {
  return `<button type="button" class="collapse-toggle${extraClass ? " " + extraClass : ""}" data-collapse-id="${esc(id)}" aria-expanded="${open ? "true" : "false"}" aria-controls="${esc(collapseBodyId(id))}" onclick="toggleCollapse(this.dataset.collapseId)"><span class="collapse-chevron" aria-hidden="true"></span>${labelHtml}</button>`;
};

/** Attributes for the body element, so a re-render starts in the saved state. */
window.collapseBodyAttrs = function collapseBodyAttrs(id, open) {
  return `class="collapse-body" id="${esc(collapseBodyId(id))}"${open ? "" : " hidden"}`;
};

window.setCollapseOpen = function setCollapseOpen(id, open) {
  const store = collapseStore();
  store.state[id] = open;
  CollapseState.save(window.localStorage, store.key, store.state);
  const body = document.getElementById(collapseBodyId(id));
  if (body) body.hidden = !open;
  document.querySelectorAll("[data-collapse-id]").forEach(btn => {
    if (btn.getAttribute("data-collapse-id") === id) btn.setAttribute("aria-expanded", open ? "true" : "false");
  });
};

/** Flip one section in place, so text typed elsewhere in the list is not lost to a re-render. */
window.toggleCollapse = function toggleCollapse(id) {
  const btn = Array.from(document.querySelectorAll("[data-collapse-id]")).find(b => b.getAttribute("data-collapse-id") === id);
  const open = btn ? btn.getAttribute("aria-expanded") === "true" : collapseIsOpen(id, true);
  setCollapseOpen(id, !open);
};

/** Open or close every section on screen whose id starts with prefix (e.g. "exhibit:"). */
window.setAllCollapsed = function setAllCollapsed(prefix, collapsed) {
  document.querySelectorAll("[data-collapse-id]").forEach(btn => {
    const id = btn.getAttribute("data-collapse-id");
    if (id.indexOf(prefix) === 0) setCollapseOpen(id, !collapsed);
  });
};

/** "Expand all" / "Collapse all" pair for the sections whose id starts with prefix. */
window.collapseAllButtonsHtml = function collapseAllButtonsHtml(prefix) {
  return `<span class="collapse-all-actions"><button type="button" class="btn-action" onclick="setAllCollapsed('${esc(prefix)}', false)">Expand all</button><button type="button" class="btn-action" onclick="setAllCollapsed('${esc(prefix)}', true)">Collapse all</button></span>`;
};
