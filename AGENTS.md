# OpenCase — Codebase Architecture & Contribution Guidelines

This repository uses a **Browser-Native ES Module** architecture split into clean, single-responsibility files located in `./modules/`. 

All contributors and AI agents MUST adhere to these architectural rules when extending or refactoring the codebase.

---

## Directory & Module Structure

- **main.js**: Entrypoint script loaded by index.html (type="module")
- **split_app.js**: Automated AST extraction script (DO NOT edit generated modules manually)
- **server.js**: Express server (stays at the root, along with `main.js`, `split_app.js`, `style.css` and the HTML pages). Every front-end script lives in `./modules/`; `index.html` loads only `main.js`.
- **modules/globals.js**: Top-level rebindable state variables & core default initializers
- **modules/index.js**: Central import loader for all modules
- **modules/init.js**: Event listeners, DOMContentLoaded handlers & DOM setup
- **modules/<feature-name>.js**: Single-purpose function modules (e.g. render-exhibits.js, render-answer.js)

---

## MANDATORY ARCHITECTURAL RULES

### 1. Window Scope Binding for Functions
Because inline HTML event handlers (e.g., onclick="renderExhibits()", onclick="saveInlineEdit('exhibits', 0)") look for functions in the global scope, **all functions must attach to the window object**:

// CORRECT: Attach functions explicitly to window
window.renderExhibits = function renderExhibits() {
  // logic...
};

// INCORRECT: Standard isolated module functions will break inline HTML handlers
function renderExhibits() {
  // logic...
}

### 2. State Re-assignment (globals.js)
State variables (such as caseData, editingState, uploadTargetMode) are declared in globals.js and bound to window using var to allow free re-assignment:

// CORRECT: Reassigning global state
window.caseData = await loadState();

// INCORRECT: Creating local module-scoped shadowed variables
let caseData = {}; 

### 3. Modular File Creation Rules
When adding new features or expanding existing logic:

- **One Feature / Domain Per File**: Create a single kebab-case JavaScript file inside ./modules/ (e.g., ./modules/render-answer.js, ./modules/doc-ingest.js).
- **Register in modules/index.js**: Whenever a new file is added to ./modules/, add an import entry in modules/index.js so it gets auto-loaded at application startup:
  import './render-answer.js';
- **Lazy Reference Execution**: If an object in globals.js or another module references a function before it has finished loading, wrap it in an arrow function to defer evaluation:
  defaults: () => window.defaultInterrogatories()


