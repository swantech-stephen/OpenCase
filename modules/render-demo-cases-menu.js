// Function Module: renderDemoCasesMenu
// Fills the "Demo cases" section of the Demos menu from the demo case list.
window.renderDemoCasesMenu = function renderDemoCasesMenu() {
  const menu = document.getElementById("demoCasesMenu");
  if (!menu) return;
  DemoCases.list().forEach(entry => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "menu-item";
    const title = document.createElement("span");
    title.className = "menu-item-title";
    title.textContent = entry.label;
    const desc = document.createElement("span");
    desc.className = "menu-item-desc";
    desc.textContent = entry.description;
    button.append(title, desc);
    button.addEventListener("click", () => loadSampleMatter(entry.key));
    menu.appendChild(button);
  });
}
