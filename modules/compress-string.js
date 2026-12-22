// Function Module: compressString
// gzip, then base64. The browser does both: the text is streamed through the compressor, and FileReader writes the
// base64 (building it a character at a time took seconds on a large case).
window.compressString = async function compressString(str) {
  const gz = await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error("Couldn't read the compressed case."));
    reader.readAsDataURL(gz);
  });
  return url.slice(url.indexOf(",") + 1);
}
