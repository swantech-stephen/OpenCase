// Function Module: suggestPrecedentSearches
/** Asks the connected AI for search phrases only (never citations). Resolves with an array of strings. */
window.suggestPrecedentSearches = async function suggestPrecedentSearches() {
  const counts = countsForAi().map(c => `${c.number}. ${c.title}: ${c.description || ""}`).join("\n");
  const facts = (caseData.timeline || []).slice(0, 12).map(t => `${t.date || ""} ${t.event || t.text || ""}`.trim()).join("\n");
  const messages = [
    { role: "system", content: "You help a Georgia litigant look for case law. Reply with JSON only: {\"queries\": [\"...\"]}. Give 3 to 5 short search phrases for a case-law database (legal issue, cause of action, key terms). Do not name or cite any case." },
    { role: "user", content: `Counts:\n${counts || "(none)"}\n\nFacts:\n${facts || "(none)"}\n\nRelief: ${typeof caseData.relief === "string" ? caseData.relief : ""}` }
  ];
  const parsed = parseModelJSON(await cloudChat({ messages, temperature: 0.3 }, { title: "Suggest case-law searches" }));
  return (Array.isArray(parsed && parsed.queries) ? parsed.queries : [])
    .map(q => String(q).trim()).filter(Boolean).slice(0, 5);
};
