# Changelog

What changed in each release, in the words of someone using it. The newest release is first.

A new entry starts from `npm run changelog`, which lists what was merged since the last release; rewrite that list by what a user would notice, under **New**, **Changed** and **Fixed**. When a `v*` tag is pushed, the entry for that version becomes the release's notes.

## Unreleased

### New

- **Documents as a list, a grid or pages.** The documents panel can show one line per document, a tile with each document's first page, or a tile for every page, in three sizes, and can be made wider. A document's name opens its full card in place.
- **Packs.** Sets of tools stay out of the menus until a matter needs them: everyday disputes, discovery, court procedure, motions, trial, after judgment, business records and farm records. Turn them on under Case → More → Packs; Ctrl+K still finds a hidden tool and offers to turn its pack on. A pack that is off isn't offered to the AI either, which helps a small model pick the right tool.

### Changed

- **What you tell the chat is a Testify note.** A chat message that says what happened, a story you tell to be split into facts, and an answer to one of the AI's questions are each kept as a Testify note, fingerprinted like the rest. My statements still shows where each was said.
- **What you write on the phone is a Testify note too.** A note typed in Call notes, the Recovery diary, Exchange log, Court day, Repairs, Work hours, Farm log, Walkthrough or Mail and service still fills its own record, and now also lands in Testify with its photos.
- **"What happened" in any window is a Testify note.** When you write in a window's What happened box (a dog bite, a scam, a billing dispute), the words are also kept as one Testify note named for that window; writing in the box again changes that note. A dated row you add from a one-line What happened box (an entry, an incident, an event) is a note of its own, dated that day.
- **Your Testify notes are your statements.** My statements lists every Testify note next to what you told the chat and the interview, the agent reads them before it asks you anything, and a statement typed there is saved as a Testify note.

### Fixed

- **Evening dates.** In US time zones, from late afternoon on, several tools took tomorrow as today: the countdowns and "has passed" warnings in fourteen everyday-dispute tools, the parenting plan and Enforce an order, the month and year reviews, the day shown beside a statement, and a backup's file name. They now use the day where you are.
- **Location history** showed each visit's day and time on the UTC clock, so an evening visit read as the next day. Visits now show on this computer's clock; a time the export wrote with its own offset is kept as written.
- **Sorting by date** put the same day written two ways ("2026-03-06" and "March 6, 2026") in the wrong order in US time zones.

## 1.1.0

SuperSuit as everyone's record keeper: records for a home, a farm or a business get their own words and their own tools, and Testify becomes the one place for what you write down.

### New

- **Records matters speak in their own words.** A personal, business or farm matter says Document, not Exhibit, on the screen, in the agent's replies and in what you export.
- **Start with your papers.** A pile of papers is sorted as it comes in, and a connected model can name each one and read a receipt's payee and total.
- **This month and This year.** A month or a year of a matter on one page: money, sales, notes, service, dates. The year sets itself beside the year before.
- **Paper behind the money.** Which payments have a document behind them, the kept page that looks like the paper for the ones that don't, and equipment costs that never made it into Money.
- **Work your records.** Four playbooks for records (where things stand, close out the month, tax time, before sharing), offered on the main screen when their time comes.
- **Search all matters** now includes matters shared with you.
- **Reader bench** rates a model on naming papers.
- **Take a note from a page.** In the page viewer, drag a square around what matters: its words are read and saved as a Testify note that names the document and page.
- **Testify on the phone** takes when it happened, where and who was there.

### Changed

- **Testify is the journal.** One place for notes: a note can say when it happened, where and who was there, and the log prints with fingerprints. The separate incident journal is gone from the menus; its entries moved into Testify with their old numbers and fingerprints.
- The landing page shows both sides at the top: cases and records.
- The farm sample has a payment to link and one with no paper.
- **The agent says less.** Replies are a paragraph or two, and next steps come as buttons under the reply that you can click.
- **The Claude Code plugin is named supersuit.** Install `supersuit@supersuit`; settings made under the earlier name are still read.
- With offline mode on, the case map no longer loads its street map from the internet; the pins stay.

### Fixed

- Dates stamped "today" used the UTC day, so in the evening in the Americas some read tomorrow. They use your own day now.

## 1.0.0

The first release, and the first under the name SuperSuit (formerly OpenCase): a private place for your documents, records and cases. Cases, backups and links made under the old name keep working.

### New

- **The workspace.** Documents with Bates numbers, page images and searchable text (scans are read with OCR); a chronology where each fact cites the page that proves it; claims and relief; discovery for both sides with rules-aware deadlines; a clerk calendar; and a case board with a proof chart.
- **Drafting and filing.** Document templates on pleading paper, a motion builder, discovery responses, a check before you file, one PDF package for the court, and a production zip with an index, privilege log and redactions.
- **Trial preparation.** Mock trial with an AI jury that votes count by count, hearing prep, deposition practice, exam outlines, exhibit foundations, a trial notebook and a live trial mode.
- **An AI agent that works the case.** Over 400 tools, the same functions the buttons call. It shows each step, a run can be undone in one click, big jobs get a plan first, and subagents share a limit you set. Built to work with small local models through LM Studio, or with your own OpenAI, Anthropic or Gemini key.
- **Phone apps from a QR code.** Scanner, Testify, Quick log, Recorder, Receipts, Mileage, Court day and more. They work without a signal and send when back in range; nothing goes into the case until you accept it.
- **Records for the rest of life.** Home, farm and business records (inventory, important papers, insurance, loans, sales, expenses, equipment, payroll, contracts, farm logs), step-by-step help for everyday disputes, and a channel for a TV at the farm stand or in a waiting room.
- **A desktop app** for Windows, macOS and Linux that brings its own local AI model and updates itself, alongside running the server with Node or Docker.
- **A demo in the browser.** Five fictional cases, no account, with a recorded agent run on each.
- **Spanish** for the main screen, and translation of a page's text.
- **Connections.** Plugins, an MCP server, and a Claude Code plugin that gives Claude Code the same tools.

### Good to know

- Your case stays on your computer unless you turn on the cloud copy on your own server. The AI runs where you point it.
- AI answers are drafts to check. SuperSuit is not a lawyer and does not give legal advice.
- The desktop installers are not signed with a publisher's certificate yet, so Windows and macOS warn the first time you open one. `docs/DESKTOP.md` says how to open it.
