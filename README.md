# OpenCase

## Run locally

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin; later accounts wait for the admin to approve them at `/admin`.

To look around without real data, choose **More → Sample matters** in the workspace. There is one represented-by-counsel matter and one self-represented matter, and every name and detail in them is fictional.

## Configuration

| Variable | Default | Notes |
| --- | --- | --- |
| `JWT_SECRET` | random per run (development only) | **Required** when `NODE_ENV=production`; the server refuses to start without it. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Changing it logs everyone out. |
| `AI_KEY_SECRET` | random, saved in `data/ai-key-secret` | Encrypts the AI provider API keys stored on the server (see [AI features](#ai-features)). Set it explicitly in Docker or anywhere `data/` may be rebuilt. Changing it makes saved keys unreadable, so they have to be entered again. |
| `PORT` | `13641` | |
| `HOST` | `127.0.0.1` | Docker sets `0.0.0.0` so the port mapping can reach the app. |
| `MAX_ORIGINAL_MB` | `100` | Largest single file accepted as an original. |
| `MAX_USER_ORIGINALS_MB` | `2048` | Total originals one account may store. |

## Docker

Create a `.env` file next to `docker-compose.yml` (it is git-ignored):

```
JWT_SECRET=<long random value>
```

Then run `docker compose up -d --build`. Accounts, saved cases and the original uploaded files (`./data/originals/<user id>/`) persist in `./data`.

## Exhibit metadata

When an exhibit file is uploaded, OpenCase reads the details stored inside the untouched original (not the page images made from it) in the browser and saves them on the exhibit:

- Images: date taken, camera make and model, lens, software, orientation, size in pixels, GPS position, artist and copyright (read with [exifr](https://github.com/MikeKovarik/exifr) 7.1.3).
- PDFs: title, author, subject, keywords, creator, producer, created and modified dates, page count (read with pdf.js).
- Every file: name, type, size, last modified time and SHA-256.

The details show in a collapsible **File metadata** panel on each exhibit and print in a **File details** block on the first page made from each file in the exported binder. GPS is shown as coordinates only; no map is loaded. A file with nothing embedded, or one that can't be read, still gets its file details.

Exhibits uploaded before this existed show **Read metadata** in the Evidence list; it reads the stored originals on request. Exhibits with no stored original can't be read.

## AI features

Exhibit analysis, claim and relief drafting and the case orchestrator all go through one AI provider layer. Choose the provider with **AI settings** in the top bar. Everything else in OpenCase works without AI.

| Provider | Where the call is made | Needs |
| --- | --- | --- |
| LM Studio (default) | From the browser to `http://localhost:1234`, default model `google/gemma-4-12b-qat` | LM Studio running with its local server on and a model loaded |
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

### Errors

Settings and AI actions report plain messages: a rejected key, a rate limit (with the wait time when the provider gives one), a model that was not found, a provider outage, or no answer within two minutes.

### Tests

```bash
npm test
```

The unit tests check the request and response mapping for each provider (JSON schema output, image attachments, errors) with a mocked `fetch`. They make no network calls. The metadata tests also read the sample files in `test/fixtures` (regenerate them with `node test/fixtures/make-fixtures.js`).
