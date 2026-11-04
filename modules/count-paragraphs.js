// Function Module: countParagraphs
window.countParagraphs = function countParagraphs(text) {
  return String(text || "").split("\n").map(line => line.trim()).filter(Boolean);
}
