// Function Module: generateCountsDraft
window.generateCountsDraft = async function generateCountsDraft() {
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";
  const notes = {
    title: document.getElementById("new-count-title")?.value.trim() || "",
    description: document.getElementById("new-count-description")?.value.trim() || ""
  };

  logAI("Drafting Counts", `Drafting counts for ${isDefense ? "Defense" : "Plaintiff"}...`);

  const exhibitSummaries = (CaseDocs.exhibits(caseData) || []).map(e => ({
    id: e.id,
    file: e.sourceFile,
    description: e.userDescription || e.description || "No description"
  }));

  const jurisdiction = Jurisdictions.forCase(caseData);

  const payloadContext = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    courtInfo: caseData.caseInfo || {},
    userNotes: notes.title || notes.description ? notes : undefined,
    currentCounts: countsForAi(),
    timeline: caseData.timeline || [],
    exhibits: exhibitSummaries
  };

  const systemInstruction = `
You are an expert ${jurisdiction.adjective} legal assistant drafting the counts (causes of action) of a court filing.
Role Context: ${isDefense ? "DEFENDANT (the counts are the claims in the Plaintiff's Complaint; also draft the Defendant's answer to each count)" : "PLAINTIFF (drafting the counts of the Complaint)"}.

Instructions:
- Return the full list of counts in order: refine the currentCounts and add any further counts the userNotes, timeline and exhibits support.
- Give each count a short title, such as "Breach of Contract".
- Write each description as clear, professional allegations, one allegation per line.
- Cite exhibits as #[Exhibit 1] where they support an allegation.
- Reference relevant ${jurisdiction.adjective} statutes (${jurisdiction.statutePrefix}) where appropriate, and only where you are certain of the citation.
${isDefense ? "- Write each answer as the Defendant's admission, denial or defense to that count, based only on the facts given." : ""}
`;

  const countProperties = {
    title: { type: "string", description: "Short name of the count, e.g. Breach of Contract." },
    description: { type: "string", description: "The allegations of the count, one per line." }
  };
  if (isDefense) countProperties.answer = { type: "string", description: "The Defendant's answer or defense to this count." };

  const schema = {
    type: "json_schema",
    json_schema: {
      name: "generate_counts",
      strict: true,
      schema: {
        type: "object",
        properties: {
          counts: {
            type: "array",
            items: {
              type: "object",
              properties: countProperties,
              required: Object.keys(countProperties),
              additionalProperties: false
            }
          }
        },
        required: ["counts"],
        additionalProperties: false
      }
    }
  };

  try {
    const result = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: JSON.stringify(payloadContext, null, 2) }
      ],
      temperature: 0.1,
      response_format: schema
    }, "Drafting Counts");

    if (result && Array.isArray(result.counts) && result.counts.length > 0) {
      // Drafts land on the same-numbered count, so ids and answers already entered are kept
      result.counts.forEach((drafted, idx) => {
        const title = String(drafted.title ?? "").trim();
        const description = String(drafted.description ?? "").trim();
        if (!title && !description) return;
        const draftedAnswer = isDefense ? String(drafted.answer ?? "").trim() : "";
        const existing = caseData.counts[idx];
        if (existing) {
          existing.title = title;
          existing.description = description;
          if (draftedAnswer && !existing.answer.trim()) existing.answer = draftedAnswer;
        } else {
          caseData.counts.push({ id: newCountId(), title, description, answer: draftedAnswer, servedBy: PartySide.PLAINTIFF });
        }
      });
      editingState = null;
      refreshCounts();
      logAI("Success", "Counts drafted and updated!");
    }
  } catch (err) {
    logAI("Count Generation Error", err.message);
    notify("Couldn't draft the counts: " + err.message, "error");
  }
}
