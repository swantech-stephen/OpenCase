// Function Module: exhibitNeedsMetadata
window.exhibitNeedsMetadata = function exhibitNeedsMetadata(exhibit) {
  return originalsOf(exhibit).some(orig => !findMetadataRecord(orig.id));
}
