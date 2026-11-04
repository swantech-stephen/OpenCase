// Function Module: toggleMetadataPanel
window.toggleMetadataPanel = function toggleMetadataPanel(el) {
  if (el.open) openMetadataPanels.add(el.dataset.key);
  else openMetadataPanels.delete(el.dataset.key);
}
