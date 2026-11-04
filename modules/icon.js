// Function Module: icon
/**
 * Inline SVG icon. Pass a label only when the icon is the sole content of a control.
 */
window.icon = function icon(name, label = "") {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" ${a11y}>${ICON_PATHS[name] || ""}</svg>`;
}
