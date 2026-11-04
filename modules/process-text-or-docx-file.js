// Function Module: processTextOrDocxFile
window.processTextOrDocxFile = async function processTextOrDocxFile(file, mode) {
  const ext = file.name.split('.').pop().toLowerCase();
  let extractedText = "";

  if (ext === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer });
    extractedText = result.value;
  } else {
    extractedText = await file.text();
  }

  await attachPageToExhibitGroup(file, {
    sourceFile: file.name,
    imageBase64: null,
    rawText: extractedText
  }, mode);
}
