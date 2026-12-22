# SuperSuit

*Formerly OpenCase. Everyone needs their supersuit: one place for your lawsuit, and for the records the rest of life runs on. Cases, backups and links made under the old name keep working.*

**The litigation battlestation. Your whole lawsuit in one place, from the first exhibit to the jury's verdict, with an AI agent that does the grunt work.**

Evidence, chronology, discovery, deadlines, motions, investigation and trial prep, all wired together so every fact points to the page that proves it. Built for civil cases from magistrate court to superior and federal court, for lawyers and for people representing themselves. Open source, runs on your own computer, and the AI is optional: use a free local model or your own key.

![The SuperSuit workspace: tagged documents on the left, actions required in the middle](docs/screenshots/workspace.png)

**[Download the desktop app](https://github.com/swantech-stephen/SuperSuit/releases/latest)** for Windows, macOS or Linux: one install with a local AI model, and it updates itself.

[Try the demo](#try-it) · [Get started](#get-started) · [Full guide](docs/GUIDE.md) · [Developers](docs/DEVELOPMENT.md)

| | Case management software | E-discovery platforms | AI legal research | **SuperSuit** |
|---|:---:|:---:|:---:|:---:|
| Exhibits, Bates numbers and production | some | ✓ | | **✓** |
| Every fact cited to its page | | some | | **✓** |
| Rules-aware deadlines | ✓ | | | **✓** |
| Case board and proof chart | | | | **✓** |
| AI agent that edits the case, with undo | | some | | **✓** |
| Mock trial with an AI jury | | | | **✓** |
| Runs fully offline with a local model | | | | **✓** |
| Free and open source | | | | **✓** |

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

The **case board** is a war room for your proof. Every claim and the elements you must prove, every fact, exhibit, interrogatory and request for production, on one canvas, connected by what *proves*, *supports* or *contradicts* what, down to the page.

![The case board: four claims, their elements, and the facts, exhibits and discovery behind each, connected](docs/screenshots/case-board.png)

- **Arrange it in one click.** Fewest crossings, by claim, flow, mind map or timeline. Layouts run in the background, so even a board with hundreds of cards never freezes the page.
- **Status at a glance.** Each element shows *Admitted*, *Supported*, *Disputed* or *No proof yet*, and each fact its answer status.
- **The agent builds it with you.** Its suggested connections show dashed, each with a reason, until you accept them.

**Focus on one claim** and see only what proves it, two steps out: the elements, the facts behind them, and the discovery that cuts against them.

![Focus on Count 1: its elements and the facts and discovery that prove or contradict each](docs/screenshots/case-board-focus.png)

<table>
<tr>
<td width="38%"><img src="docs/screenshots/case-board-card.png" alt="An exhibit card opened up on the board: description, page thumbnails with the cited page marked, and its connections"></td>
<td><b>Open any card</b> to read it in place: an exhibit's description, its pages as thumbnails with the cited pages marked (click one to open the viewer), and every connection.<br><br><b>Search, minimap and saved views</b> keep a big board navigable: "Count I proof" or "Opening" is one click away.</td>
</tr>
</table>

**Go 3D** when the lines get tangled. Cards keep their places and get depth by kind, by date or by how connected they are, so crossing lines pass in front of and behind each other. **Best angle** turns it to where the fewest lines cross.

![The same board in 3D: cards at different depths, lines passing in front of and behind each other](docs/screenshots/case-board-3d.png)

The **proof chart** turns it into a checklist for trial: every element of every claim, what proves it, what cuts against it, and the next step to close each gap.

![The proof chart listing each element's status and evidence](docs/screenshots/proof-chart.png)

## Deadlines that can't slip

Every due date counted from your court's rules: answers, discovery responses, extensions, the extra days for how something was served, weekends and court holidays. Each one shows the rule it comes from, and requests for admission warn you before they're deemed admitted. **What's next** turns it all into a to-do list for the week.

<img src="docs/screenshots/deadlines.png" alt="Deadlines counted from the court's rules, each with the statute it comes from" width="420">

## Win the discovery fight

Rate each of their responses as complete, evasive or missing, then draft the good-faith letter and the **motion to compel** from what's missing. **Break down their brief** checks every claim of fact against your record and every case they cite, and hands you a response outline.

![Their response to each request, rated, with the letter and motion to compel one click away](docs/screenshots/deficiencies.png)

The **motion builder** drafts motions to compel, dismiss, in limine or for summary judgment straight from the case: every fact cites a page, and law comes only from your law library.

<img src="docs/screenshots/motion-builder.png" alt="The motion builder" width="420">

## Evidence that holds up

Each exhibit keeps its **chain of custody**: the original file, its checksum, where it came from and everything done to it since, with a custody report and a draft authentication declaration. **Photo and video forensics** flag edited or stripped metadata, and the **clipper** cuts a recording to the part that matters, captioned, with a certificate.

<img src="docs/screenshots/custody.png" alt="Chain of custody and authentication for an exhibit" width="420">

## Investigate like a pro

**People research** gathers public records, court dockets, business filings and archived pages for each person in the case, captured with a timestamp and checksum, and checks it against what they said under oath. **Contradictions** finds where a witness's story changes. The **money trail** reads bank statements and invoices into a dated, cited ledger. Import texts, emails and social media threads as citable evidence.

## Rehearse the trial before it happens

**Mock trial** puts your case in front of a panel of AI jurors, each with a background and their own view of lawsuits and proof. Run a **full trial** from start to finish: jury selection with strikes, openings, every witness on direct, cross, redirect and recross with objections, rulings and exhibits admitted page by page, the motion for directed verdict, closings, the judge's charge and deliberations. Watch the AI argue both sides, or argue yours yourself. Then read a debrief of what to strengthen.

![Mock trial: a jury box of AI jurors with their attitudes, ready for trial](docs/screenshots/mock-trial.png)

On the day, **live trial** mode runs on a laptop or tablet in the courtroom: witness outlines, exhibits admitted so far, an objection cheat sheet with the rule for each, and notes of what each witness actually said. **Jury selection** and **hearing prep** cards get you ready for the rest.

![Live trial mode: witnesses, exhibits and the objections cheat sheet](docs/screenshots/live-trial.png)

## An agent that works the case with you

Ask in plain words, or pick a skill. The agent reads exhibits, adds cited events, finds missed discovery requests, matches evidence to their RFPs, drafts responses and builds the case board, showing each step, splitting big jobs across subagents, and undoable in one click. It suggests; you decide.

<p>
<img src="docs/screenshots/chat-agent.png" alt="The agent working on the case in the chat" width="49%">
<img src="docs/screenshots/agent-skills.png" alt="The list of agent skills" width="40%">
</p>

**Work the case from Claude Code.** Install the SuperSuit plugin (`/plugin marketplace add swantech-stephen/SuperSuit`, then `/plugin install opencase@opencase`), turn on **Settings → Claude Code** in SuperSuit, and Claude Code gets the same tools as SuperSuit's own agent on the case open in your browser. It reads only, unless you let it change the case; every change lands in History. See [claude-code-plugin/README.md](claude-code-plugin/README.md).

## Court-ready output

Draft pleadings and discovery from the case, total damages with each amount tied to an exhibit page, and export a captioned binder with exhibit index, trial exhibit list and witness list. **Prepare for filing** builds one bookmarked, page-numbered PDF, and **E-file** walks you through your court's e-filing site and records the file-stamped copy.

<p>
<img src="docs/screenshots/binder.png" alt="The case binder preview" width="49%">
<img src="docs/screenshots/damages.png" alt="The damages table with totals" width="49%">
</p>

## And more

- **Ctrl+K**, or the search box on the toolbar, to find any tool by what it does or search the whole case
- **Explain this**: select any legal text and get what it means for you, in plain words
- **Ingest the complaint** to start a case from it, then read their answer paragraph by paragraph
- **Full-size page viewer** with zoom, annotations and the original file
- **Depositions**: search transcripts, quote with page:line cites, draft outlines
- **People** in the case, linked to every page that mentions them
- **Undo and history**, plus cloud saves with version history
- **Share links**, calendar export, the chronology as a story on a globe
- **Phone upload**: scan a QR code and photos from your phone become evidence
- **Work together** with co-counsel or a helper, with comments and a record of who changed what
- **Light and dark** themes, works on a phone
- **Privacy & network**: see every outside host SuperSuit talked to and why, and an **offline** switch that keeps everything on your computer and your network (a local AI model keeps working)

![The workspace in the dark theme](docs/screenshots/workspace-dark.png)

## Try it

**[Open the live demo](https://swantech-stephen.github.io/SuperSuit/)** in your browser: a full fictional case, no account and no install. Nothing is saved. (Every SuperSuit server also has it at `/demo`.) AI in the online demo works only with LM Studio running on your own computer. In the app, **Demos → Demo cases** loads four fairy-tale lawsuits covering both sides, with and without a lawyer, across all three court types.

## Get started

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin.

Prefer a single install? The [desktop app](docs/DESKTOP.md) bundles the server and a local AI model for Windows, macOS and Linux.

With Docker, put `JWT_SECRET=<long random value>` in a `.env` file and run `docker compose up -d --build`. Configuration, the MCP server and tests are in [DEVELOPMENT.md](docs/DEVELOPMENT.md); every feature is explained in the [guide](docs/GUIDE.md).

## License

[GNU Affero General Public License v3.0](LICENSE).

SuperSuit is not a law firm and does not give legal advice. Check every draft, deadline and AI answer yourself, or with a lawyer, before you rely on it or file it.
