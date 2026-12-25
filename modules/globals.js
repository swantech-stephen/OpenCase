// Global State & Helper Declarations
// createEmptyCase() runs while this file loads (see caseData below), so it is imported here to be defined first.
// The other discovery functions live in their own modules; they are only called later, through lazy references.
import './jurisdictions.js';   // createEmptyCase() reads the default jurisdiction from it
import './create-empty-case.js';

var LM_STUDIO_URL = "http://localhost:1234/v1/chat/completions";

var MODEL_NAME = "google/gemma-4-e4b";

var COURT_TYPES = ["Magistrate Court", "State Court", "Superior Court"];

var FILING_PARTY = { REPRESENTED: "REPRESENTED", SELF: "SELF" };

// createEmptyCase() reads FILING_PARTY from the window, so bind it before caseData is built
window.FILING_PARTY = FILING_PARTY;

var caseData = createEmptyCase();

var editingState = null;

var dropZone = document.getElementById("dropZone");

var fileInput = document.getElementById("fileInput");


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

// The no-account demo at /demo (issue #56): a fictional case, nothing saved or uploaded
// The account whose case is open when it was shared with you (issue #131); null for your own. caseAccess holds
// { ownerId, ownerEmail, role, members } once loaded.
var caseOwnerId = null;
var caseAccess = null;
// The same demo built as static files for GitHub Pages ("dev tools/build-pages.js"): no server at all
var STATIC_DEMO = window.OPENCASE_STATIC_DEMO === true;
var IS_DEMO = STATIC_DEMO || location.pathname.replace(/\/+$/, "") === "/demo";

var caseStateLoaded = false;

var saveCaseTimer = null;

var cloudSyncHash = null;

var cloudSyncedAt = null;

// The cloud copy's version this browser last saved or loaded; a save from elsewhere since then is a conflict (#130)
var cloudVersion = null;

var saveStatusTimer = null;

var aiAvailable = false;

// What the combined document list in the left sidebar shows (issue #82): a category filter and a sort order.
// See document-list.js; kept for this page visit only.
var documentView = { filter: "all", sort: "category", layout: "cards", size: "m", wide: false, open: "" };

// The recorded agent run the demo is playing or has played (demo-agent-run.js): { key, turns, at, fast }, or null.
// While it is set the chat shows without an AI model, and the model's messages come from the recording.
var demoReplay = null;

// The chat message being answered right now (issue #80): { mode, stopped, actions, perExhibit } from
// ChatAgent.createRun, or null. Stop sets stopped; one message runs at a time.
var caseChatRun = null;

// References of the page images this browser holds for the case (see case-browser-storage.js, issue #70)
var storedCaseImageRefs = new Set();
// Earlier versions of the case for Undo and History (case-history.js, issue #94)
var caseHistory = null;
// This browser's room for the case (storage-room.js, #1342): the save that last failed ({ error, at }) or null,
// whether the browser has been asked to keep its storage, and whether the nearly-full warning has been said
var caseSaveProblem = null;
var browserKeepAsked = false;
var browserRoomWarned = false;

var TIMELINE_STATUS_LABELS = { Pending: "Not yet answered", Admitted: "Admitted", Denied: "Denied", Objection: "Objected" };

var TIMELINE_STATUS_BADGES = { Admitted: "badge-success", Denied: "badge-danger", Objection: "badge-warning" };

var activeDraftId = null;

// Presentation mode (issue #220): what's on the audience screen, and the channel to it
var presenterState = { blank: false, split: false, active: 0, tool: "zoom", panes: [null, null] };
var presenterChannel = null;

// Find response (per-request search of the documents): one job per request object, while it runs and until dismissed
var responseFinderJobs = new Map();

