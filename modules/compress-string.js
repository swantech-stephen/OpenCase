// Function Module: compressString
window.compressString = async function compressString(str) {
  const byteArray = new TextEncoder().encode(str);
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  writer.write(byteArray);
  writer.close();

  const compressedArrayBuffer = await new Response(cs.readable).arrayBuffer();
  const bytes = new Uint8Array(compressedArrayBuffer);
  
  // Convert Uint8Array to base64 string
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
