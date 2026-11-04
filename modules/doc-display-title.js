// Function Module: docDisplayTitle
window.docDisplayTitle = function docDisplayTitle(upperTitle) {
  const small = new Set(["and", "for", "of", "to", "the", "a", "an"]);
  return upperTitle.toLowerCase().split(" ").map((word, i) =>
    i > 0 && small.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)
  ).join(" ");
}
