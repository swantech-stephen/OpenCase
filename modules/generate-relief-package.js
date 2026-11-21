// Function Module: generateReliefPackage
window.generateReliefPackage = async function generateReliefPackage() {
  const currentRelief = document.getElementById("edit-relief-val")?.value || (Array.isArray(caseData.relief) ? caseData.relief.join("\n") : caseData.relief || "");
  const isDefense = (caseData.partyRole || "").toUpperCase() === "DEFENDANT";

  logAI("Generating Prayer for Relief", `Refining remedies for ${isDefense ? 'Defense' : 'Plaintiff'}...`);

  const jurisdiction = Jurisdictions.forCase(caseData);
  const pleadCite = (key, lead = "") => (Jurisdictions.pleadingCite(jurisdiction, key) ? `${lead} ${Jurisdictions.pleadingCite(jurisdiction, key)}` : "");

  const payloadContext = {
    partyRole: caseData.partyRole || "PLAINTIFF",
    courtInfo: caseData.caseInfo || {},
    counts: countsForAi(),
    userDraft: currentRelief,
  };

  const systemInstruction = `
You are an expert ${jurisdiction.adjective} legal assistant drafting a formal Prayer for Relief / Demand for Remedies.
Role Context: ${isDefense ? `DEFENDANT (Seeking dismissal with prejudice, judgment, costs${pleadCite("lawsuitFees", " under")}, and counterclaim damages)` : `PLAINTIFF (Seeking compensatory damages, punitive damages${pleadCite("punitiveDamages")}, pre/post-judgment interest, and litigation expenses${pleadCite("litigationExpenses")})`}.

Instructions:
- Take the user's notes/draft and convert them into an itemized, formal legal Prayer for Relief.
- Format each remedy cleanly as a distinct itemized string.
`;

  const schema = {
    type: "json_schema",
    json_schema: {
      name: "generate_relief_list",
      strict: true,
      schema: {
        type: "object",
        properties: {
          reliefList: {
            type: "array",
            items: { type: "string" },
            description: "An array of formal, itemized remedies requested."
          }
        },
        required: ["reliefList"]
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
    }, "Generating Prayer for Relief");

    if (result && Array.isArray(result.reliefList)) {
      caseData.relief = result.reliefList;
       
      renderRelief();
      logAI("Success", "Prayer for Relief generated and updated!");
    }
  } catch (err) {
    logAI("Relief Generation Error", err.message);
    notify("Couldn't draft the relief: " + err.message, "error");
  }
}
