// Function Module: runOrchestrator
window.runOrchestrator = async function runOrchestrator(notification = null) {
  const exhibitSummaries = CaseDocs.exhibits(caseData).map(e => ({
    id: e.id,
    source: e.sourceFile,
    tags: CaseDocs.customTags(e),
    userDescription: e.userDescription || "None provided",
    description: e.description,
    relevance: e.relevance
  }));

  const payloadContext = {
    stage: caseData.stage,
    timeline: caseData.timeline,
    counts: countsForAi(),
    arguments: caseData.arguments,
    available_exhibits: exhibitSummaries
  };

  const isDefense = caseData.partyRole === "DEFENDANT";
  let systemInstruction = isDefense ? `
  You are an autonomous legal orchestrator Defending a Court case step-by-step.
  ` : `
  You are an autonomous legal orchestrator Prosecuting a Court case step-by-step.
  `;
  systemInstruction += `
  Review the current case JSON state. Select EXACTLY ONE micro-action.

  Micro-Actions:
  1. "REIMPORT_EXHIBIT": Re-evaluate evidence with current context. In the payload, set "targets" as an array of 1 or 2 items. You can choose:
   - Option A (Cross-Exhibit Comparison): Two different 1-page exhibits (e.g. [{"exhibit": "1", "pages": [1]}, {"exhibit": "2", "pages": [1]}]).
   - Option B (Single Exhibit Multi-Page): Up to two pages from the same exhibit (e.g. [{"exhibit": "1", "pages": [1, 2]}]).
   Include a targeted "question" to guide the visual focus.
  2. "COMPLETE": Select when facts, statutory exemptions, and defense pleadings are fully structured. Set payload to empty string.
`;
  if (notification !=null){
    notification = `WARNING: `+ notification + `\nDO NOT ATTEMPT THAT AGAIN.\n `;
    systemInstruction =  notification + systemInstruction;
  }
  
  const orchestratorSchema = {
    type: "json_schema",
    json_schema: {
      name: "case_orchestrator_decision",
      strict: true,
      schema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["REIMPORT_EXHIBIT", "COMPLETE"],
            description: notification,
          },
          reasoning: { type: "string", description: "Why this action was chosen." },
          payload: {
          type: "object",
          description: "Payload for REIMPORT_EXHIBIT action",
          properties: {
            targets: {
              type: "array",
              description: "List of 1 to 2 exhibit targets to re-evaluate concurrently (e.g. two 1-page exhibits, or two pages of one exhibit). Max 2 pages total.",
              items: {
                type: "object",
                properties: {
                  exhibit: { type: "string", description: "Exhibit ID or number e.g. '1', 'Exhibit 1', or 'Exhibit A'" },
                  pages: { 
                    type: "array", 
                    items: { type: "integer" },
                    description: "1-based page numbers to analyze e.g. [1] or [1, 2]" 
                  }
                },
                required: ["exhibit", "pages"]
              }
            },
            question: { 
              type: "string", 
              description: "Targeted focus question for the exhibit analysis, or empty string if none" 
            }
          },
          required: ["targets", "question"]
        }
        },
        required: ["action", "reasoning", "payload"]
      }
    }
  };

  try {
    const decision = await streamFetchJSON({
      model: MODEL_NAME,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: JSON.stringify(payloadContext, null, 2) }
      ],
      temperature: 0.9, // higher temperature for more orchestrational randomness
      response_format: orchestratorSchema
    }, "Orchestration Reasoning");

    logAI(`Executing Action: ${decision.action}`, decision.reasoning || "Running micro-step");
    await executeMicroAction(decision);

  } catch (err) {
    logAI("Error", `Orchestrator fault: ${err.message}`);
  }
}
