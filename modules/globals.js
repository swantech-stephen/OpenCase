// Global State & Helper Declarations

window.createEmptyCase = function createEmptyCase() {
  return {
    stage: "INTAKE",
    partyRole: "PLAINTIFF",
    exhibits: [],
    timeline: [],
    // Counts: each item is { id, title, description, answer }
    counts: [],
    relief: "",
    arguments: [],
    caseInfo: {
      plaintiff: "",
      defendant: "",
      county: "",
      caseNumber: "",
      judge: "",
      courtType: "Superior Court",
      filingParty: FILING_PARTY.REPRESENTED,
      counselName: "",
      counselBarNumber: "",
      counselFirm: "",
      filerAddress: "",
      filerPhone: "",
      filerEmail: "",
      serveOnName: "",
      serveOnAddress: ""
    },
    // Discovery sets: each item is { id, text, response }
    interrogatories: [],
    documentRequests: [],
    drafts: []
  };
}

window.defaultInterrogatories = function defaultInterrogatories(ctx) {
  const { isDefense } = ctx;
  const interrogatories = [
    `Identify each person who assisted in answering these interrogatories, including their full name, address, telephone number, and relationship to ${ctx.opposingRole}.`,
    `Identify all persons known to ${ctx.opposingRole} who have personal knowledge of any facts, circumstances, or events alleged in the pleadings, specifying the substance of their knowledge.`,
    `Set forth in detail ${isDefense ? "Plaintiff's factual and legal basis for each cause of action or claim for damages asserted in the Complaint" : "Defendant's factual and legal basis for each defense or affirmative defense raised in Defendant's Answer"}.`,
    `Identify all written communications, electronic records, text messages, emails, or notes between Plaintiff and Defendant regarding the subject matter of this action.`
  ];

  // Claim-specific interrogatories
  const claimTitles = (caseData.counts || []).map(count => count.title).filter(Boolean);

  if (claimTitles.length > 0) {
    claimTitles.forEach(claimTitle => {
      interrogatories.push(isDefense
        ? `State all facts, evidence, calculations, and witness testimony upon which Plaintiff relies to support the claim for: ${claimTitle}.`
        : `State all facts, evidence, and witness testimony upon which Defendant relies to refute or contest Plaintiff's claim for: ${claimTitle}.`);
    });
  } else {
    interrogatories.push(isDefense
      ? `State all facts, itemizations, calculations, and witness testimony upon which Plaintiff relies to calculate all alleged monetary damages.`
      : `State all facts, evidence, and witness testimony upon which Defendant relies to contest or deny liability for the damages Plaintiff claims in this action.`);
  }

  interrogatories.push(isDefense
    ? `Identify every document, receipt, estimate, or financial record that Plaintiff intends to introduce to substantiate the alleged monetary loss.`
    : `Itemize and detail all damages, offsets, or calculations Defendant contends should apply to reduce or bar Plaintiff's recovery in this matter.`);

  return interrogatories;
}

window.defaultDocumentRequests = function defaultDocumentRequests(ctx) {
  const { isDefense } = ctx;
  const documentRequests = [
    `All documents, correspondence, text messages, emails, or written notes between Plaintiff and Defendant relating to the allegations in the Complaint or Answer.`,
    `All photographs, video recordings, audio recordings, or visual media in ${ctx.opposingRole}'s possession depicting or capturing the property, scene, or events in dispute.`
  ];

  if (caseData.exhibits && caseData.exhibits.length > 0) {
    documentRequests.push(`All underlying contracts, receipts, records, or original files corresponding to the Exhibits tagged or identified in the case file.`);
  }

  documentRequests.push(`All written statements, affidavits, or recorded reports from any witness or third party concerning the incidents giving rise to this lawsuit.`);

  if (isDefense) {
    documentRequests.push(`All invoices, repair estimates, purchase receipts, or valuation documents supporting Plaintiff's calculated claim for damages.`);
    documentRequests.push(`All records showing Plaintiff's ownership of, or other interest in, any property at issue in this action.`);
  } else {
    documentRequests.push(`All insurance policies, liability agreements, or indemnification contracts that may satisfy or cover all or part of any judgment entered in this action.`);
    documentRequests.push(`All internal logs, work orders, notices, or records Defendant maintained regarding the subject matter of this action.`);
  }

  return documentRequests;
}