### 4. Never keep a second copy of a function in globals.js
`globals.js` evaluates first, so a function that runs while it loads (for example `createEmptyCase()`, called to build `caseData`) must exist before then. Do **not** paste that function into `globals.js`: the module file would then be dead code and edits to it would do nothing. Instead, `import './<that-module>.js'` at the top of `globals.js` (ES module imports run before the importing file's body), and bind anything the function reads (such as `window.FILING_PARTY`) before the call. Functions only used later (generators, defaults) stay in their own module and are reached lazily, for example `defaults: () => defaultInterrogatories()`. Each function has exactly one definition, in its own file under `./modules/`.

### 5. CSS Architecture & Styling Rules

- **Modular CSS**: Every new UI component or feature should have its own dedicated CSS file in the `./styles/` directory (e.g., `./styles/scroll-to-top.css`).
- **Centralized Entrypoint**: All CSS files must be imported into the root `style.css` file. This ensures they are loaded in the correct order and shared across the application.
- **Design Tokens**: Use the CSS variables defined in `./styles/variables.css` (e.g., `--surface`, `--text`, `--border-strong`, `--radius`, `--shadow-lg`) for all colors, spacing, and typography. This ensures consistent theming and makes it easy to update the look and feel globally.
- **Scoped Styling**: While CSS is global, try to scope styles to specific IDs or classes (e.g., `#workspace .btn-scroll-top`) to prevent unintended side effects on other components.

---

## Step-by-Step: How to Add New Code

1. **New Functions**: Write the function in a dedicated file inside ./modules/<feature-name>.js and assign it to window.<functionName>.
2. **New Global State**: Add rebindable state variables to ./modules/globals.js.
3. **New Event Listeners / Initialization**: Place DOM listeners or DOMContentLoaded setups in ./modules/init.js.
4. **Register Module**: Import the new file inside ./modules/index.js.
5. **Register Render**: Add a call to the new module's render function in ./modules/render-all.js if necessary.
6. **Add Styles**: Create a new CSS file in `./styles/` and import it into `style.css`. Use design tokens from `./styles/variables.css`.

---

## Agent tools: human doable, agent capable

Every feature is a button a person can press first. To let the chat agent use it too, don't add a case to the big switch in `run-agent-action.js`; register a tool from its own file, `modules/agent-tool-<feature>.js`, that calls the **same function the button calls**:

```js
AgentTools.register({
  name: "find_responses",                 // snake_case, unique
  description: "…", parameters: { type: "object", properties: { … } },
  edits: true,                            // false for a read-only tool (offered in Ask mode too)
  subagents: true,                        // false if it opens a dialog for the user (ingest_complaint, read_answer)
  guide: "one line for the agent's system prompt",
  run: async (args, ctx) => ({ result, step })  // ctx: run, caseData, subagent, inPool, claimEdit(), fail(error)
});
```

- Import the file in `modules/index.js`, and add or extend an entry in `agent-skills.js` so the user can see the tool exists.
- An edit tool calls `ctx.claimEdit()` before it changes the case, so the message's limit on changes and **Undo the agent's changes** cover it. Suggestions that a person accepts with a button stay suggestions unless the tool is told to accept them (`accept: true`).
- Work that runs several AI requests at once goes through the shared pool, `window.agentPool` (`agent-pool.js`, made in `subagent-panel.js`): `agentPool.run(fn, { label, group, onStop })`. Its limit is **at the same time** in AI settings, across chat subagents, Find response and the case board's Suggest connections, and the **Subagents** panel lists and stops what it runs. A tool called from inside a subagent passes `outside: ctx.inPool` when it queues pool work, so it doesn't wait for its own slot.
- A request offers the model only some tools (`agent-tool-router.js`; AI settings → **Tools offered per request**): a small core, the tools the message or a skill names, and the best matches by words; the model loads others with `find_tools`. So write a tool's `description` and its skill's label with the words a person would use to ask for it, and name the tool in the skill's prompt.
- `run_subagents` tasks can name the tools each subagent gets (`tools: ["find_responses"]`); it can always read the case.

---

## Modules shared with Node (server.js and tests)

A few modules hold pure logic or data that `server.js` and `test/` also use: `ai-providers.js`, `ai-usage.js`, `ai-retry.js`, `doc-ingest.js`, `discovery-ai.js`, `discovery-ingest.js`, `exhibit-metadata.js`, `demo-cases.js`, `party-side.js`, `clerk-dates.js`, `clerk-dates-ai.js`, `doc-definitions.js`, `doc-instructions.js`, `discovery-response.js`, `response-ai.js`, `jurisdictions.js`, `doc-templates.js`, `pleading-paper-layout.js`, `ga-law-library.js`, `precedent-search.js`, `clerk-case-details.js`, `case-search.js`, `page-annotations.js`, `collapse-state.js`, `render-scheduler.js`, `scroll-top-math.js`, `case-hash.js`, `exhibit-ref.js`, `document-list.js`, `case-documents.js`, `chat-agent.js`, `exhibit-analysis-text.js`, `case-image-store.js`, `story-export.js`, `calendar-export.js`, `production-export.js`, `discovery-audit.js`, `case-history.js`, `cloud-versions.js`, `damages.js`, `people.js`, `witness-statements.js`, `case-interview.js`, `depositions.js`, `ocr-pages.js`, `trial-exhibits.js`, `concordance.js`, `source-check.js`, `claude-bridge.js`, `authorities.js`, `record-cites.js`, `statement-of-facts.js`, `case-board.js`, `case-board-layout.js`, `case-board-3d.js`, `summary-judgment.js`, `correspondence.js`, `settlement.js`, `negotiation.js`, `jury-instructions.js`, `time-costs.js`, `deadline-digest.js`, `their-production.js`, `duplicate-files.js`, `original-match.js`, `production-history.js`, `case-backup.js`, `email-files.js`, `freelaw.js`, `case-members.js`, `privilege-screen.js`, `pii-scan.js`, `case-merge.js`, `case-comments.js`, `citation-check.js`, `web-capture.js`, `page-watch.js`, `message-import.js`, `transcript.js`, `contradictions.js`, `case-map.js`, `photo-forensics.js`, `board-suggest.js`, `public-records.js`, `docket-watch.js`, `filing-package.js`, `presentation.js`, `pro-se-guide.js`, `custody.js`, `mock-trial.js`, `judge-research.js`, `response-finder.js`, `complaint-ingest.js`, `agent-pool.js`, `agent-tool-registry.js`, `agent-tool-router.js`, `playbooks.js`, `fact-kind.js`, `agent-context.js`, `filing-check.js`, `doc-browser.js`, `doc-sweep.js`, `lm-studio-pool.js`, `job-models.js`, `deadline-rules.js`, `brief-breakdown.js`, `live-trial.js`, `deficiencies.js`, `hearing-prep.js`, `explain-text.js`, `jury-selection.js`, `payments.js`, `motion-builder.js`, `av-clip.js`, `record-conflicts.js`, `visual-exhibits.js`, `efiling.js`, `case-context.js`, `guided-start.js`, `ai-bench.js`, `agent-bench.js`, `incident-journal.js`, `service-log.js`, `subpoenas.js`, `exhibit-foundation.js`, `depo-practice.js`, `consult-packet.js`, `app-notify.js`, `location-history.js`, `dictation.js`, `doc-compare.js`, `i18n.js`, `strings-es.js`, `page-translate.js`, `situations.js`, `court-forms.js`, `plugin-manifest.js`, `case-import.js`, `appeals.js`, `experts.js`, `date-input.js`, `phone-triage.js`, `mailbox-import.js`, `network-log.js`, `model-json.js`, `meaning-index.js`, `testimony.js`, `night-shift.js`, `second-check.js`, `limitations.js`, `procedural-history.js`, `initial-disclosures.js`, `amend-pleading.js`, `records-requests.js`, `judgment-collection.js`, `online-accounts.js`, `stipulations.js`, `discovery-gaps.js`, `counterclaims.js`, `routines.js`, `agent-plan.js`, `default-judgment.js`, `pretrial-order.js`, `proposed-order.js`, `discovery-plan.js`, `trial-notebook.js`, `court-access.js`, `more-time.js`, `read-aloud.js`, `model-profile.js`, `unavailable-dates.js`, `depo-designations.js`, `exhibit-stickers.js`, `witness-logistics.js`, `alt-service.js`, `findings.js`, `speeches.js`, `exam-outlines.js`, `page-digests.js`, `user-questions.js`, `trial-brief.js`, `limine.js`, `reconsideration.js`, `bill-of-costs.js`, `bankruptcy.js`, `mediation.js`, `court-rules.js`, `small-claims.js`, `judicial-notice.js`, `preservation-letters.js`, `spoliation.js`, `end-case.js`, `settlement-agreement.js`, `rule-eleven.js`, `outgoing-check.js`, `affirmative-defenses.js`, `exhibit-list-check.js`, `protective-order.js`, `transcript-orders.js`, `offers-of-judgment.js`, `fee-waiver.js`, `court-day.js`, `feedback-memory.js`, `run-journal.js`, `hearing-requests.js`, `after-ruling.js`, `depo-notices.js`, `exhibit-objections.js` and `agent-skills.js`. They contain **no DOM code** and use a small dual-format wrapper instead of `window.fn = function fn()`:
A few modules hold pure logic or data that `server.js` and `test/` also use: `ai-providers.js`, `ai-usage.js`, `ai-retry.js`, `doc-ingest.js`, `discovery-ai.js`, `discovery-ingest.js`, `exhibit-metadata.js`, `demo-cases.js`, `party-side.js`, `clerk-dates.js`, `clerk-dates-ai.js`, `doc-definitions.js`, `doc-instructions.js`, `discovery-response.js`, `response-ai.js`, `jurisdictions.js`, `doc-templates.js`, `pleading-paper-layout.js`, `ga-law-library.js`, `precedent-search.js`, `clerk-case-details.js`, `case-search.js`, `page-annotations.js`, `collapse-state.js`, `render-scheduler.js`, `scroll-top-math.js`, `case-hash.js`, `exhibit-ref.js`, `document-list.js`, `case-documents.js`, `chat-agent.js`, `exhibit-analysis-text.js`, `case-image-store.js`, `story-export.js`, `calendar-export.js`, `production-export.js`, `discovery-audit.js`, `case-history.js`, `cloud-versions.js`, `damages.js`, `people.js`, `witness-statements.js`, `case-interview.js`, `depositions.js`, `ocr-pages.js`, `trial-exhibits.js`, `concordance.js`, `source-check.js`, `claude-bridge.js`, `authorities.js`, `record-cites.js`, `statement-of-facts.js`, `case-board.js`, `case-board-layout.js`, `case-board-3d.js`, `summary-judgment.js`, `correspondence.js`, `settlement.js`, `negotiation.js`, `jury-instructions.js`, `time-costs.js`, `deadline-digest.js`, `their-production.js`, `duplicate-files.js`, `original-match.js`, `production-history.js`, `case-backup.js`, `email-files.js`, `freelaw.js`, `case-members.js`, `privilege-screen.js`, `pii-scan.js`, `case-merge.js`, `case-comments.js`, `citation-check.js`, `web-capture.js`, `page-watch.js`, `message-import.js`, `transcript.js`, `contradictions.js`, `case-map.js`, `photo-forensics.js`, `board-suggest.js`, `public-records.js`, `docket-watch.js`, `filing-package.js`, `presentation.js`, `pro-se-guide.js`, `custody.js`, `mock-trial.js`, `judge-research.js`, `response-finder.js`, `list-order.js`, `agent-pool.js`, `agent-tool-registry.js`, `agent-tool-router.js`, `playbooks.js`, `fact-kind.js`, `agent-context.js`, `filing-check.js`, `doc-browser.js`, `doc-sweep.js`, `lm-studio-pool.js`, `job-models.js`, `deadline-rules.js`, `brief-breakdown.js`, `live-trial.js`, `deficiencies.js`, `hearing-prep.js`, `explain-text.js`, `jury-selection.js`, `payments.js`, `motion-builder.js`, `av-clip.js`, `record-conflicts.js`, `visual-exhibits.js`, `efiling.js`, `case-context.js`, `guided-start.js`, `ai-bench.js`, `agent-bench.js`, `incident-journal.js`, `service-log.js`, `subpoenas.js`, `exhibit-foundation.js`, `depo-practice.js`, `consult-packet.js`, `app-notify.js`, `location-history.js`, `dictation.js`, `doc-compare.js`, `i18n.js`, `strings-es.js`, `page-translate.js`, `situations.js`, `court-forms.js`, `plugin-manifest.js`, `case-import.js`, `appeals.js`, `experts.js`, `date-input.js`, `phone-triage.js`, `mailbox-import.js`, `network-log.js`, `model-json.js`, `meaning-index.js`, `testimony.js`, `night-shift.js`, `second-check.js`, `limitations.js`, `procedural-history.js`, `initial-disclosures.js`, `amend-pleading.js`, `records-requests.js`, `judgment-collection.js`, `online-accounts.js`, `stipulations.js`, `discovery-gaps.js`, `counterclaims.js`, `routines.js`, `agent-plan.js`, `default-judgment.js`, `pretrial-order.js`, `proposed-order.js`, `discovery-plan.js`, `trial-notebook.js`, `court-access.js`, `more-time.js`, `read-aloud.js`, `model-profile.js`, `unavailable-dates.js`, `depo-designations.js`, `exhibit-stickers.js`, `witness-logistics.js`, `alt-service.js`, `findings.js`, `speeches.js`, `exam-outlines.js`, `page-digests.js`, `user-questions.js`, `trial-brief.js`, `limine.js`, `reconsideration.js`, `bill-of-costs.js`, `bankruptcy.js`, `mediation.js`, `court-rules.js`, `small-claims.js`, `judicial-notice.js`, `preservation-letters.js`, `spoliation.js`, `end-case.js`, `settlement-agreement.js`, `rule-eleven.js`, `outgoing-check.js`, `affirmative-defenses.js`, `exhibit-list-check.js`, `protective-order.js`, `transcript-orders.js`, `offers-of-judgment.js`, `fee-waiver.js`, `court-day.js`, `feedback-memory.js`, `run-journal.js`, `hearing-requests.js`, `after-ruling.js`, `depo-notices.js`, `exhibit-objections.js` and `agent-skills.js`. They contain **no DOM code** and use a small dual-format wrapper instead of `window.fn = function fn()`:
A few modules hold pure logic or data that `server.js` and `test/` also use: `ai-providers.js`, `ai-usage.js`, `ai-retry.js`, `doc-ingest.js`, `discovery-ai.js`, `discovery-ingest.js`, `exhibit-metadata.js`, `demo-cases.js`, `party-side.js`, `clerk-dates.js`, `clerk-dates-ai.js`, `doc-definitions.js`, `doc-instructions.js`, `discovery-response.js`, `response-ai.js`, `jurisdictions.js`, `doc-templates.js`, `pleading-paper-layout.js`, `ga-law-library.js`, `precedent-search.js`, `clerk-case-details.js`, `case-search.js`, `page-annotations.js`, `collapse-state.js`, `render-scheduler.js`, `scroll-top-math.js`, `case-hash.js`, `exhibit-ref.js`, `document-list.js`, `case-documents.js`, `chat-agent.js`, `exhibit-analysis-text.js`, `case-image-store.js`, `story-export.js`, `calendar-export.js`, `production-export.js`, `discovery-audit.js`, `case-history.js`, `cloud-versions.js`, `damages.js`, `people.js`, `witness-statements.js`, `case-interview.js`, `depositions.js`, `ocr-pages.js`, `trial-exhibits.js`, `concordance.js`, `source-check.js`, `claude-bridge.js`, `authorities.js`, `record-cites.js`, `statement-of-facts.js`, `case-board.js`, `case-board-layout.js`, `case-board-3d.js`, `summary-judgment.js`, `correspondence.js`, `settlement.js`, `negotiation.js`, `jury-instructions.js`, `time-costs.js`, `deadline-digest.js`, `their-production.js`, `duplicate-files.js`, `original-match.js`, `production-history.js`, `case-backup.js`, `email-files.js`, `freelaw.js`, `case-members.js`, `privilege-screen.js`, `pii-scan.js`, `case-merge.js`, `case-comments.js`, `citation-check.js`, `web-capture.js`, `page-watch.js`, `message-import.js`, `transcript.js`, `contradictions.js`, `case-map.js`, `photo-forensics.js`, `board-suggest.js`, `public-records.js`, `docket-watch.js`, `filing-package.js`, `presentation.js`, `pro-se-guide.js`, `custody.js`, `mock-trial.js`, `judge-research.js`, `response-finder.js`, `complaint-ingest.js`, `agent-pool.js`, `agent-tool-registry.js`, `agent-tool-router.js`, `playbooks.js`, `fact-kind.js`, `agent-context.js`, `filing-check.js`, `doc-browser.js`, `doc-sweep.js`, `lm-studio-pool.js`, `job-models.js`, `deadline-rules.js`, `brief-breakdown.js`, `live-trial.js`, `deficiencies.js`, `hearing-prep.js`, `explain-text.js`, `jury-selection.js`, `payments.js`, `motion-builder.js`, `av-clip.js`, `record-conflicts.js`, `visual-exhibits.js`, `efiling.js`, `case-context.js`, `guided-start.js`, `ai-bench.js`, `agent-bench.js`, `incident-journal.js`, `service-log.js`, `subpoenas.js`, `exhibit-foundation.js`, `depo-practice.js`, `consult-packet.js`, `app-notify.js`, `location-history.js`, `dictation.js`, `doc-compare.js`, `i18n.js`, `strings-es.js`, `page-translate.js`, `situations.js`, `court-forms.js`, `plugin-manifest.js`, `case-import.js`, `appeals.js`, `experts.js`, `date-input.js`, `phone-triage.js`, `mailbox-import.js`, `network-log.js`, `model-json.js`, `meaning-index.js`, `testimony.js`, `night-shift.js`, `second-check.js`, `limitations.js`, `procedural-history.js`, `initial-disclosures.js`, `amend-pleading.js`, `records-requests.js`, `judgment-collection.js`, `online-accounts.js`, `stipulations.js`, `discovery-gaps.js`, `counterclaims.js`, `routines.js`, `agent-plan.js`, `default-judgment.js`, `pretrial-order.js`, `proposed-order.js`, `discovery-plan.js`, `trial-notebook.js`, `court-access.js`, `more-time.js`, `run-journal.js`, `outgoing-check.js`, `affirmative-defenses.js`, `exhibit-list-check.js` and `agent-skills.js`. They contain **no DOM code** and use a small dual-format wrapper instead of `window.fn = function fn()`:
A few modules hold pure logic or data that `server.js` and `test/` also use: `ai-providers.js`, `ai-usage.js`, `ai-retry.js`, `doc-ingest.js`, `discovery-ai.js`, `discovery-ingest.js`, `exhibit-metadata.js`, `demo-cases.js`, `party-side.js`, `clerk-dates.js`, `clerk-dates-ai.js`, `doc-definitions.js`, `doc-instructions.js`, `discovery-response.js`, `response-ai.js`, `jurisdictions.js`, `doc-templates.js`, `pleading-paper-layout.js`, `ga-law-library.js`, `precedent-search.js`, `clerk-case-details.js`, `case-search.js`, `page-annotations.js`, `collapse-state.js`, `render-scheduler.js`, `scroll-top-math.js`, `case-hash.js`, `exhibit-ref.js`, `document-list.js`, `case-documents.js`, `chat-agent.js`, `exhibit-analysis-text.js`, `case-image-store.js`, `story-export.js`, `calendar-export.js`, `production-export.js`, `discovery-audit.js`, `case-history.js`, `cloud-versions.js`, `damages.js`, `people.js`, `witness-statements.js`, `case-interview.js`, `depositions.js`, `ocr-pages.js`, `trial-exhibits.js`, `concordance.js`, `source-check.js`, `claude-bridge.js`, `authorities.js`, `record-cites.js`, `statement-of-facts.js`, `case-board.js`, `case-board-layout.js`, `case-board-3d.js`, `summary-judgment.js`, `correspondence.js`, `settlement.js`, `negotiation.js`, `jury-instructions.js`, `time-costs.js`, `deadline-digest.js`, `their-production.js`, `duplicate-files.js`, `original-match.js`, `production-history.js`, `case-backup.js`, `email-files.js`, `freelaw.js`, `case-members.js`, `privilege-screen.js`, `pii-scan.js`, `case-merge.js`, `case-comments.js`, `citation-check.js`, `web-capture.js`, `page-watch.js`, `message-import.js`, `transcript.js`, `contradictions.js`, `case-map.js`, `photo-forensics.js`, `board-suggest.js`, `public-records.js`, `docket-watch.js`, `filing-package.js`, `presentation.js`, `pro-se-guide.js`, `custody.js`, `mock-trial.js`, `judge-research.js`, `response-finder.js`, `list-order.js`, `agent-pool.js`, `agent-tool-registry.js`, `agent-tool-router.js`, `playbooks.js`, `fact-kind.js`, `agent-context.js`, `filing-check.js`, `doc-browser.js`, `doc-sweep.js`, `lm-studio-pool.js`, `job-models.js`, `deadline-rules.js`, `brief-breakdown.js`, `live-trial.js`, `deficiencies.js`, `hearing-prep.js`, `explain-text.js`, `jury-selection.js`, `payments.js`, `motion-builder.js`, `av-clip.js`, `record-conflicts.js`, `visual-exhibits.js`, `efiling.js`, `case-context.js`, `guided-start.js`, `ai-bench.js`, `agent-bench.js`, `incident-journal.js`, `service-log.js`, `subpoenas.js`, `exhibit-foundation.js`, `depo-practice.js`, `consult-packet.js`, `app-notify.js`, `location-history.js`, `dictation.js`, `doc-compare.js`, `i18n.js`, `strings-es.js`, `page-translate.js`, `situations.js`, `court-forms.js`, `plugin-manifest.js`, `case-import.js`, `appeals.js`, `experts.js`, `date-input.js`, `phone-triage.js`, `mailbox-import.js`, `network-log.js`, `model-json.js`, `meaning-index.js`, `testimony.js`, `night-shift.js`, `second-check.js`, `limitations.js`, `procedural-history.js`, `initial-disclosures.js`, `amend-pleading.js`, `records-requests.js`, `judgment-collection.js`, `online-accounts.js`, `stipulations.js`, `discovery-gaps.js`, `counterclaims.js`, `routines.js`, `agent-plan.js`, `default-judgment.js`, `pretrial-order.js`, `proposed-order.js`, `discovery-plan.js`, `trial-notebook.js`, `court-access.js`, `more-time.js`, `run-journal.js`, `outgoing-check.js`, `affirmative-defenses.js`, `exhibit-list-check.js` and `agent-skills.js`. They contain **no DOM code** and use a small dual-format wrapper instead of `window.fn = function fn()`:

```js
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();   // Node: require()
  else root.AIProviders = factory();                                                // browser: window.AIProviders
})(typeof self !== "undefined" ? self : this, function () {
  // ...logic...
  return { PROVIDERS, callProvider /* ... */ };
});
```

- The browser imports the file from `modules/index.js` like any other module; the wrapper attaches one namespace object to `window`, and the rest of the app calls `AIProviders.callProvider(...)`.
- `server.js` and the tests load it with `require('./modules/ai-providers')` / `require('../modules/ai-providers')`. `package.json` has no `"type": "module"`, so Node treats `.js` files as CommonJS.
- `case-board-worker.js` is a Web Worker script, started by `case-board-jobs.js` with `new Worker()`; it loads `case-board-layout.js` and `case-board-3d.js` with `importScripts` and is not imported in `modules/index.js`.
- `totp.js` (two-factor sign-in codes) is server-only: it uses Node's `crypto`, is plain CommonJS and is not imported in `modules/index.js`.
- `phone-link.js` (the address the phone upload QR code points at) is server-only in the same way: it reads this computer's network addresses with Node's `os`.
- `filing-pdf.js` (assembles the filing PDF with pdf-lib) is server-only in the same way.
- `phone-backup.js` (reads an iPhone backup) and `android-adb.js` (reads an Android phone over adb) are server-only in the same way; `phone-triage.js` is the shared part of Search a phone.
- `present.html` (served at `/present`) is presentation mode's audience window. It loads `present-render.js` (also imported in `modules/index.js` for the presenter's preview) and `present-screen.js` (its own page script, not imported in `modules/index.js`).
- Plugins (`plugins/<id>/plugin.json`, see docs/PLUGINS.md) are loaded by `plugins.js` after the app starts and add things only through `OpenCasePlugins` (`registerTool`, `addJurisdiction`, `addTemplate`, `data()`); `plugin-manifest.js` checks the manifest for the page and the server. `plugins/example-word-count` is the example, tested in `test/example-plugin.test.js`.
- `court-forms-pdf.js` (reads and fills a court's fillable PDF form with pdf-lib) is server-only in the same way; `court-forms.js` is the shared part.
- Keep the DOM-facing part in a separate function module (for example `render-demo-cases-menu.js` fills the menu from `DemoCases.list()`).
