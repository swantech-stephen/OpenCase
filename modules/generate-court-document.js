// Function Module: generateCourtDocument
/**
 * Creates a draft from a registered document template (see doc-templates.js). Templates that already have their own
 * generator (the complaint, the answer, the discovery sets) hand over to it. Everything else goes through the same
 * path: check the case has what the template needs, ask for the extra details, optionally draft the analysis with AI,
 * render, and open it in the existing editor with createDraft().
 */
window.generateCourtDocument = async function generateCourtDocument(templateId) {
  const template = DocTemplates.get(templateId);
  if (!template) return notify("That document template was not found.", "error");

  if (template.format === "existing") {
    const handler = window[template.handler];
    if (typeof handler === "function") return handler();
    return notify("That document can't be created right now.", "error");
  }

  const ctx = getDocumentContext();
  const needs = template.needs || [];
  const proceed = await preflightDocument(ctx, template.title.toLowerCase(), {
    needsCaseNumber: needs.includes("caseNumber"),
    needsClaim: needs.includes("counts"),
    needsRelief: needs.includes("relief"),
    extra: DocTemplates.missingFields(template, ctx, caseData, { extrasOnly: true })
  });
  if (!proceed) return;

  const answers = await collectTemplateInputs(template, { offerAi: Boolean(template.ai) && aiAvailable });
  if (!answers) return;

  // The claims a motion to dismiss attacks are the other side's; our own counts feed our own documents
  const counts = template.id === "motion-to-dismiss"
    ? PartySide.filterBySide(caseData.counts, "theirs", caseData.partyRole)
    : PartySide.filterBySide(caseData.counts, "ours", caseData.partyRole);
  const facts = PartySide.filterBySide(caseData.timeline, "ours", caseData.partyRole).filter(t => !FactKind.isTestimony(t))
    .map(t => `${t.date ? `On or about ${t.date}, ` : ""}${t.event || t.description || ""}`.trim())
    .filter(Boolean);

  const data = {
    inputs: answers.values,
    counts,
    facts,
    today: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
    pleadingPaper: PleadingPaperLayout.requiredBy(ctx),
    ai: {}
  };
  if (template.id === "request-for-entry-of-default" || template.id === "motion-for-default-judgment") {
    data.defaultJudgment = DefaultJudgment.draftData(caseData, { labelOf: typeof journalExhibitLabel === "function" ? journalExhibitLabel : () => "" });
  }
  if (template.id === "initial-disclosures") {
    const st = InitialDisclosures.state(caseData);
    if (String(answers.values.insurance || "").trim()) st.insurance = String(answers.values.insurance).trim();
    data.disclosures = InitialDisclosures.build(caseData);
  }

  if (answers.useAi) {
    try {
      const request = DocTemplates.aiRequest(template, ctx, data);
      logAI("Drafting Document", `Drafting the analysis for ${template.title}...`);
      const result = await streamFetchJSON({
        model: MODEL_NAME,
        messages: request.messages,
        temperature: 0.2,
        response_format: request.response_format
      }, `Drafting ${template.title}`);
      data.ai = DocTemplates.parseAiResult(template, result);
    } catch (err) {
      logAI("Drafting Document", `Couldn't draft with AI: ${err.message}`);
      notify(`Couldn't draft with AI (${err.message}). The document was created with placeholders instead.`, "info");
    }
  }

  const html = DocTemplates.render(template, ctx, data, courtDocumentChrome());
  createDraft(template.id, template.title, html);
  if (template.id === "certificate-of-service") await recordServiceDate(answers.values);
  if (template.id === "initial-disclosures") { InitialDisclosures.record(caseData); saveCaseState(); }
}
