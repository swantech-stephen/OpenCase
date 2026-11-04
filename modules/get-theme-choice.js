// Function Module: getThemeChoice
window.getThemeChoice = function getThemeChoice() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch (e) { /* storage blocked: fall back to the system setting */ }
  return "system";
}
