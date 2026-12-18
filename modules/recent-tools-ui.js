// Function Module: remembers the tools a person opens (toolbar menu items, Situations tools, featured buttons and
// palette commands) in this browser, newest first (RecentTools), for the command palette and the Situations dialog.
window.RECENT_TOOLS_KEY = "opencase.recentTools";

window.recentToolLabels = function recentToolLabels() {
  try { return RecentTools.clean(JSON.parse(localStorage.getItem(RECENT_TOOLS_KEY) || "[]")); } catch { return []; }
};

window.rememberRecentTool = function rememberRecentTool(label) {
  try { localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(RecentTools.record(recentToolLabels(), label))); } catch { /* private mode */ }
};

// The name a button goes by: its title line when it has one (menu items), else its own text without an icon
window.recentToolLabelOf = function recentToolLabelOf(btn) {
  const title = btn.querySelector(".menu-item-title");
  if (title) return title.textContent;
  const copy = btn.cloneNode(true);
  copy.querySelectorAll("[aria-hidden=true], .uq-count").forEach(n => n.remove());
  return copy.textContent;
};

window.setupRecentTools = function setupRecentTools() {
  document.addEventListener("click", e => {
    const btn = e.target.closest?.("#workspace details.menu .menu-item, #situationLibrary .slib-item, #workspace .toolbar-featured .btn-featured");
    if (btn && !btn.disabled) rememberRecentTool(recentToolLabelOf(btn));
  }, true);
};
