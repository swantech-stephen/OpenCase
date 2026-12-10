// Function Module: processUploadedFile — one uploaded file into the case: its original is kept on the server, its
// metadata read (exhibits), then it is turned into pages by type. Returns the stored original, or null.
// handleFiles calls it for each file picked; processEmailFile calls it for each of an email's attachments.
window.processUploadedFile = async function processUploadedFile(file, mode = 'exhibits') {
  const ext = file.name.split('.').pop().toLowerCase();
  const mediaKind = MediaExhibit.kindOf(file.name, file.type);

  // Keep the untouched file on the server before it is converted into page images and text
  const original = await storeOriginal(file);
  if (original) originalRefs.set(file, original);

  // Read metadata for exhibits
  if (mode === 'exhibits') {
    const metadata = await readFileMetadata(file, original);
    if (metadata) metadataRefs.set(file, metadata);
  }

  if (mediaKind) {
    await processMediaFile(file, mode);
  } else if (EmailFiles.isEmail(file.name)) {
    await processEmailFile(file, mode);
  } else if (ext === 'pdf') {
    await processPdfByPage(file, mode);
  } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    await processImageFile(file, mode);
  } else {
    await processTextOrDocxFile(file, mode);
  }
  return original || null;
};
