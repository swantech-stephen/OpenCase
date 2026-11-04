// Function Module: processImageFile
window.processImageFile = async function processImageFile(file, mode) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      await attachPageToExhibitGroup(file, {
        sourceFile: file.name,
        imageBase64: e.target.result,
        rawText: ""
      }, mode);
      resolve();
    };
    reader.readAsDataURL(file);
  });
}
