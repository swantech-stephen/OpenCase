// Function Module: docAddressLines
window.docAddressLines = function docAddressLines(value, placeholders) {
  const lines = String(value || "").split("\n").map(line => line.trim()).filter(Boolean);
  return lines.length ? lines.map(esc) : placeholders;
}
