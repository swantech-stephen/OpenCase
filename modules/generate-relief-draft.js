// Function Module: generateReliefDraft
window.generateReliefDraft = async function generateReliefDraft() {
  const container = document.getElementById("relief-draft-container");
  const draftTextEl = document.getElementById("relief-draft-text");

  container.style.display = "block";
  draftTextEl.innerText = "⏳ Drafting Prayer for Relief based on case details...";

  const lightCaseData = {
    ...caseData,
    exhibits: (CaseDocs.exhibits(caseData) || []).map(e => ({ id: e.id, description: e.description, relevance: e.relevance }))
  };

  const prompt = `
You are a legal drafting assistant for a Court filing.
Based on the case details below, draft a formal "Prayer for Relief" stating specifically what remedies, monetary damages, or actions the plaintiff is seeking from the court.

CASE DATA:
${JSON.stringify(lightCaseData, null, 2)}
  `.trim();

  try {
    const response = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1
    }, "Drafting Prayer for Relief");

    const draftContent = typeof response === "string" ? response : (response.content || response.text || JSON.stringify(response));

    currentDrafts.relief = draftContent;
    draftTextEl.innerText = draftContent;
  } catch (err) {
    draftTextEl.innerText = "❌ Failed to generate draft: " + err.message;
  }
}