// The order each list is shown in (list-order.js), kept in this browser
var LIST_ORDER_KEY = "opencase-list-order";
var listOrders = {};
try { listOrders = JSON.parse(localStorage.getItem(LIST_ORDER_KEY) || "{}") || {}; } catch (e) { listOrders = {}; }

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
if (typeof IS_DEMO !== 'undefined') window.IS_DEMO = IS_DEMO;
if (typeof STATIC_DEMO !== 'undefined') window.STATIC_DEMO = STATIC_DEMO;
if (typeof caseOwnerId !== 'undefined') window.caseOwnerId = caseOwnerId;
if (typeof caseAccess !== 'undefined') window.caseAccess = caseAccess;
if (typeof caseStateLoaded !== 'undefined') window.caseStateLoaded = caseStateLoaded;
if (typeof saveCaseTimer !== 'undefined') window.saveCaseTimer = saveCaseTimer;
if (typeof cloudSyncHash !== 'undefined') window.cloudSyncHash = cloudSyncHash;
if (typeof cloudSyncedAt !== 'undefined') window.cloudSyncedAt = cloudSyncedAt;
if (typeof cloudVersion !== 'undefined') window.cloudVersion = cloudVersion;
if (typeof saveStatusTimer !== 'undefined') window.saveStatusTimer = saveStatusTimer;
window.caseSaveProblem = caseSaveProblem;
window.browserKeepAsked = browserKeepAsked;
window.browserRoomWarned = browserRoomWarned;
if (typeof aiAvailable !== 'undefined') window.aiAvailable = aiAvailable;
if (typeof documentView !== 'undefined') window.documentView = documentView;
if (typeof caseChatRun !== 'undefined') window.caseChatRun = caseChatRun;
if (typeof demoReplay !== 'undefined') window.demoReplay = demoReplay;
if (typeof storedCaseImageRefs !== 'undefined') window.storedCaseImageRefs = storedCaseImageRefs;
if (typeof caseHistory !== 'undefined') window.caseHistory = caseHistory;
if (typeof TIMELINE_STATUS_LABELS !== 'undefined') window.TIMELINE_STATUS_LABELS = TIMELINE_STATUS_LABELS;
if (typeof TIMELINE_STATUS_BADGES !== 'undefined') window.TIMELINE_STATUS_BADGES = TIMELINE_STATUS_BADGES;
if (typeof activeDraftId !== 'undefined') window.activeDraftId = activeDraftId;
if (typeof presenterState !== 'undefined') window.presenterState = presenterState;
if (typeof presenterChannel !== 'undefined') window.presenterChannel = presenterChannel;
if (typeof responseFinderJobs !== 'undefined') window.responseFinderJobs = responseFinderJobs;
if (typeof LIST_ORDER_KEY !== 'undefined') window.LIST_ORDER_KEY = LIST_ORDER_KEY;
if (typeof listOrders !== 'undefined') window.listOrders = listOrders;
if (typeof DISCOVERY_SETS !== 'undefined') window.DISCOVERY_SETS = DISCOVERY_SETS;


// --- State moved from the former top-level scripts (ui.js, ai-settings.js, answer-reader.js, discovery-review.js) ---

// Inline SVG paths used by icon()
window.ICON_PATHS = {
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  comment: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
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
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><path d="M7.5 7.5h.01"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  ingest: '<path d="M12 3v11"/><path d="m7 10 5 5 5-5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'
};

// Theme: System / Light / Dark (see apply-theme.js and cycle-theme.js)
window.THEME_KEY = "opencase-theme";
window.THEME_ORDER = ["system", "light", "dark"];
window.THEME_LABELS = { system: "System", light: "Light", dark: "Dark" };

// AI provider settings. API keys live on the server; the browser only learns whether one is saved.
window.AI_PROVIDER_HINTS = {
  lmstudio: "Runs on this computer, or another one on your network. Start the server in LM Studio and load a model. For another machine, turn on Serve on Local Network and Enable CORS in LM Studio's server settings and enter its address below. Nothing leaves your network.",
  openai: "Get a key from platform.openai.com. Your case text and exhibit images are sent to OpenAI.",
  anthropic: "Get a key from console.anthropic.com. Your case text and exhibit images are sent to Anthropic.",
  gemini: "Get a key from aistudio.google.com. Your case text and exhibit images are sent to Google.",
  custom: "Any server that supports the OpenAI chat completions API, such as Ollama, vLLM or OpenRouter. Include the /v1 part of the address."
};

window.aiSettings = { provider: "lmstudio", config: {}, hasKey: {}, keysUnreadable: false };

// True while "Read the answer" is running, so it can't start twice
window.answerReadRunning = false;

// True while a clerk document is being read for calendar dates, so it can't start twice
window.clerkDatesRunning = false;
// True while the clerk documents are being read for case details, so it can't start twice
window.clerkCaseSyncRunning = false;

// True while a discovery document is being ingested, so it can't start twice
window.discoveryIngestRunning = false;

// Index of the discovery document whose "Page" button was clicked, while its file picker is open
window.targetAppendDiscoveryIndex = null;

// Per discovery kind: true while an AI draft for that list is running
window.discoveryDraftRunning = {};

// Per discovery kind: true while suggested responses for that list are being drafted
window.responseDraftRunning = {};

// Which side each list shows: "all", "ours" or "theirs" (see party-side.js)
window.addMoreOpen = {};         // which add forms have More options open: { timeline: true, … }
window.factKindFilter = "all";   // the chronology's kind filter: all, atomic, testimony or plain
window.sideFilters = { timeline: "all", counts: "all", interrogatories: "all", documentRequests: "all" };

// Ctrl+F case search (see case-search-widget.js): whether the panel is open, what was typed and its results
window.caseSearchState = { open: false, query: "", results: null, rows: [], selected: 0, more: {}, timer: null, returnFocus: null, panel: null };

// Mock trial (issue #247): the open run, which tab shows, and whether AI calls are running
window.mockTrialUI = { tab: "full", trial: null, running: false, stop: false, status: {}, viewing: null };

// Privacy & network (issue #316): offline mode, and the outside requests the page itself made (see network-log.js)
window.networkState = { offline: false, log: null };

// Start with your papers (#1370): the next batch of uploads is shown sorted when it has been read
window.paperSortAfterUpload = false;
window.screenDialect = "court";   // "records" on a matter that isn't a lawsuit: its windows say document, not exhibit (#1380)
