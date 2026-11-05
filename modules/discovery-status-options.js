// Function Module: discoveryStatusOptions
/** <option> tags for the response status of an interrogatory or request for production */
window.discoveryStatusOptions = function discoveryStatusOptions(kind, selected) {
  return PartySide.discoveryStatusOptions(kind)
    .map(({ value, label }) => `<option value="${value}" ${value === selected ? "selected" : ""}>${esc(label)}</option>`)
    .join("");
}
