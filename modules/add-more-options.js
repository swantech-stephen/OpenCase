// Function Module: addMoreOptions — the "More options" part of an add form (chronology, discovery lists).
// The form shows only what an entry needs; the rest sits here, and stays open once the person opens it
// (addMoreOpen in globals.js), since the lists re-render after every change.
window.addMoreOptions = function addMoreOptions(key, innerHtml, hint = "") {
  const open = !!(window.addMoreOpen && addMoreOpen[key]);
  return `<details class="add-more" ${open ? "open" : ""} ontoggle="addMoreOpen['${key}'] = this.open">
    <summary>More options${hint ? ` <span class="muted">${esc(hint)}</span>` : ""}</summary>
    <div class="add-more-body">${innerHtml}</div>
  </details>`;
};
