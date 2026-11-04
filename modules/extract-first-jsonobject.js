// Function Module: extractFirstJSONObject
window.extractFirstJSONObject = function extractFirstJSONObject(str) {
  const firstOpen = str.indexOf('{');
  const lastClose = str.lastIndexOf('}');
  
  if (firstOpen !== -1 && lastClose > firstOpen) {
    return str.substring(firstOpen, lastClose + 1);
  }
  return str;
}
