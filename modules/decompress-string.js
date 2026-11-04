// Function Module: decompressString
window.decompressString = async function decompressString(base64Str) {
  const binaryStr = atob(base64Str);
  const bytes = Uint8Array.from(binaryStr, c => c.charCodeAt(0));
  
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();

  const decompressedArrayBuffer = await new Response(ds.readable).arrayBuffer();
  return new TextDecoder().decode(decompressedArrayBuffer);
}
