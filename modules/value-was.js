// Function Module: valueWas
window.valueWas = function valueWas(text) {
  return text ? `<span class="ingest-was">${esc(text)}</span>` : `<span class="ingest-empty">Empty</span>`;
}
