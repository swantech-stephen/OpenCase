// Function Module: processTextOrDocxFile
window.processTextOrDocxFile = async function processTextOrDocxFile(file, mode) {
  const ext = file.name.split('.').pop().toLowerCase();
  let extractedText = "";

  if (ext === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
    extractedText = result.value;
  } else if (FreeLaw.DOCTOR_TEXT_TYPES.includes(ext) && originalRefs.get(file)) {
    // Word 97-2003, WordPerfect, RTF and HTML: Doctor (issue #77) reads them properly when the server has it
    const text = await freelawFileText(originalRefs.get(file));
    extractedText = text !== null ? text : await file.text();
  } else {
    extractedText = await file.text();
  }

  await attachPageToExhibitGroup(file, {
    sourceFile: file.name,
    imageBase64: null,
    rawText: extractedText
  }, mode);
}
