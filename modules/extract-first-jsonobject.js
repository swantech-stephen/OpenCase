// Function Module: extractFirstJSONObject
// The first {…} or […] in the text (repaired by ModelJSON), or the text itself when there is none
window.extractFirstJSONObject = function extractFirstJSONObject(str) {
  return ModelJSON.firstJSON(str);
};
