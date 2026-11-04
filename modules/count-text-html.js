// Function Module: countTextHtml
window.countTextHtml = function countTextHtml(text) {
  return esc(text).replace(/#\[([^\]]+)\]/g, (match, tag) => `<span class="exhibit-tag">${tag}</span>`);
}
