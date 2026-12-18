// Function Module: workspace tabs — the case workspace split into tabs, so a large case isn't one long scroll.
// Each section in opencase.html names its tab with data-workspace-tab; "All" shows every section as before.
// The chosen tab is kept in this browser. revealInWorkspace(el) switches to the tab holding an element, for the
// links that jump to a fact, a request or a search result.
window.WORKSPACE_TAB_KEY = "opencase.workspaceTab";

window.workspaceTabList = function workspaceTabList() {
  const n = list => (Array.isArray(list) ? list.length : 0);
  const d = window.caseData || {};
  const courtTools = MatterType.isCourt(d) || document.body.classList.contains("show-court-tools");
  return [
    { id: "overview", label: "Overview" },
    { id: "chronology", label: "Chronology", count: n(d.timeline) },
    { id: "claims", label: "Claims & relief", count: n(d.counts) },
    { id: "discovery", label: "Discovery", count: n(d.interrogatories) + n(d.documentRequests) },
    { id: "court", label: "Court & clerk", count: n(d.clerkCalendar) },
    { id: "all", label: "All" }
  ].filter(t => courtTools || !MatterType.COURT_TABS.includes(t.id));
};

window.currentWorkspaceTab = function currentWorkspaceTab() {
  let saved = "";
  try { saved = localStorage.getItem(WORKSPACE_TAB_KEY) || ""; } catch {}
  return workspaceTabList().some(t => t.id === saved) ? saved : "overview";
};

/** Shows one tab's sections (all of them for "all") and remembers the choice. */
window.setWorkspaceTab = function setWorkspaceTab(id, { focus = false, scroll = true } = {}) {
  if (!workspaceTabList().some(t => t.id === id)) id = "overview";
  try { localStorage.setItem(WORKSPACE_TAB_KEY, id); } catch {}
  document.querySelectorAll("#workspace [data-workspace-tab]").forEach(el => {
    el.classList.toggle("workspace-tab-hidden", id !== "all" && el.dataset.workspaceTab !== id);
  });
  renderWorkspaceTabs();
  if (scroll) {
    const ws = document.getElementById("workspace");
    const bar = document.getElementById("workspaceTabs");
    // Back to the top of the tab, keeping the tab bar in view
    if (ws && bar && ws.scrollTop > bar.offsetTop) ws.scrollTop = bar.offsetTop;
  }
  if (focus) document.querySelector(`#workspaceTabs [data-tab="${id}"]`)?.focus();
};

/** The tab bar, with how many items each tab holds. Called from renderAll so the counts stay current. */
window.renderWorkspaceTabs = function renderWorkspaceTabs() {
  const bar = document.getElementById("workspaceTabs");
  if (!bar) return;
  const current = currentWorkspaceTab();
  bar.innerHTML = workspaceTabList().map(t => `
    <button type="button" role="tab" class="workspace-tab${t.id === current ? " is-active" : ""}" data-tab="${t.id}"
      aria-selected="${t.id === current}" tabindex="${t.id === current ? 0 : -1}">${esc(t.label)}${t.count ? ` <span class="workspace-tab-count">${t.count}</span>` : ""}</button>`).join("");
};

/** Switches to the tab holding `el` when it is hidden, so a jump to it lands. Returns el. */
window.revealInWorkspace = function revealInWorkspace(el) {
  const section = el && el.closest ? el.closest("#workspace [data-workspace-tab]") : null;
  if (section && section.classList.contains("workspace-tab-hidden")) setWorkspaceTab(section.dataset.workspaceTab, { scroll: false });
  return el;
};

window.initWorkspaceTabs = function initWorkspaceTabs() {
  const bar = document.getElementById("workspaceTabs");
  if (!bar) return;
  bar.addEventListener("click", e => {
    const tab = e.target.closest("[data-tab]");
    if (tab) setWorkspaceTab(tab.dataset.tab, { focus: true });   // the bar is redrawn: keep focus on the tab
  });
  // Arrow keys move between tabs, Home and End to the ends
  bar.addEventListener("keydown", e => {
    const ids = workspaceTabList().map(t => t.id);
    const i = ids.indexOf(currentWorkspaceTab());
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ids.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault();
    setWorkspaceTab(ids[(next + ids.length) % ids.length], { focus: true });
  });
  setWorkspaceTab(currentWorkspaceTab(), { scroll: false });
};
