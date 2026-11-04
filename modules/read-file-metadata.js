// Function Module: readFileMetadata
window.readFileMetadata = async function readFileMetadata(file, original) {
  try {
    // Without a stored original there's no server hash, so take one here
    const sha256 = original ? undefined : await sha256Hex(file).catch(() => null);
    return await ExhibitMetadata.extractMetadata(file, original, { sha256 });
  } catch (err) {
    logAI("Metadata Not Read", `${file.name}: ${err.message}`);
    return null;
  }
}
