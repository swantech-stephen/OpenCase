// Function Module: applyTheme
window.applyTheme = function applyTheme(choice) {
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", choice);
  const button = document.getElementById("themeToggle");
  if (button) {
    button.textContent = `Theme: ${THEME_LABELS[choice]}`;
    button.title = "Switch between System, Light and Dark";
  }
}
