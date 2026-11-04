// Function Module: countHeading
window.countHeading = function countHeading(count, index) {
  return `COUNT ${getRoman(index + 1)}${count.title ? ` – ${count.title.toUpperCase()}` : ""}`;
}
