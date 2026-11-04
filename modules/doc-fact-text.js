// Function Module: docFactText
window.docFactText = function docFactText(text) {
  return esc(text).split("#[").join("(").split("]").join(")");
}
