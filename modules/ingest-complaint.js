// Function Module: ingestComplaint
/**
 * Builds the case from the complaint: its numbered factual allegations become chronology facts (each marked with
 * its paragraph, so the answer's "Defendant denies Paragraph 54" lands on the right one), its counts become counts,
 * and the caption fills the case details. Numbered paragraphs are read by rules; a complaint without numbers is
 * split by the AI model, keeping only text really in the complaint. Nothing changes until the user applies.
 */
window.ingestComplaint = async function ingestComplaint() {
  const doc = CaseDocs.complaint(caseData);
  if (!doc?.pages?.length) {
    notify("Upload the complaint first: add it as evidence, then change its category to Complaint.", "info");
    return;
  }
  if (window.complaintIngestRunning) {
    notify("Already reading the complaint.", "info");
    return;
  }
  window.complaintIngestRunning = true;
  try {
    logAI("Complaint", "Reading the complaint…");
    const warnings = [];
    const unreadable = await fillMissingDocText(doc, "Complaint");
    if (unreadable.pages.length) warnings.push(`Page${unreadable.pages.length === 1 ? "" : "s"} ${unreadable.pages.join(", ")} had no readable text and ${unreadable.pages.length === 1 ? "was" : "were"} skipped.`);
    const pages = ComplaintIngest.docPages(doc);
    if (!pages.some(p => p.text)) {
      notify(`The complaint has no readable text. ${unreadable.reason || "Use Read scanned pages first."}`, "error");
      return;
    }

    const ask = aiAvailable ? (messages, response_format, title) => streamFetchJSON({
      model: MODEL_NAME, messages, temperature: 0.1, response_format
    }, title) : null;

    let paras = ComplaintIngest.paragraphs(pages);
    if (paras.length < ComplaintIngest.MIN_PARAGRAPHS) {
      if (ask) {
        logAI("Complaint", "No numbered paragraphs found; asking the AI model to split it.");
        const raw = await ask(ComplaintIngest.splitMessages(pages.map(p => p.text).join("\n\n")),
          { type: "json_schema", json_schema: { name: "complaint_paragraphs", strict: true, schema: ComplaintIngest.splitSchema() } },
          "Splitting the complaint into allegations");
        paras = ComplaintIngest.normalizeSplit(raw, pages);
      } else {
        warnings.push("The complaint's paragraphs aren't numbered, and no AI model is connected to split it.");
      }
    }
    const result = ComplaintIngest.read(paras);
    const proposals = ComplaintIngest.proposals(caseData, result, { docLabel: "Complaint" });

    // Caption details (court, case number, parties, counsel), the same reader the clerk documents use
    let details = [];
    try {
      const read = await ClerkCaseDetails.readDocument({
        pages, docName: "Complaint", partyRole: caseData.partyRole,
        ask: ask ? (messages, format) => ask(messages, format, "Reading case details in the complaint") : null
      });
      details = ClerkCaseDetails.diff(caseData.caseInfo, [{ docUid: doc.uid, docName: "Complaint", candidates: read.candidates }]);
    } catch (err) {
      warnings.push(`Couldn't read the case details: ${err.message}`);
    }

    if (!proposals.length && !details.length) {
      doc.ingestedAt = new Date().toISOString();
      saveCaseState();
      notify(paras.length ? "The case already has everything in the complaint." : "No numbered paragraphs were found in the complaint.", "info");
      logAI("Complaint", `Found ${paras.length} paragraphs; nothing new.`);
      return;
    }

    const chosen = await reviewComplaint({ proposals, details, warnings, paragraphCount: paras.length });
    if (!chosen) {
      logAI("Complaint", "Review closed. Nothing was changed.");
      return;
    }
    checkpointCase("ingesting the complaint");
    const detailCount = chosen.details.length ? ClerkCaseDetails.applyChanges(caseData, details, chosen.details) : 0;
    const out = ComplaintIngest.applyProposals(caseData, proposals, chosen.proposals, { newCountId, plaintiffSide: PartySide.PLAINTIFF });
    doc.ingestedAt = new Date().toISOString();
    saveCaseState();
    renderAll();
    const parts = [];
    if (out.added) parts.push(`added ${out.added} fact${out.added === 1 ? "" : "s"}`);
    if (out.linked) parts.push(`linked ${out.linked} existing fact${out.linked === 1 ? "" : "s"} to their paragraphs`);
    if (out.counts) parts.push(`added ${out.counts} count${out.counts === 1 ? "" : "s"}`);
    if (detailCount) parts.push(`updated ${detailCount} case detail${detailCount === 1 ? "" : "s"}`);
    const msg = parts.length ? `From the complaint: ${parts.join(", ")}.` : "Nothing was changed.";
    logAI("Complaint", msg);
    notify(msg, parts.length ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't ingest the complaint: ${err.message}`);
    notify(`Couldn't ingest the complaint: ${err.message}`, "error");
  } finally {
    window.complaintIngestRunning = false;
  }
};
