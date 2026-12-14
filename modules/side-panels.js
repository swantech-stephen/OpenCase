// Function Module: hide or show the Documents (left) and Activity (right) panels, so the workspace can use the
// whole width. A hidden panel leaves a slim rail with a button to bring it back; the choice is remembered.

window.SIDE_PANEL_KEY = "opencase.sidePanels";

window.sidePanelState = function sidePanelState() {
  try { return { left: true, right: true, ...JSON.parse(localStorage.getItem(SIDE_PANEL_KEY) || "{}") }; }
  catch { return { left: true, right: true }; }
};

window.applySidePanels = function applySidePanels() {
  const state = sidePanelState();
  const app = document.getElementById("app-container");
  if (!app) return;
  ["left", "right"].forEach(side => {
    const open = state[side] !== false;
    app.classList.toggle(`${side}-collapsed`, !open);
    const aside = document.getElementById(`sidebar-${side}`);
    if (!aside) return;
    let rail = aside.querySelector(".panel-rail");
    if (!rail) {
      const name = side === "left" ? "documents" : "activity";
      rail = document.createElement("button");
      rail.type = "button";
      rail.className = "panel-rail";
      rail.setAttribute("aria-controls", `sidebar-${side}`);
      rail.setAttribute("aria-label", `Show the ${name} panel`);
      rail.title = `Show the ${name} panel`;
      rail.innerHTML = `<span aria-hidden="true">${side === "left" ? "»" : "«"}</span><span class="panel-rail-label">${name === "documents" ? "Documents" : "Activity"}</span>`;
      rail.addEventListener("click", () => toggleSidePanel(side));
      aside.prepend(rail);
    }
    rail.hidden = open;
    aside.querySelector(`.panel-toggle[data-panel="${side}"]`)?.setAttribute("aria-expanded", String(open));
  });
};

window.toggleSidePanel = function toggleSidePanel(side, open) {
  const state = sidePanelState();
  state[side] = typeof open === "boolean" ? open : state[side] === false;
  try { localStorage.setItem(SIDE_PANEL_KEY, JSON.stringify(state)); } catch { /* private mode: still applies for this visit */ }
  applySidePanels();
  // Move focus to whichever control is now visible, so keyboard users don't lose their place
  const aside = document.getElementById(`sidebar-${side}`);
  (state[side] ? aside?.querySelector(".panel-toggle") : aside?.querySelector(".panel-rail"))?.focus();
};

// Menus open from the toolbar can be walked with the arrow keys; Home and End jump to the ends
window.handleMenuArrowKeys = function handleMenuArrowKeys(e) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const menu = e.target.closest?.("details.menu[open]");
  if (!menu) return;
  const items = [...menu.querySelectorAll(".menu-item")].filter(b => !b.disabled && b.offsetParent !== null);
  if (!items.length) return;
  e.preventDefault();
  const at = items.indexOf(document.activeElement);
  let next;
  if (e.key === "Home") next = 0;
  else if (e.key === "End") next = items.length - 1;
  else if (at < 0) next = e.key === "ArrowDown" ? 0 : items.length - 1;
  else next = (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
  items[next].focus();
};

// The search button shows the shortcut for this computer
window.labelSearchShortcut = function labelSearchShortcut() {
  const key = document.getElementById("toolbarSearchKey");
  if (key && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) key.textContent = "⌘K";
};
