# Running and developing SuperSuit

Setup, configuration, the MCP server, tests and the code layout. For what the app does, see the [guide](GUIDE.md).

## Run it


### Locally

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin; later accounts wait for the admin to approve them at `/admin`.

### Docker

Create a `.env` file next to `docker-compose.yml` (it is git-ignored):

```
JWT_SECRET=<long random value>
```

Then run `docker compose up -d --build`. Accounts, saved cases and the original uploaded files (`./data/originals/<user id>/`) persist in `./data`.

### Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `JWT_SECRET` | random per run (development only) | **Required** when `NODE_ENV=production`; the server refuses to start without it. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Changing it logs everyone out. |
| `AI_KEY_SECRET` | random, saved in `data/ai-key-secret` | Encrypts the AI provider API keys stored on the server (see [AI features](GUIDE.md#ai-features)). Set it explicitly in Docker or anywhere `data/` may be rebuilt. Changing it makes saved keys unreadable, so they have to be entered again. |
| `PORT` | `13641` | |
| `HOST` | `127.0.0.1` | Docker sets `0.0.0.0` so the port mapping can reach the app. |
| `MAX_ORIGINAL_MB` | `100` | Largest single file accepted as an original. Raise it if you add long video recordings as exhibits. |
| `MAX_USER_ORIGINALS_MB` | `2048` | Total originals one account may store. |
| `CASE_VERSIONS_KEEP` | `20` | Earlier cloud saves kept per account (File → Cloud versions). |
| `CASE_VERSION_DAYS` | `30` | Also keep the last save of each day for this many days. |
| `CASE_ENCRYPTION` | off | `1` encrypts saved cases and their earlier versions on the server (AES-256-GCM, with a key derived from `AI_KEY_SECRET` or `data/ai-key.secret`). Turning it on encrypts the cases already saved; keep that secret backed up, since cases can't be read without it. |
| `OPENCASE_MAX_CASE_MB` | `200` | The largest case the server takes when saving to the cloud, in MB, not counting page images (they are kept apart and sent once each). |
| `OPENCASE_MAX_IMAGES_MB` | `4000` | The most one case's page images may come to in the cloud copy, in MB. |
| `OPENCASE_IMAGE_GRACE_HOURS` | `24` | How long a page image no saved copy refers to is kept before it is deleted (it may belong to a save still on its way). |
| `SMTP_URL` | none | SMTP server for deadline reminder emails, e.g. `smtps://user:pass@smtp.example.com:465`. Without it, File → Email reminders sends nothing. |
| `SMTP_FROM` | `SuperSuit <no-reply@localhost>` | The From address on reminder emails. |
| `REMINDER_HOUR` | `7` | Hour of the day (server time, 0–23) after which each day's reminder emails go out. |
| `PUBLIC_URL` | none | The address people open SuperSuit at; reminder emails link to it. |
| `VAPID_SUBJECT` | `PUBLIC_URL` if https, else a placeholder | The contact (`mailto:` or `https:`) put in phone reminders' push key token; some push services want a real one. |
| `CAPTURE_CHROMIUM_PATH` | none | Chromium for web captures' screenshot and PDF and for **Prepare for filing**, when Playwright's own browser isn't installed. Without either, captures save the HTML, WARC and record only, and Prepare for filing says to use Print / Save PDF. |
| `COURTLISTENER_TOKEN` | none | Free CourtListener API token (courtlistener.com, profile, API). Needed for **Check citations**, precedent search and federal case lookups in People → Research. |
| `OPENCORPORATES_API_TOKEN` | none | OpenCorporates API token. Lets People → Research list company registrations and registered agents in place; without it, Research links to opencorporates.com. |
| `COURTLISTENER_URL` | `https://www.courtlistener.com` | Only for tests or a mirror. |
| `DOCTOR_URL` | none (`http://doctor:5050` in Docker) | Free Law Project Doctor, for the redaction check and `.doc`/`.wpd`/`.rtf` text. See below. |
| `CITATIONS_URL` | none (`http://citations:8000` in Docker) | The eyecite service in `freelaw/citations`, for Find legal citations. |
| `OPENCASE_NO_AUTO_INSTALL` | off | When a package `package.json` lists is missing (after an update), the server installs it with `npm install` before starting. `1` makes it stop and say what to run instead. |
| `OPENCASE_BUNDLE` | off | `1` serves `main.js` and `style.css` joined into one file each (two requests instead of about 2,100). The GitHub Pages demo is built this way; development loads each module as its own file. |

### Transcription

Recordings are transcribed on your own machine by [Whisper](https://github.com/ahmetoner/whisper-asr-webservice), run beside the app in Docker; the audio never goes to an outside service:

```bash
docker compose --profile transcribe up -d
```

The app finds it at `TRANSCRIBE_URL` (`http://whisper:9000`). `ASR_MODEL` picks the model (`base` by default; `small` or `medium` are more accurate and slower) and `ASR_ENGINE` the engine (`faster_whisper`). Set `TRANSCRIBE_DIARIZE=1` to ask for speaker labels from an engine that supports them (`whisperx`). Without the service, recordings keep their typed notes and the **Transcribe** button doesn't show. A long recording on a CPU can take about as long as the recording itself.

### Free Law Project tools

SuperSuit can use two services from the [Free Law Project](https://free.law/open-source-tools/), run beside it in Docker:

- **[Doctor](https://github.com/freelawproject/doctor)** runs [X-Ray](https://github.com/freelawproject/x-ray) for **Evidence → Check for bad redactions** (text still in a PDF under a black box), and reads Word 97-2003 (`.doc`), WordPerfect (`.wpd`) and `.rtf` files on upload.
- **[eyecite](https://github.com/freelawproject/eyecite)**, wrapped in a small web service (`freelaw/citations`), finds the cases and statutes the documents cite for **Evidence → Find legal citations**, each linked to a CourtListener search.

Start them with the app:

```bash
docker compose --profile freelaw up -d --build
```

The app finds them at `DOCTOR_URL` (`http://doctor:5050`) and `CITATIONS_URL` (`http://citations:8000`). Outside Docker, run them yourself and set those two variables. Both are optional: without them the menu items say the tool isn't set up, and uploads read files as before. Doctor's image is large (a few GB, with OCR).

## Desktop app

`desktop/` packages SuperSuit with Electron and a bundled llama.cpp server; see [DESKTOP.md](DESKTOP.md). Its dependencies must include the root `package.json`'s (`node desktop/prepare.js` checks, and so does `test/desktop.test.js`).
## E-filing providers

E-file (`modules/open-efiling.js`) offers the court's own site (the "guided" provider) everywhere. Courts' electronic filing interfaces, such as Tyler Odyssey's EFM and federal CM/ECF, only accept filings from certified filing service providers, so SuperSuit can't file directly. A provider that holds that certification can be added from its own module:

```js
Efiling.register({
  id: "my-efsp", name: "My filing service", kind: "api",
  submit: async ({ caseData, draft }) => "Sent: envelope 12345",   // returns a status line for the dialog
  status: async ref => ({ accepted: true, stampedCopyUrl: "…" })
});
```

Registered providers appear in E-file's second step next to the court's site. Keep credentials on the server (a route in `server.js`), not in the browser. Known portal addresses per state are in `Efiling.PORTALS` (`modules/efiling.js`).

## MCP server

`mcp/server.js` is a [Model Context Protocol](https://modelcontextprotocol.io) server that lets an outside AI host (Claude Desktop, Cursor or your own agent) read a user's saved case and work on it: review exhibit text, add chronology events, draft pleadings and discovery. It runs on the same machine as SuperSuit and reads `data/users.db`. Setup and the list of tools are in [mcp/README.md](../mcp/README.md).

## Development

### Tests

```bash
npm test
```

The unit tests run with Node's built-in test runner and make no network calls: AI providers are tested against a mocked `fetch`. They cover the provider request and response mapping (JSON schema output, image attachments, errors), reading the answer (chunking, mapping, merging, review changes), discovery ingestion, the document list and its tags, the chat agent's tools and limits, browser storage and more. The metadata tests read the sample files in `test/fixtures` (regenerate them with `node test/fixtures/make-fixtures.js`). `node test-fixtures/make-answer-pdf.js` writes a small sample answer PDF (`test-fixtures/sample-answer.pdf`) to try reading the answer with.

### Browser tests

```bash
npx playwright install chromium   # once
npm run test:e2e
```

The browser tests in `test/e2e/` drive the real app in Chromium with Playwright Test. They start their own server with a throwaway data folder and sign each test in as a new account. No AI model is needed: the chat agent test answers the model's requests with a scripted fake in the browser. They cover opening cases saved by older versions, uploads and the Page buttons, categories and custom tags, filters and export, and an agent run. A test fails on any page or console error. An accessibility check runs axe-core (WCAG 2.1 A and AA) over the workspace, the page viewer, a dialog, the chat panel and the login and sales pages, in the light and dark themes. Without internet access, set `E2E_LIB_DIR` to a folder whose `node_modules` holds the CDN libraries (pdfjs-dist, mammoth, idb-keyval, fflate, exifr).

GitHub Actions runs `npm test` and the browser tests on every push to `main` and every pull request (`.github/workflows/test.yml`). The browser tests are split across four parallel jobs (`--shard=N/4`); to run one shard locally, `npm run test:e2e -- --shard=2/4`. When a browser test fails, that job keeps its Playwright report and traces as an artifact. A pull request runs only the browser tests that have to do with what it changed, plus a few that walk the whole app (`dev tools/ci-affected-specs.js` picks them: it looks for tests that mention what the changed modules define, and what calls them); a change to the server, the pages, a core module or the tests' helpers runs them all. A push to `main` always runs every test, and a newer push cancels an older run, so a break the picker missed shows up on `main`'s run. To run the full suite on a pull request, touch `test/e2e/helpers.js` or run them locally.

### AI test bench

```bash
npm run eval                                   # LM Studio at localhost:1234 with its loaded model
npm run eval -- --model qwen3-14b              # one model; run once per model you want to compare
npm run eval -- --base-url http://192.168.1.20:1234/v1 --model gemma-3-12b
OPENCASE_EVAL_API_KEY=... npm run eval -- --provider openai --model gpt-4o
npm run eval -- --runs 3 --only find           # repeat, or run one feature's tasks (by id or feature name)
npm run eval -- --mock                         # no model: the expected answers, to check the scoring
npm run eval -- --mock-bad                     # no model: a careless one, to check that mistakes lose points
npm run eval -- --agent --model qwen3-14b      # whole agent tasks instead (add --text-tools if it can't call tools)
npm run eval -- --agent --model qwen3-14b --record   # …and keep its replies as a replay test (see below)
```

The unit and browser tests use scripted models, so they check the plumbing, not whether a real model gets the answers right. The test bench runs each AI feature's real pipeline (the same module code the app uses) on fictional cases with known right answers, and scores what comes back:

| Feature | What is checked |
|---|---|
| Read the answer | Each fact's admitted or denied, each count's response |
| Ingest discovery | How many requests of each kind; responses found; no responses invented |
| Find clerk dates | Every date in a notice and a scheduling order, with its type |
| Find response | The other side's response word for word and whole, on the right page, with the right status; never our own identically worded response; "not found" when there is none |
| Check against filings | A garbled request corrected to the filed text word for word; nothing changed when it already matches |
| Break down their brief | Every claim found, every quote word for word in the brief |
| Motion builder | Every fact cites the record; no law beyond the authorities offered |
| Mock trial judge | Clear objections sustained or overruled as the rules of evidence call for |
| Agent tasks (`--agent`) | Whole jobs run through the agent's own document loop (list, outline, read, search, act, finish): propose three responses word for word, add the dated events from one exhibit and nothing from another, ask instead of guessing a date the documents don't give, split an account into atomic facts. Scored on the end state (right changes, nothing extra), whether it finished, and whether it stayed within a careful run's number of requests (`modules/agent-bench.js`) |

It also counts replies that weren't valid JSON and the seconds per call. Each run writes a Markdown report to `eval-results/` (git-ignored), and real runs are added to `eval-results/results.json`. **AI settings → Tested models** reads that file and shows the best tested model for each feature, with a **Use** button that fills in the model field.

**Agent replays.** `--record` saves each agent task's replies to `test/fixtures/agent-replays/<model>/<task>.json`. `test/agent-replays.test.js` replays every recording through the current agent loop with `npm test`, with no model needed. A change that a recorded run no longer fits fails there and names the step: a tool that isn't offered any more, a required argument the recording doesn't have, or a different score. Record the small models you care about and commit the files. `scripted/` holds the tasks' expected calls (`--agent --mock --record`), not a real model. If a change is meant to break a recording, record that model again.

Run it before shipping a prompt change. `test/ai-eval.test.js` runs `--mock` and `--mock-bad` with the unit tests, so a task that drifts from the app's code fails there.

### Reader bench

The readers (pay stubs, estimates, bills, statements, notices, leases, orders) each have a text reader and can ask the model. `npm run bench:readers -- --model <id>` reads the made-up papers in `bench/readers/` both ways and counts the fields each got right, wrong and left out; **AI settings → Reader bench** runs the same thing with the connected model and keeps, per reader, whichever did better. `-- --mock` uses a stand-in model that answers right, to check the bench itself.

**Naming papers** is one of its rows (`bench/readers/paper.json`, twelve papers: receipts, an invoice, a lease, a letter, a permit, statements, a badly scanned receipt, meeting notes). Start with your papers asks the model for a title, the date, who was paid and the total, one short request per paper. There is no text reader for a name, so the row is rated instead of compared: fields right out of 49 and seconds per paper. An amount or payee that isn't printed on the page is dropped before scoring, as in the app. To pick a small local model for naming papers, run the bench with each and take the smallest that gets most of the 49 right at a speed you can live with.

### Screenshots

The pictures in the README and the guide are in `docs/screenshots/`. `npm run screenshots` regenerates them: it starts its own server with a throwaway data folder and captures the no-account demo, so no real case is involved. It needs Playwright with Chromium (`npm install --no-save playwright && npx playwright install chromium`). On a machine without internet access, add `-- --cdn-dir <folder>` to load the CDN libraries from a folder holding their npm packages.

### Architecture

SuperSuit is an Express server (`server.js`) and a browser front end built from native ES modules: one small, single-purpose file per feature in `./modules`, with styles split the same way in `./styles`. There is no build step.

If you are a **developer** or an **AI coding agent** (Cursor, Windsurf, Copilot, Claude Code and so on), read [AGENTS.md](../AGENTS.md) before writing code or opening a pull request. The key rules:

* **Scope binding:** all functions attach to `window` (`window.myFunction = function myFunction() {}`), so inline HTML event handlers can reach them.
* **Global state:** shared state variables belong in `./modules/globals.js` and are attached to `window`.
* **New modules:** put new functions in `./modules/<feature-name>.js` and register the file in `./modules/index.js`.
* **DOM and event listeners:** app setup and event listeners belong in `./modules/init.js`.
* **Shared with Node:** pure logic that `server.js` or the tests also load (for example `modules/ai-providers.js`) uses the dual-format wrapper described in AGENTS.md. Nothing front-end lives at the repo root except `main.js`.

## Tests that depend on the time of day

A test that passes at noon can fail in the evening or on the last day of a month. To look for those, run the browser tests with the browser's clock fixed:

```bash
E2E_CLOCK="2026-12-31T23:40:00" npx playwright test -c test/e2e --trace off
```

Every page in the test's own browser context gets that local time (timers keep running). A test that sets its own time still does. Two things stay on the real clock: the server, and a second browser context a test opens itself (the phone pages). So a failure in a test that sends something from a phone, or compares with a date worked out in Node, may come from the two clocks disagreeing and not from the app. Check the failure before fixing it.

