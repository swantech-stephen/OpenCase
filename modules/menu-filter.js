// Function Module: a "Filter this menu" box at the top of each wide toolbar menu (Evidence, Case, Discovery &
// court, Motions & trial). Typing hides the tools whose name and description don't have every word; a heading
// with nothing left hides too (menu-wide.css). Enter opens the first tool left, Escape clears the box. The box
// empties when the menu closes.
window.menuFilterWords = function menuFilterWords(item) {
  return (item.textContent || "").toLowerCase().replace(/\s+/g, " ");
};

window.filterMenu = function filterMenu(list, query) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  list.querySelectorAll(".menu-item").forEach(item => {
    const hit = !words.length || words.every(w => menuFilterWords(item).includes(w));
    item.classList.toggle("menu-filtered-out", !hit);
    if (hit) shown++;
  });
  const empty = list.querySelector(".menu-filter-empty");
  if (empty) empty.hidden = shown > 0;
  return shown;
};

window.setupMenuFilter = function setupMenuFilter() {
  document.querySelectorAll("#workspace details.menu > .menu-list.menu-wide").forEach(list => {
    if (list.querySelector(".menu-filter")) return;
    const name = (list.parentElement.querySelector(":scope > summary")?.textContent || "").trim();
    const box = document.createElement("div");
    box.className = "menu-filter";
    box.innerHTML = `<input type="search" class="field-input menu-filter-input" placeholder="Filter this menu" aria-label="Filter the ${name.replace(/"/g, "")} menu">`
      + `<p class="menu-filter-empty field-hint" hidden>No tool here matches. Try the search box above the toolbar, or Situations.</p>`;
    list.prepend(box);
    const input = box.querySelector("input");
    input.addEventListener("input", () => filterMenu(list, input.value));
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        const first = [...list.querySelectorAll(".menu-item")].find(i => !i.classList.contains("menu-filtered-out") && !i.hidden && i.offsetParent);
        if (first) first.click();
      } else if (e.key === "Escape" && input.value) {
        e.preventDefault(); e.stopPropagation();
        input.value = ""; filterMenu(list, "");
      }
    });
    list.parentElement.addEventListener("toggle", () => {
      if (!list.parentElement.open && input.value) { input.value = ""; filterMenu(list, ""); }
    });
  });
};
