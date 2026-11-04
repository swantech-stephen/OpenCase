// Function Module: sanitizePromptText
window.sanitizePromptText = function sanitizePromptText(text) {
  if (!text) return "";
  return text
    .replace(/[\x00-\x1F\x7F-\x9F]/g, " ") 
    .replace(/\\/g, "/")                   
    .replace(/"/g, "'")                   
    .replace(/\s+/g, " ")                  
    .trim()
    .substring(0, 1500);                   
}
