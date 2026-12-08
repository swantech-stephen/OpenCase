// Function Module: setupDropZone
// zoneEl may be null: then only the file picker is wired (the answer's and discovery documents' "Page" buttons)
window.setupDropZone = function setupDropZone(zoneEl, inputEl, mode) {
  if (!inputEl) return;
  if (zoneEl) setupDropZoneEvents(zoneEl, inputEl, mode);

  // Closing the file picker without choosing a file cancels a "Page" button
  inputEl.addEventListener("cancel", () => {
    targetAppendExhibitIndex = null;
    targetAppendDiscoveryIndex = null;
  });

  inputEl.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      handleFiles([...e.target.files], mode); // copied, since clearing the input empties its list
      e.target.value = ""; // Reset so the same file can be re-selected if needed
    }
  });
}

/** Click, keyboard and drag-and-drop on a drop zone. */
window.setupDropZoneEvents = function setupDropZoneEvents(zoneEl, inputEl, mode) {
  zoneEl.addEventListener("click", (e) => {
    if (e.target === zoneEl || zoneEl.contains(e.target)) {
      inputEl.click();
    }
  });
  // Drop zones are role="button": open the file picker from the keyboard too
  zoneEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      inputEl.click();
    }
  });
  zoneEl.addEventListener("dragover", (e) => { e.preventDefault(); zoneEl.classList.add("hover"); });
  zoneEl.addEventListener("dragleave", () => zoneEl.classList.remove("hover"));
  zoneEl.addEventListener("drop", (e) => {
    e.preventDefault();
    zoneEl.classList.remove("hover");
    // A dropped file is never an answer to a "Page" button, so it starts a new exhibit or document
    targetAppendExhibitIndex = null;
    targetAppendDiscoveryIndex = null;
    // Copy the list: it isn't readable once the event ends
    handleFiles([...e.dataTransfer.files], mode);
  });
}
