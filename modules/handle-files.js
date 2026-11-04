// Function Module: handleFiles
window.handleFiles = async function handleFiles(files, mode = 'exhibits') {
  for (let file of files) {
    const ext = file.name.split('.').pop().toLowerCase();

    // Keep the untouched file on the server before it is converted into page images and text
    const original = await storeOriginal(file);
    if (original) originalRefs.set(file, original);

    // Read the metadata from the same untouched file, not from the re-encoded page images
    if (mode === 'exhibits') {
      const metadata = await readFileMetadata(file, original);
      if (metadata) metadataRefs.set(file, metadata);
    }

    if (ext === 'pdf') {
      await processPdfByPage(file, mode);
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      await processImageFile(file, mode);
    } else {
      await processTextOrDocxFile(file, mode);
    }
  }

  // Clear target pointers after processing complete file batch
  targetAppendExhibitIndex = null;

  // A newly uploaded answer is read straight away; the user reviews what it would change
  if (mode === 'answer' && typeof autoReadAnswer === "function") await autoReadAnswer();
}
