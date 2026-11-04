// Function Module: parseModelJSON
window.parseModelJSON = function parseModelJSON(fullContent) {
  let cleanContent = fullContent.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "").trim();
  cleanContent = extractFirstJSONObject(cleanContent);

  try {
    return JSON.parse(cleanContent);
  } catch (err) {
    const fallbackClean = cleanContent.replace(/[\r\n]+/g, " ");
    return JSON.parse(fallbackClean);
  }
}
