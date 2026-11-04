// Function Module: esc
/**
 * Escapes text for use inside HTML element content or quoted attributes.
 * Every user- or AI-supplied value interpolated into an innerHTML template must go through this.
 */
window.esc = function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
