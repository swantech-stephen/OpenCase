// Function Module: parseModelJSON
// The JSON in an AI reply, read and repaired by ModelJSON (model-json.js): thinking, prose and code fences
// around it, trailing commas, line breaks inside strings, curly quotes, comments, and a reply cut off mid-list.
window.parseModelJSON = function parseModelJSON(fullContent) {
  return ModelJSON.parse(fullContent);
};