window.generateInterrogatories = async function generateInterrogatories() {
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, "interrogatories", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST SET OF INTERROGATORIES TO ${ctx.opposingRole.toUpperCase()}`;
  const interrogatories = discoveryItemsForDocument("interrogatories", ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "INTERROGATORIES")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to O.C.G.A. § 9-11-33, and propounds the following First Set of Interrogatories to ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong>, to be answered separately, fully, and under oath within thirty (30) days of service hereof.
      </p>

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        INTERROGATORIES
      </div>
  `;

  interrogatories.forEach((item, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>INTERROGATORY NO. ${idx + 1}:</strong> ${esc(item.text)}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        ${docDiscoveryResponse(item.response)}
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("interrogatories", docDisplayTitle(docTitle), html);
}

window.generateRequestForDocuments = async function generateRequestForDocuments() {
  const ctx = getDocumentContext();
  if (!(await preflightDocument(ctx, "requests for production", { needsCaseNumber: true }))) return;

  const docTitle = `${ctx.activeRole.toUpperCase()}'S FIRST REQUEST FOR PRODUCTION OF DOCUMENTS TO ${ctx.opposingRole.toUpperCase()}`;
  const documentRequests = discoveryItemsForDocument("documentRequests", ctx);

  let html = `
    <div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2.0; color: #000; padding: 20px;">
      ${docCourtHeader(ctx)}
      ${docCaption(ctx, "REQUEST FOR PRODUCTION OF DOCUMENTS")}
      ${docTitleBlock(docTitle)}

      <!-- Statutory Preamble -->
      <p style="text-indent: 36pt; margin-bottom: 12pt;">
        COMES NOW ${docAppearance(ctx)} pursuant to O.C.G.A. § 9-11-34, and requests that ${ctx.opposingRole} <strong>${esc(ctx.opposingParty.toUpperCase())}</strong> produce and permit inspection and copying of the documents and items set forth below within thirty (30) days of service hereof.
      </p>

      <div style="font-weight: bold; text-align: center; margin-top: 18pt; margin-bottom: 12pt; text-transform: uppercase;">
        REQUESTS FOR PRODUCTION
      </div>
  `;

  documentRequests.forEach((item, idx) => {
    html += `
      <p style="text-indent: 36pt; margin: 12pt 0 4pt 0;">
        <strong>REQUEST NO. ${idx + 1}:</strong> ${esc(item.text)}
      </p>
      <div style="margin-left: 36pt; margin-bottom: 18pt; color: #555; line-height: 1.5;">
        ${docDiscoveryResponse(item.response)}
      </div>
    `;
  });

  html += `
      ${docSignatureBlock(ctx)}
      ${docCertificateOfService(ctx, docTitle)}
    </div>
  `;

  createDraft("rfp", docDisplayTitle(docTitle), html);
}

var LM_STUDIO_URL = "http://localhost:1234/v1/chat/completions";

var MODEL_NAME = "google/gemma-4-e4b";

var COURT_TYPES = ["Magistrate Court", "State Court", "Superior Court"];

var FILING_PARTY = { REPRESENTED: "REPRESENTED", SELF: "SELF" };

var caseData = createEmptyCase();

var editingState = null;

var dropZone = document.getElementById("dropZone");

var fileInput = document.getElementById("fileInput");

var answerDropZone = document.getElementById("answerDropZone");

var answerFileInput = document.getElementById("answerInput");

var ORIGINALS_URL = "/api/originals";

var originalRefs = new WeakMap();

var metadataRefs = new WeakMap();

var openMetadataPanels = new Set();

var targetAppendExhibitIndex = null;

var currentDrafts = {
  relief: ""
};

var currentInputTarget = null;

var hashtagStartIndex = -1;

var LEGACY_CASE_STORAGE_KEY = "magistrateCaseData";

var caseStorageKey = null;

var caseStateLoaded = false;

var saveCaseTimer = null;

var cloudSyncHash = null;

var cloudSyncedAt = null;

var saveStatusTimer = null;

var aiAvailable = false;

var TIMELINE_STATUS_LABELS = { Pending: "Not yet answered", Admitted: "Admitted", Denied: "Denied", Objection: "Objected" };

var TIMELINE_STATUS_BADGES = { Admitted: "badge-success", Denied: "badge-danger", Objection: "badge-warning" };

var activeDraftId = null;

var DISCOVERY_SETS = {
  interrogatories: {
    containerId: "interrogatoriesList",
    noun: "interrogatory",
    plural: "interrogatories",
    itemLabel: "Interrogatory",
    textLabel: "Question",
    textPlaceholder: "e.g. Identify every person who inspected the property…",
    documentLabel: "interrogatories",
    defaults: () => defaultInterrogatories(),
    generate: () => generateInterrogatories()
  },
  documentRequests: {
    containerId: "documentRequestsList",
    noun: "request",
    plural: "requests for production",
    itemLabel: "Request",
    textLabel: "Documents requested",
    textPlaceholder: "e.g. All invoices issued for the Crestview Commons property…",
    documentLabel: "requests for production",
    defaults: () => defaultDocumentRequests(),
    generate: () => generateRequestForDocuments()
  }
};

// Bind state variables to window context
if (typeof LM_STUDIO_URL !== 'undefined') window.LM_STUDIO_URL = LM_STUDIO_URL;
if (typeof MODEL_NAME !== 'undefined') window.MODEL_NAME = MODEL_NAME;
if (typeof COURT_TYPES !== 'undefined') window.COURT_TYPES = COURT_TYPES;
if (typeof FILING_PARTY !== 'undefined') window.FILING_PARTY = FILING_PARTY;
if (typeof caseData !== 'undefined') window.caseData = caseData;
if (typeof editingState !== 'undefined') window.editingState = editingState;
if (typeof dropZone !== 'undefined') window.dropZone = dropZone;
if (typeof fileInput !== 'undefined') window.fileInput = fileInput;
if (typeof answerDropZone !== 'undefined') window.answerDropZone = answerDropZone;
if (typeof answerFileInput !== 'undefined') window.answerFileInput = answerFileInput;
if (typeof ORIGINALS_URL !== 'undefined') window.ORIGINALS_URL = ORIGINALS_URL;
if (typeof originalRefs !== 'undefined') window.originalRefs = originalRefs;
if (typeof metadataRefs !== 'undefined') window.metadataRefs = metadataRefs;
if (typeof openMetadataPanels !== 'undefined') window.openMetadataPanels = openMetadataPanels;
if (typeof targetAppendExhibitIndex !== 'undefined') window.targetAppendExhibitIndex = targetAppendExhibitIndex;
if (typeof currentDrafts !== 'undefined') window.currentDrafts = currentDrafts;
if (typeof currentInputTarget !== 'undefined') window.currentInputTarget = currentInputTarget;
if (typeof hashtagStartIndex !== 'undefined') window.hashtagStartIndex = hashtagStartIndex;
if (typeof LEGACY_CASE_STORAGE_KEY !== 'undefined') window.LEGACY_CASE_STORAGE_KEY = LEGACY_CASE_STORAGE_KEY;
if (typeof caseStorageKey !== 'undefined') window.caseStorageKey = caseStorageKey;
if (typeof caseStateLoaded !== 'undefined') window.caseStateLoaded = caseStateLoaded;
if (typeof saveCaseTimer !== 'undefined') window.saveCaseTimer = saveCaseTimer;
if (typeof cloudSyncHash !== 'undefined') window.cloudSyncHash = cloudSyncHash;
if (typeof cloudSyncedAt !== 'undefined') window.cloudSyncedAt = cloudSyncedAt;
if (typeof saveStatusTimer !== 'undefined') window.saveStatusTimer = saveStatusTimer;
if (typeof aiAvailable !== 'undefined') window.aiAvailable = aiAvailable;
if (typeof TIMELINE_STATUS_LABELS !== 'undefined') window.TIMELINE_STATUS_LABELS = TIMELINE_STATUS_LABELS;
if (typeof TIMELINE_STATUS_BADGES !== 'undefined') window.TIMELINE_STATUS_BADGES = TIMELINE_STATUS_BADGES;
if (typeof activeDraftId !== 'undefined') window.activeDraftId = activeDraftId;
if (typeof DISCOVERY_SETS !== 'undefined') window.DISCOVERY_SETS = DISCOVERY_SETS;


// --- State moved from the former top-level scripts (ui.js, ai-settings.js, answer-reader.js, discovery-review.js) ---

// Inline SVG paths used by icon()
window.ICON_PATHS = {
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  move: '<path d="m5 9-3 3 3 3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
  upload: '<path d="M12 16V4"/><path d="m6 10 6-6 6 6"/><path d="M4 20h16"/>',
  download: '<path d="M12 4v12"/><path d="m6 10 6 6 6-6"/><path d="M4 20h16"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><path d="M7.5 7.5h.01"/>'
};

// Theme: System / Light / Dark (see apply-theme.js and cycle-theme.js)
window.THEME_KEY = "opencase-theme";
window.THEME_ORDER = ["system", "light", "dark"];
window.THEME_LABELS = { system: "System", light: "Light", dark: "Dark" };

// AI provider settings. API keys live on the server; the browser only learns whether one is saved.
window.AI_PROVIDER_HINTS = {
  lmstudio: "Runs on this computer. Start the local server in LM Studio and load a model. Nothing leaves this computer.",
  openai: "Get a key from platform.openai.com. Your case text and exhibit images are sent to OpenAI.",
  anthropic: "Get a key from console.anthropic.com. Your case text and exhibit images are sent to Anthropic.",
  gemini: "Get a key from aistudio.google.com. Your case text and exhibit images are sent to Google.",
  custom: "Any server that supports the OpenAI chat completions API, such as Ollama, vLLM or OpenRouter. Include the /v1 part of the address."
};

window.aiSettings = { provider: "lmstudio", config: {}, hasKey: {}, keysUnreadable: false };

// True while "Read the answer" is running, so it can't start twice
window.answerReadRunning = false;

// Per discovery kind: true while an AI draft for that list is running
window.discoveryDraftRunning = {};

// Which side each list shows: "all", "ours" or "theirs" (see party-side.js)
window.sideFilters = { timeline: "all", counts: "all", interrogatories: "all", documentRequests: "all" };
