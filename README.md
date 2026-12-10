# OpenCase

**Your whole lawsuit in one place: evidence, chronology, discovery, deadlines and trial prep, with an AI agent that does the grunt work.**

Built for civil cases from magistrate court to superior and federal court, for lawyers and for people representing themselves. Open source, self-hosted, and the AI is optional: bring a local model or your own key.

![The OpenCase workspace: tagged documents on the left, actions required in the middle](docs/screenshots/workspace.png)

[Try the demo](#try-it) · [Get started](#get-started) · [Full guide](docs/GUIDE.md) · [Developers](docs/DEVELOPMENT.md)

---

## Every fact, pinned to its proof

Drop in PDFs, photos, Word files, texts or recordings. Each becomes a Bates-numbered exhibit with page images, searchable text (scans included, via OCR) and its own metadata. Build a chronology where every event cites the exact page that proves it, and see at a glance what the other side admits or denies.

![Chronology events citing exhibit pages, with admitted and denied statuses](docs/screenshots/chronology.png)

## Discovery and production without the paper chase

Interrogatories, requests for production and requests for admission on both sides, with due dates that count business days and warnings before anything is deemed admitted. Ingest their PDFs to pull the requests in, link your evidence to each request, and see what's been produced.

![Requests for production with linked exhibits and response deadlines](docs/screenshots/discovery.png)

One click produces a standard, served-ready zip: each document once, named by Bates range, originals or stamped PDFs, with an index, responses mapped to Bates numbers, privilege log, redactions and confidentiality stamps.

<img src="docs/screenshots/production.png" alt="The Produce evidence dialog" width="420">

## See the whole case at once

The case board puts claims, elements, facts, exhibits and discovery on one canvas. Connect what proves what, expand any card to read it or flip through its pages, and arrange it all to keep lines from crossing.

![The case board with claims, elements, facts and exhibits connected](docs/screenshots/case-board.png)

The proof chart turns it into a checklist for trial: every element of every claim, what proves it, what cuts against it, and the next step to close each gap.

![The proof chart listing each element's status and evidence](docs/screenshots/proof-chart.png)

## An agent that works the case with you

Ask in plain words, or pick a skill. The agent reads exhibits, adds cited events, finds missed discovery requests, matches evidence to their RFPs, drafts responses and builds the case board, showing each step, splitting big jobs across subagents, and undoable in one click. It suggests; you decide.

<p>
<img src="docs/screenshots/chat-agent.png" alt="The agent working on the case in the chat" width="49%">
<img src="docs/screenshots/agent-skills.png" alt="The list of agent skills" width="40%">
</p>

## Court-ready output

Draft pleadings and discovery from the case, total damages with each amount tied to an exhibit page, and export a captioned binder with exhibit index, trial exhibit list and witness list.

<p>
<img src="docs/screenshots/binder.png" alt="The case binder preview" width="49%">
<img src="docs/screenshots/damages.png" alt="The damages table with totals" width="49%">
</p>

## And more

- **Ctrl+K** to run any command or search the whole case
- **Full-size page viewer** with zoom, annotations and the original file
- **Depositions**: search transcripts, quote with page:line cites, draft outlines
- **People** in the case, linked to every page that mentions them
- **Undo and history**, plus cloud saves with version history
- **Share links**, calendar export, the chronology as a story on a globe
- **Light and dark** themes, works on a phone

![The workspace in the dark theme](docs/screenshots/workspace-dark.png)

## Try it

Open `/demo` on any OpenCase server to explore a full fictional case with no account. Nothing is saved. In the app, **Demos → Demo cases** loads four fairy-tale lawsuits covering both sides, with and without a lawyer, across all three court types.

## Get started

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin.

With Docker, put `JWT_SECRET=<long random value>` in a `.env` file and run `docker compose up -d --build`. Configuration, the MCP server and tests are in [DEVELOPMENT.md](docs/DEVELOPMENT.md); every feature is explained in the [guide](docs/GUIDE.md).

## License

[GNU Affero General Public License v3.0](LICENSE).

OpenCase is not a law firm and does not give legal advice. Check every draft, deadline and AI answer yourself, or with a lawyer, before you rely on it or file it.
