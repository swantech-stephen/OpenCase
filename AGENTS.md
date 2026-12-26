# SuperSuit — Codebase Architecture & Contribution Guidelines

This repository uses a **Browser-Native ES Module** architecture split into clean, single-responsibility files located in `./modules/`. 

All contributors and AI agents MUST adhere to these architectural rules when extending or refactoring the codebase.

What the product is for, and what every change is measured against, is in `CONTRIBUTING.md` ("What we are building toward"): one place to put everything, the phone as the quickest way in, no network needed, people first and AI second, and the source document ready when it counts.

---

## Directory & Module Structure

- **main.js**: Entrypoint script loaded by `opencase.html`, the workspace (type="module")
- **index.html**: The landing page (also the front page of the GitHub Pages demo, built by `dev tools/build-pages.js`)
- **server.js**: Express server (stays at the root, along with `main.js`, `style.css` and the HTML pages). Every front-end script lives in `./modules/`; `opencase.html` loads only `main.js`.
- **dev tools/**: Scripts for maintainers (screenshots for the README, the Pages build, the AI test bench); not loaded by the app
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
- A tool with `edits: true` whose `run` asks with `ctx.claimEdit()` is offered in Ask mode too, where `claimEdit()` refuses: with no fields it can say where things stand, and whatever it would change is turned down (#1336). So nothing may change the case, or keep what it found with the case, before `claimEdit()` allows it. A tool that does (it starts a search and keeps the suggestions, say) sets `reads: false`. `test/e2e/ask-reads.spec.js` calls every such tool in Ask mode and fails if the case changes.
- Work that runs several AI requests at once goes through the shared pool, `window.agentPool` (`agent-pool.js`, made in `subagent-panel.js`): `agentPool.run(fn, { label, group, onStop })`. Its limit is **at the same time** in AI settings, across chat subagents, Find response and the case board's Suggest connections, and the **Subagents** panel lists and stops what it runs. A tool called from inside a subagent passes `outside: ctx.inPool` when it queues pool work, so it doesn't wait for its own slot.
- A request offers the model only some tools (`agent-tool-router.js`; AI settings → **Tools offered per request**): a small core, the tools the message or a skill names, and the best matches by words; the model loads others with `find_tools`. So write a tool's `description` and its skill's label with the words a person would use to ask for it, and name the tool in the skill's prompt.
- `run_subagents` tasks can name the tools each subagent gets (`tools: ["find_responses"]`); it can always read the case.

---

## Packs: tools that are off until a matter turns them on

The core is what every matter uses (documents and ingest, the phone apps home, saving and backups, the chat and agent, the chronology, people, deadlines, export). Other tools belong to a **pack** (`modules/packs.js`): everyday disputes, discovery, court procedure, motions, trial, after judgment, business records, farm records. A pack that is off for a matter has its buttons hidden (`apply-packs.js`), is offered by Ctrl+K with a button to turn it on, and its agent tools aren't offered to the model (`Packs.filterTools`).

- A pack says where its buttons are in `opencase.html` (`where`: the Situations launcher or menu headings). `npm run packs` writes `modules/pack-map.js` from that: each button's function, and the tools `agent-tool-<feature>.js` registers for the module that defines it. Run it after adding a window or tool under a pack's heading; `test/packs.test.js` fails when the map is stale.
- A window that also has a button outside every pack is the core's. So is one named in `Packs.CORE_OPENS` (letters and calls, records requests, the court's rules), whatever heading its button is under. A new pack is an entry in `PACKS` with `where` and `auto(caseData)` (on with no choice made: the kind of matter, or data the pack's tools saved).
- Nothing a pack's tools saved is hidden or removed when it is off, and a tool named outright still runs.

---

## Modules shared with Node (server.js and tests)

A few modules hold pure logic or data that `server.js` and `test/` also use: `ai-providers.js`, `ai-usage.js`, `ai-retry.js`, `doc-ingest.js`, `discovery-ai.js`, `discovery-ingest.js`, `exhibit-metadata.js`, `demo-cases.js`, `party-side.js`, `clerk-dates.js`, `clerk-dates-ai.js`, `doc-definitions.js`, `doc-instructions.js`, `discovery-response.js`, `response-ai.js`, `jurisdictions.js`, `doc-templates.js`, `pleading-paper-layout.js`, `ga-law-library.js`, `precedent-search.js`, `clerk-case-details.js`, `case-search.js`, `page-annotations.js`, `collapse-state.js`, `render-scheduler.js`, `scroll-top-math.js`, `case-hash.js`, `exhibit-ref.js`, `document-list.js`, `case-documents.js`, `chat-agent.js`, `exhibit-analysis-text.js`, `case-image-store.js`, `story-export.js`, `calendar-export.js`, `production-export.js`, `discovery-audit.js`, `case-history.js`, `cloud-versions.js`, `damages.js`, `people.js`, `witness-statements.js`, `case-interview.js`, `depositions.js`, `ocr-pages.js`, `trial-exhibits.js`, `concordance.js`, `source-check.js`, `claude-bridge.js`, `authorities.js`, `record-cites.js`, `statement-of-facts.js`, `case-board.js`, `case-board-layout.js`, `case-board-3d.js`, `summary-judgment.js`, `correspondence.js`, `settlement.js`, `negotiation.js`, `jury-instructions.js`, `time-costs.js`, `deadline-digest.js`, `their-production.js`, `duplicate-files.js`, `original-match.js`, `production-history.js`, `case-backup.js`, `email-files.js`, `freelaw.js`, `case-members.js`, `privilege-screen.js`, `pii-scan.js`, `case-merge.js`, `case-comments.js`, `citation-check.js`, `web-capture.js`, `page-watch.js`, `message-import.js`, `transcript.js`, `contradictions.js`, `case-map.js`, `photo-forensics.js`, `board-suggest.js`, `public-records.js`, `docket-watch.js`, `filing-package.js`, `presentation.js`, `pro-se-guide.js`, `custody.js`, `mock-trial.js`, `judge-research.js`, `response-finder.js`, `complaint-ingest.js`, `agent-pool.js`, `agent-tool-registry.js`, `agent-tool-router.js`, `playbooks.js`, `fact-kind.js`, `agent-context.js`, `filing-check.js`, `doc-browser.js`, `doc-kinds.js`, `doc-sweep.js`, `lm-studio-pool.js`, `job-models.js`, `deadline-rules.js`, `brief-breakdown.js`, `live-trial.js`, `deficiencies.js`, `hearing-prep.js`, `explain-text.js`, `jury-selection.js`, `payments.js`, `motion-builder.js`, `av-clip.js`, `record-conflicts.js`, `visual-exhibits.js`, `efiling.js`, `case-context.js`, `guided-start.js`, `ai-bench.js`, `agent-bench.js`, `recovery-diary.js`, `case-card.js`, `walkthrough.js`, `work-clock.js`, `service-log.js`, `subpoenas.js`, `exhibit-foundation.js`, `depo-practice.js`, `consult-packet.js`, `app-notify.js`, `location-history.js`, `dictation.js`, `doc-compare.js`, `i18n.js`, `strings-es.js`, `page-translate.js`, `situations.js`, `court-forms.js`, `plugin-manifest.js`, `case-import.js`, `appeals.js`, `experts.js`, `date-input.js`, `phone-triage.js`, `mailbox-import.js`, `network-log.js`, `model-json.js`, `meaning-index.js`, `testimony.js`, `expenses.js`, `equipment.js`, `farm-logs.js`, `renewals.js`, `matter-type.js`, `testify.js`, `night-shift.js`, `second-check.js`, `limitations.js`, `procedural-history.js`, `initial-disclosures.js`, `amend-pleading.js`, `records-requests.js`, `judgment-collection.js`, `online-accounts.js`, `stipulations.js`, `discovery-gaps.js`, `counterclaims.js`, `routines.js`, `agent-plan.js`, `default-judgment.js`, `pretrial-order.js`, `proposed-order.js`, `discovery-plan.js`, `trial-notebook.js`, `court-access.js`, `more-time.js`, `read-aloud.js`, `model-profile.js`, `unavailable-dates.js`, `depo-designations.js`, `exhibit-stickers.js`, `witness-logistics.js`, `alt-service.js`, `findings.js`, `speeches.js`, `exam-outlines.js`, `page-digests.js`, `user-questions.js`, `trial-brief.js`, `limine.js`, `reconsideration.js`, `bill-of-costs.js`, `bankruptcy.js`, `mediation.js`, `court-rules.js`, `small-claims.js`, `judicial-notice.js`, `preservation-letters.js`, `spoliation.js`, `end-case.js`, `settlement-agreement.js`, `rule-eleven.js`, `outgoing-check.js`, `affirmative-defenses.js`, `exhibit-list-check.js`, `their-privilege-log.js`, `ocr-quality.js`, `filings-library.js`, `judge-review.js`, `their-signatures.js`, `sealing.js`, `counsel.js`, `fact-usage.js`, `page-cleanup.js`, `interrogatory-count.js`, `discovery-sanctions.js`, `set-aside-default.js`, `medical-records.js`, `emergency-relief.js`, `enforce-orders.js`, `reply-brief.js`, `venue.js`, `lis-pendens.js`, `substitute-party.js`, `stay-appeal.js`, `arbitration.js`, `join-split.js`, `intervene.js`, `enforce-settlement.js`, `more-definite.js`, `other-claims.js`, `disclosure-statement.js`, `verdict-form.js`, `eviction.js`, `constitutional-notice.js`, `interpleader.js`, `writ-petition.js`, `magistrate-objections.js`, `garnishment-exemptions.js`, `appoint-counsel.js`, `sur-reply.js`, `pseudonym.js`, `rule-12.js`, `civil-protection.js`, `remote-depo.js`, `sj-discovery.js`, `interlocutory-appeal.js`, `register-judgment.js`, `expert-challenge.js`, `offers-of-proof.js`, `matter-of-law.js`, `instruction-objections.js`, `rule-of-witnesses.js`, `jury-notes.js`, `trial-errors.js`, `respond-msj.js`, `mistrial.js`, `verdict-amount.js`, `clerical-correction.js`, `separate-trials.js`, `supplement-discovery.js`, `subpoena-followup.js`, `out-of-state-subpoena.js`, `jury-view.js`, `entry-inspection.js`, `satisfaction.js`, `default-damages.js`, `rule-source.js`, `pretrial-disclosures.js`, `debt-defense.js`, `contact-change.js`, `agency-charge.js`, `wage-claim.js`, `pay-stubs.js`, `text-screenshots.js`, `security-deposit.js`, `credit-dispute.js`, `credit-report.js`, `insurance-claim.js`, `case-kinds.js`, `parenting-plan.js`, `vehicle-claim.js`, `medical-bills.js`, `medical-bill-read.js`, `contractor-dispute.js`, `repair-estimates.js`, `unemployment-appeal.js`, `hoa-dispute.js`, `billing-dispute.js`, `repossession.js`, `tenant-repairs.js`, `record-restriction.js`, `identity-theft.js`, `disability-appeal.js`, `benefits-hearing.js`, `name-change.js`, `debt-collectors.js`, `validation-notice.js`, `notice-reader.js`, `order-reader.js`, `care-visits.js`, `child-support.js`, `small-estate.js`, `workers-comp.js`, `overpayment.js`, `neighbor-dispute.js`, `court-debt.js`, `utility-shutoff.js`, `utility-bills.js`, `towed-car.js`, `airline-refund.js`, `student-loans.js`, `special-education.js`, `scam-loss.js`, `fair-housing.js`, `nursing-home.js`, `content-takedown.js`, `foreclosure.js`, `traffic-ticket.js`, `car-accident.js`, `health-appeal.js`, `school-discipline.js`, `elder-exploitation.js`, `product-warranty.js`, `police-misconduct.js`, `irs-notice.js`, `illegal-lockout.js`, `scra.js`, `robocalls.js`, `whistleblower.js`, `va-appeal.js`, `divorce.js`, `guardianship.js`, `paternity.js`, `prison-grievance.js`, `premises-injury.js`, `data-requests.js`, `unpaid-invoice.js`, `moving-claim.js`, `subscription-cancel.js`, `disability-access.js`, `defamation.js`, `class-settlements.js`, `car-dealer.js`, `auto-repair.js`, `online-purchase.js`, `screening-report.js`, `storage-lien.js`, `misclassification.js`, `medical-leave.js`, `rental-car.js`, `home-lien.js`, `bank-freeze.js`, `cooling-off.js`, `payday-loan.js`, `board-complaint.js`, `unclaimed-property.js`, `funeral-home.js`, `severance.js`, `property-tax.js`, `property-tax-notice.js`, `code-enforcement.js`, `recent-tools.js`, `school-records.js`, `pet-purchase.js`, `workplace-safety.js`, `estate-dispute.js`, `housing-hearing.js`, `discharge-upgrade.js`, `car-title.js`, `child-care-provider.js`, `retirement-plan.js`, `tax-preparer.js`, `rent-to-own.js`, `ticket-contest.js`, `property-claim.js`, `debt-relief.js`, `car-lease-end.js`, `hospital-aid.js`, `overdraft-fees.js`, `package-claim.js`, `bnpl-dispute.js`, `landlord-entry.js`, `roommate-dispute.js`, `pmi-removal.js`, `toll-bills.js`, `car-addons.js`, `telecom-bill.js`, `work-disability.js`, `mobile-home-park.js`, `rent-increase.js`, `solar-contract.js`, `noncompete.js`, `forfeiture.js`, `license-suspension.js`, `home-warranty.js`, `gig-deactivation.js`, `vacation-rental.js`, `cosigner.js`, `bail-refund.js`, `mortgage-servicer.js`, `pet-injury.js`, `police-report.js`, `event-vendor.js`, `jury-duty.js`, `timeshare.js`, `life-insurance.js`, `lease-break.js`, `lease-terms.js`, `total-loss.js`, `data-brokers.js`, `disaster-aid.js`, `health-records-access.js`, `data-breach.js`, `recusal.js`, `presuit-notices.js`, `written-depo.js`, `case-activity.js`, `removal.js`, `medical-exam.js`, `fee-motion.js`, `jury-demand.js`, `their-subpoenas.js`, `depo-errata.js`, `protective-order.js`, `transcript-orders.js`, `offers-of-judgment.js`, `fee-waiver.js`, `court-day.js`, `feedback-memory.js`, `run-journal.js`, `hearing-requests.js`, `after-ruling.js`, `depo-notices.js`, `exhibit-objections.js`, `list-order.js`, `dog-bite.js`, `frozen-account.js`, `event-refund.js`, `probation.js`, `bed-bugs.js`, `merchant-chargeback.js`, `important-papers.js`, `contracts.js`, `crop-insurance.js`, `farm-programs.js`, `farm-leases.js`, `pesticide-records.js`, `farm-marketing.js`, `payroll-records.js`, `business-records.js`, `home-inventory.js`, `vehicle-log.js`, `insurance-policies.js`, `insurance-dec.js`, `records-overview.js`, `emergency-binder.js`, `tax-packet.js`, `tax-forms.js`, `keep-or-shred.js`, `proof-packet.js`, `loans.js`, `loan-statements.js`, `missing-papers.js`, `to-check.js`, `reader-bench.js`, `waiting-on-you.js`, `ask-again.js`, `doc-edges.js`, `case-channel.js`, `companion-apps.js`, `channel-board.js`, `sales.js`, `public-channels.js`, `channel-program.js`, `channel-board-ai.js`, `browser-room.js`, `demo-lived-in.js`, `plain-errors.js`, `paper-sort.js`, `month-review.js`, `year-review.js`, `paper-trail.js`, `records-wording.js`, `packs.js`, `pack-map.js` and `agent-skills.js`. They contain **no DOM code** and use a small dual-format wrapper instead of `window.fn = function fn()`:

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
- `deps-check.js` is server-only in the same way and runs first in `server.js`: it installs a package `package.json` lists that isn't in `node_modules` yet (after an update), so it may use only Node's own modules.
- `totp.js` (two-factor sign-in codes) is server-only: it uses Node's `crypto`, is plain CommonJS and is not imported in `modules/index.js`.
- `phone-link.js` (the address the phone upload QR code points at) is server-only in the same way: it reads this computer's network addresses with Node's `os`.
- `filing-pdf.js` (assembles the filing PDF with pdf-lib) is server-only in the same way.
- `app-bundle.js` is server-only in the same way, and off by default: the browser loads each module and stylesheet as its own file. With `OPENCASE_BUNDLE=1` the server sends `main.js` and `style.css` joined into one file each (every module in its own function scope, in import order, with a source map), two requests instead of about 2,100. So that keeps working, a module must not use `export`, named imports, top-level `await` or `import()`; `test/app-bundle.test.js` fails if one does.
- `memos-fetch.js` (reads a running Memos server for Testify's import) is server-only in the same way. `testify-phone.html` (served at `/t/:token`) is Testify's phone page; its script `testify-phone-page.js` is not imported in `modules/index.js`.
- Companion phone apps (issue #1134): `companion-apps.js` (shared) lists the apps and checks what a phone sends; `companion-server.js` is server-only (mounted by `server.js`: links, the inbox and the phone's routes under `/a/<app>/<token>/`). The phone page is `companion.html`, filled in per app; `companion-phone.js` (the queue that waits for a signal, install, https), `companion-sw.js` and each app's `companion-<app>.js` are served under `/companion/` and are not imported in `modules/index.js`. An app that needs a shared script on the phone lists it in `extra` (the Scanner's quick scan loads `doc-edges.js`, which finds the paper in the camera view); it is served, kept offline and put on that app's page. To add an app: an entry in `APPS`, a `companion-<app>.js` that fills `#cpApp` and calls `Companion.save(item, files)`, and what accepting it does in `acceptCompanionItem` (`companion-inbox.js`). An app with settings the phone reads (Quick log's buttons) sets `config: true` and is cleaned in `cleanConfig`; the phone gets them from `/api/a/<token>/ping`. The settings are also kept per case (`companion_config`), so a phone added later gets them. An app that sends files out to the phone (Court day's exhibit pages) sets `packet: true`: the workspace clears and uploads them at `/api/companion/packet/<app>`, and the phone fetches each by id from `/api/a/<token>/packet/<id>` and keeps it in IndexedDB (Cache Storage needs https). `companion-apps.js` is also served to the phone, so logic both sides need lives there once. Phone sweep (`companion-sweep.js`) sends photos and texts exports in the case's dates in batches; `siftPhoneSweep` (`open-phone-search.js`) runs them through Search a phone's subagents. Stand board (`companion-stand.js`, #1314) changes only the channel board, so `takeStandItems` (`channel-board-phone.js`) takes what it sends as it arrives, with no Accept step. One link for all of them (#1162): a Phone apps home, `companion-hub.html` at `/a/hub/<token>/` with `companion-hub.js`, is a link whose settings list one ordinary link per app (made and turned off with it, `/api/companion/hub`), so each app keeps its own queue and offline copy.
- Phone reminders (#1169): `web-push.js` (SuperSuit's own push key and the encrypted message, with Node's `crypto`) and `phone-reminders-server.js` (the routes under `/api/a/<token>/reminders` and the half-hourly check, mounted by `companion-server.js`) are server-only in the same way; `phone-reminders.js` (which dates are due and what the notification says) is pure and used by the server and the tests. The phone's side is in `companion-hub.js` and `companion-sw.js`.
- `channel-feed.js` (the case channel on a TV, `/tv/<token>`: a secret link any browser on the network opens with no sign-in, one per case or one for All my matters that rotates every case the person owns (#1273); it serves `channel.html` with its files under the link and builds the program from the saved case with `case-channel.js`, private room on by default, never with Add to the case) is server-only in the same way, mounted by `server.js`. `open-channel-tv.js` is its part of the Case channel window.
- Public channels (#1306): `public-channels.js` (shared) builds a channel for a screen anyone can see (the farm stand's counter) from the channel board alone (`channel-board.js`: posts, prices, hours); `boardOnly()` drops the rest of the matter first, and `channel-feed.js` serves it at its own `/tv/<token>` link (`/api/channel/public/<genre>`). A new public genre is an entry in `GENRES` and a builder there; it must read only the board. Any module can make a channel: hand a plain list of segments to `ChannelProgram.make()` and the window, the TV link, the remote and the recorder play it.
- `calendar-feed.js` (the live calendar link a phone's calendar subscribes to, `/cal/<token>.ics`, built with `calendar-export.js` from the saved case) is server-only in the same way, mounted by `server.js`.
- `case-images-server.js` (the cloud copy's page images, kept apart from the case and sent once each, #1340: the `case_images` table, the routes under `/api/case/images` and the share link's, and deleting images no kept copy refers to) is server-only in the same way, mounted by `server.js`. The page's side is `cloud-case-images.js`; both use the references `case-image-store.js` makes. Server code that reads a saved case gets it from `loadCaseFor(key)` with no page images, or `loadCaseFor(key, { images: true })` when it shows pages.
- `phone-cert.js` (SuperSuit's own certificate for the phone link's https, with node-forge) is server-only in the same way.
- `phone-backup.js` (reads an iPhone backup) and `android-adb.js` (reads an Android phone over adb) are server-only in the same way; `phone-triage.js` is the shared part of Search a phone.
- `present.html` (served at `/present`) is presentation mode's audience window. It loads `present-render.js` (also imported in `modules/index.js` for the presenter's preview) and `present-screen.js` (its own page script, not imported in `modules/index.js`).
- `channel.html` (served at `/channel`) is the case channel's window (#1250). It loads `channel-program.js` (the program's shape and how a player walks it, #1304), `case-channel.js`, `channel-record.js` (Record a loop: paints the channel onto a canvas and records a WebM, #1265) and `channel-screen.js` (its own page scripts, not imported in `modules/index.js`); the workspace sends the program over a BroadcastChannel from `open-case-channel.js`.
- Plugins (`plugins/<id>/plugin.json`, see docs/PLUGINS.md) are loaded by `plugins.js` after the app starts and add things only through `OpenCasePlugins` (`registerTool`, `addJurisdiction`, `addTemplate`, `data()`); `plugin-manifest.js` checks the manifest for the page and the server. `plugins/example-word-count` is the example, tested in `test/example-plugin.test.js`.
- `court-forms-pdf.js` (reads and fills a court's fillable PDF form with pdf-lib) is server-only in the same way; `court-forms.js` is the shared part.
- Keep the DOM-facing part in a separate function module (for example `render-demo-cases-menu.js` fills the menu from `DemoCases.list()`).
