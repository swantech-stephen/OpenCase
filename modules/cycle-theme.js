// Function Module: cycleTheme
window.cycleTheme = function cycleTheme() {
  const next = THEME_ORDER[(THEME_ORDER.indexOf(getThemeChoice()) + 1) % THEME_ORDER.length];
  try {
    if (next === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch (e) { /* the choice still applies for this visit */ }
  applyTheme(next);
}
