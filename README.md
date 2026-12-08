# OpenCase

## Run locally

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin; later accounts wait for the admin to approve them at `/admin`.

To look around without real data, choose **More → Sample matters** in the workspace. There is one represented-by-counsel matter and one self-represented matter, and every name and detail in them is fictional.

Visitors who are not signed in see the sales page at `/`. Its demo links open `/demo`, the full workspace on one of the fictional demo cases, with no account. Nothing done in the demo is saved or uploaded.

**More → Demo cases** loads four fuller cases based on public-domain fairy tales (Three Little Pigs, Goldilocks, Jack and the Beanstalk, Hansel and Gretel). Between them they cover plaintiff and defendant sides, represented and self-represented filers, and all three court types. Each has counts with answers, a chronology with mixed admission statuses, discovery, and exhibits with small generated pictures. The data is in `modules/demo-cases.js`. Signed-in users can also read it as JSON from `GET /api/demo-cases` and `GET /api/demo-cases/:key`.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `JWT_SECRET` | random per run (development only) | **Required** when `NODE_ENV=production`; the server refuses to start without it. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Changing it logs everyone out. |
| `AI_KEY_SECRET` | random, saved in `data/ai-key-secret` | Encrypts the AI provider API keys stored on the server (see [AI features](#ai-features)). Set it explicitly in Docker or anywhere `data/` may be rebuilt. Changing it makes saved keys unreadable, so they have to be entered again. |
| `PORT` | `13641` | |
| `HOST` | `127.0.0.1` | Docker sets `0.0.0.0` so the port mapping can reach the app. |
| `MAX_ORIGINAL_MB` | `100` | Largest single file accepted as an original. Raise it if you add long video recordings as exhibits. |
| `MAX_USER_ORIGINALS_MB` | `2048` | Total originals one account may store. |

## Docker

Create a `.env` file next to `docker-compose.yml` (it is git-ignored):

```
JWT_SECRET=<long random value>
```

Then run `docker compose up -d --build`. Accounts, saved cases and the original uploaded files (`./data/originals/<user id>/`) persist in `./data`.

## Documents

Every file you add goes into one **Documents** list in the left sidebar and starts as evidence (an exhibit). Each document carries tags:

- **A category tag**: Evidence, Answer (the other side's answer) or Discovery. Every document has exactly one, and it decides how OpenCase treats the document: exhibits get Bates numbers, the answer can be read into the timeline and counts, discovery documents can be ingested. Click it to move the document to another category; its pages, original files, notes and other tags go with it. Exhibits are renumbered, and a document made the answer when there already is one adds its pages to that answer.
- **Your own tags** ("Medical", "Key"), added with **+ Tag** and removed with ×. Clicking a tag shows only the documents that have it. **Manage tags** renames (renaming onto another tag merges them), recolors or deletes a tag on every document at once.

The buttons above the list filter by category or by tag, each with a count. **Sort by** orders the list by category, name, page count or tag. Tags are searched by Ctrl+F and listed with each exhibit for the AI.

Cases saved before tags existed (with separate exhibit, answer and discovery lists) open as before: they are converted when they load, and keep everything.

## Viewing pages

Every page of an exhibit, the answer, a discovery document or a court document has a **View** button (the expand icon); clicking the thumbnail does the same. It opens the page at full size in a viewer with previous / next page (arrow keys), zoom (buttons, `+` / `-` / `0`, ctrl + wheel, pinch), drag to move a zoomed page (Shift + arrows from the keyboard), rotate 90° (`R`), a download button for the original file, and close (Esc, the backdrop or the close button). Pages that are only text show the extracted text instead. Zoom and rotate are CSS transforms, so a large scan is decoded once. The code is in `modules/open-page-viewer.js` and the other `page-viewer-*.js` files.

## Exhibit metadata

When an exhibit file is uploaded, OpenCase reads the details stored inside the untouched original (not the page images made from it) in the browser and saves them on the exhibit:

- Images: date taken, camera make and model, lens, software, orientation, size in pixels, GPS position, artist and copyright (read with [exifr](https://github.com/MikeKovarik/exifr) 7.1.3).
- PDFs: title, author, subject, keywords, creator, producer, created and modified dates, page count (read with pdf.js).
- Every file: name, type, size, last modified time and SHA-256.

The details show in a collapsible **File metadata** panel on each exhibit and print in a **File details** block on the first page made from each file in the exported binder. GPS is shown as coordinates only; no map is loaded. A file with nothing embedded, or one that can't be read, still gets its file details.

Exhibits uploaded before this existed show **Read metadata** in the document list; it reads the stored originals on request. Exhibits with no stored original can't be read.

## AI features

Exhibit analysis, claim and relief drafting and the chat all go through one AI provider layer. Choose the provider with **AI settings** in the top bar. Everything else in OpenCase works without AI.

| Provider | Where the call is made | Needs |
| --- | --- | --- |
| LM Studio (default) | From the browser to `http://localhost:1234`, default model `google/gemma-4-e4b` | LM Studio running with its local server on and a model loaded |
| OpenAI | From the OpenCase server | API key from platform.openai.com. Default model `gpt-4o`. |
| Anthropic Claude | From the OpenCase server (Messages API) | API key from console.anthropic.com. Default model `claude-sonnet-5-5`. |
| Google Gemini | From the OpenCase server | API key from aistudio.google.com. Default model `gemini-2.5-flash`. |
| Custom endpoint | From the OpenCase server | The address of any OpenAI-compatible server (include `/v1`, for example `https://openrouter.ai/api/v1` or an Ollama or vLLM server) and a model name. The key is optional. |

In AI settings, pick the provider, type the model name (or press **Test connection** to load the models your key can use), add the key and save. The top bar shows **AI: connected** once the provider is ready. Each user has their own provider, model and keys.

With a cloud provider, the case text and exhibit page images for each AI action are sent to that company. Use LM Studio if they must stay on this computer.

### How keys are stored

- Keys are never kept in the browser, in `localStorage` or in the case file. After you save one, the browser only learns that a key exists.
- The server stores them per user, encrypted with AES-256-GCM, in the `ai_settings` table of `data/users.db`. The encryption secret is `AI_KEY_SECRET`, or if that is not set, a random value created on first run in `data/ai-key-secret`. Back up or set the secret along with `data/`, or saved keys cannot be read after a restore.
- Cloud calls go through `POST /api/ai/chat`, which needs a signed-in account and uses the saved key. Cloud answers arrive all at once, so the activity log shows the finished reply instead of streaming it.
- A custom endpoint is called by the server, so it can reach addresses the server can reach (for example a model on the same network). Addresses that are not `http(s)` or that point at cloud metadata services are refused. In Docker, `localhost` means the container; use `host.docker.internal` for a model running on the host.

### Chat and Agent mode

While an AI provider is connected, the chat button in the bottom-right corner opens **Chat with OpenCase**. The switch at the top of the chat picks a mode:

- **Chat** answers questions. It can read the case (exhibits and their text, the answer, the chronology, discovery and search) but changes nothing.
- **Agent** can also work on the case. Tell it what to do, for example "analyze the case" or "check Exhibit 2 for the payment date", or use the **Analyze case** and **Check the chronology** suggestions. It starts from what the case still needs (the **Actions required** list) and can:
  - have the AI look at an exhibit again, updating its description and relevance;
  - add an event to the chronology, citing the exhibit pages that show it (it won't add one that is already there);
  - cite an exhibit in an existing event;
  - put a custom tag on an exhibit, such as "damages".

  Each step shows in the chat with a **Show** link to the exhibit or event. When a decision is yours it asks you in the chat; your reply carries on the work.

Each message to the agent may re-analyze at most 6 times (one exhibit at most twice) and make at most 20 other changes. Looking at the same pages again with the same question replaces the earlier result instead of adding a copy. **Stop** ends the run after the step it is on. The agent's steps also appear in the Activity panel.

Agent mode replaces the former **Analyze case** button. Answers given to that button's questions in older cases are still passed to the chat.

### Reading the answer

When you make a document the other side's answer (with its category tag) or press **Read the answer** on it, OpenCase reads its text and proposes updates to the case:

- Each timeline item (these are the requests for admission, numbered in timeline order) can move to Admitted, Denied or Objected, with a note quoting the answer and its page.
- Each count gets the answer's response and any affirmative defenses in its answer field. Defenses aimed at the whole complaint are added to every count.

The text comes from the PDF's text layer. A scanned page with no text layer is read from its image by the AI model, which needs a provider and model that accept images; pages that can't be read are listed in the review. Long answers are sent in parts of about 6,000 characters, so they fit a local model's context. Only short text goes to the AI (timeline events, count titles and descriptions, the answer text), never exhibit images or the saved case.

A review window lists every proposed change with the current value, the proposed value and the quoted source. Accept or reject them one by one or all at once. Nothing is written until you choose **Apply selected changes**, and changes that would replace a status or answer you already entered start unchecked. Reading the same answer again only proposes what is still different. When you are the defendant, only the timeline is updated, because the counts hold your own answer.

### Ingesting discovery documents

Each discovery document (a document whose category tag is **Discovery**) has an **Ingest** button. It reads the document and proposes its numbered requests for the case:

- Interrogatories and requests for production go to the interrogatories and requests for production lists.
- Requests for admission go to the timeline, where each item is a request for admission.

The requests are found by their numbering ("INTERROGATORY NO. 3:", "REQUEST NO. 2:", or numbered paragraphs under a section heading), so Ingest works with no AI model connected. Definitions, instructions, the signature block and the certificate of service are left out. With a model connected, it reads the same text in parts and adds requests the numbering missed; a request the document's own words don't support is dropped, and one that is reworded is flagged. Scanned pages are read from their image, as for the answer.

A review window lists every request with its kind, its page (the page button opens the page) and editable text. It also asks who served the requests and when. Both are read from the title and the certificate of service when the document gives them, and default to the other side. The date served sets when our response is due. Nothing is added until you choose **Add selected**.

A set of answers ("Defendant's Answers to Plaintiff's First Interrogatories") can be ingested too. Each request comes with the response the document gives. When the case already has that request with no response, the response is filled in on it instead of adding a second copy. A request the case already has starts unchecked, so ingesting the same document twice adds nothing.

The logic is in `modules/discovery-ingest.js`. `node test-fixtures/make-discovery-pdfs.js` writes two sample PDFs to try it with: a set of requests served by the defendant and the defendant's answers to the plaintiff's interrogatories.

### Errors

Settings and AI actions report plain messages: a rejected key, a rate limit (with the wait time when the provider gives one), a model that was not found, a provider outage, or no answer within two minutes.

### Tests

```bash
npm test
```

The unit tests check the request and response mapping for each provider (JSON schema output, image attachments, errors) with a mocked `fetch`. They make no network calls. The metadata tests also read the sample files in `test/fixtures` (regenerate them with `node test/fixtures/make-fixtures.js`).
The unit tests check the request and response mapping for each provider (JSON schema output, image attachments, errors) and the answer-reading logic (chunking, mapping, merging, review changes) with a mocked `fetch`. They make no network calls. `node test-fixtures/make-answer-pdf.js` writes a small sample answer PDF (`test-fixtures/sample-answer.pdf`) to try the feature with.

## 🤖 Contributing & Architecture Guidelines

This project uses a browser-native ES module structure split into clean, single-purpose files inside the `./modules` directory.

If you are a **developer** or an **AI Coding Agent** (Cursor, Windsurf, Copilot, etc.), please read [AGENTS.md](./AGENTS.md) before writing code or submitting pull requests.

### Key Rules at a Glance:
* **Scope Binding:** All functions must attach to `window` (e.g., `window.myFunction = function myFunction() {}`) to ensure compatibility with inline HTML event handlers.
* **Global State:** Shared state variables belong in `./modules/globals.js` and are attached to `window`.
* **New Modules:** Place new functions in `./modules/<feature-name>.js` and register the file inside `./modules/index.js`.
* **DOM & Event Listeners:** App initializations and event listeners belong in `./modules/init.js`.
* **Shared with Node:** Pure logic that `server.js` or the tests also load (for example `modules/ai-providers.js`) uses the dual-format wrapper described in AGENTS.md. Nothing front-end lives at the repo root except `main.js`.

For detailed instructions and examples, see **[AGENTS.md](./AGENTS.md)**.