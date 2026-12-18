// Function Module: keeps an open toolbar menu inside the column it opens in (the workspace clips what runs past
// its edge, between the side panels). A wide menu (menu-wide.css) is narrowed to that column and slides left until
// it fits; it goes back to its place when it closes.
window.fitOpenMenu = function fitOpenMenu(details) {
  const list = details && details.querySelector(":scope > .menu-list");
  if (!list) return;
  list.style.removeProperty("left");
  list.style.removeProperty("width");
  if (!details.open || window.innerWidth <= 640) return;
  const col = details.closest("#workspace") || document.documentElement;
  const b = col.getBoundingClientRect();
  const lo = Math.max(0, b.left) + 8, hi = Math.min(window.innerWidth, b.right) - 8;
  if (list.classList.contains("menu-wide")) list.style.width = `${Math.max(240, Math.min(980, hi - lo))}px`;
  const r = list.getBoundingClientRect();
  if (r.right > hi) list.style.left = `${-Math.min(r.right - hi, Math.max(0, r.left - lo))}px`;
};

window.setupMenuFit = function setupMenuFit() {
  document.querySelectorAll("details.menu").forEach(d => d.addEventListener("toggle", () => fitOpenMenu(d)));
  window.addEventListener("resize", () => document.querySelectorAll("details.menu[open]").forEach(fitOpenMenu));
};
