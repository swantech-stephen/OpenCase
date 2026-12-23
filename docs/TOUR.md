# A tour of SuperSuit

What each part of SuperSuit does, with pictures. The [README](../README.md) is the short version; the [guide](GUIDE.md) explains how to use every feature.

## Keep the records life runs on

Scan or photograph a paper and it becomes a searchable page you can find again. Type a note, log a sale, or let your phone send what it captured. Nothing leaves your computer unless you send it.

- **Home**: an inventory, important papers, insurance policies, loans, renewals, and a packet for tax time
- **Farm and business**: sales, expenses, equipment, payroll, contracts and farm logs
- **A channel for your screen**: prices, hours and news from your own records on a TV at the farm stand or in a waiting room, opened from a link

![A farm's records in SuperSuit: the documents on the left, what needs a look and what is coming due in the middle](screenshots/records-workspace.png)

<table>
<tr>
<td width="25%"><img src="screenshots/records-overview.png" alt="Records overview: every area with its count, the ones that need a look first"></td>
<td width="25%"><img src="screenshots/renewals.png" alt="Dates and renewals: a permit, a registration and a certificate, each with the day it is due"></td>
<td width="25%"><img src="screenshots/equipment.png" alt="Equipment and property: a tractor, a truck and a baler with their service logs"></td>
<td width="25%"><img src="screenshots/sales-log.png" alt="The sales log: what was sold at the stand, by day"></td>
</tr>
</table>

That is the [farm demo](https://swantech-stephen.github.io/SuperSuit/demo/?case=farm): a year of a small farm's records, with nothing to do with a court.

![Payments: invoices, receipts and payments in date order, each with the page it's on, and a flag on the invoice nobody paid](screenshots/payments.png)

## Put them to work

Records are worth keeping because of what they can do. SuperSuit reads its own records and does the work with them:

- **The month on one page**: money in and out, sales, what happened, service done and what is coming due, each line with the page behind it
- **Packets**: for tax time, for an emergency, for proving a payment or a purchase, built from what is already kept
- **Dates that can't slip**: renewals, permits, policies and leases, with reminders on your phone
- **What needs a look**: a receipt with no matching payment, a policy about to lapse, a paper that is missing
- **Situations**: step-by-step help for everyday trouble, from a kept security deposit or a debt collector to an insurance claim or small claims court, each with the letters it needs and the records that back them
- **Find anything**: one search box for every tool and every page

![The search box: typing a few letters finds a tool, here the deadlines counted from the court's rules](screenshots/clip-search.gif)

## From the paper to the answer

Everything in SuperSuit starts from a source document and stays tied to it. A number in the month's totals, a date on the calendar, a line in a letter, a fact in a chronology: each one links to the page it came from, so checking it is one click and not a search through a box of papers. Records are cross-referenced as they come in (a receipt against the payments, a bill against the policy, what someone said against what the paper shows), so the gaps and the conflicts surface on their own.

That is the point of the whole thing: less work between a question and what the record actually shows.

**It works without the AI, and without the internet.** Every feature is a button a person can press, and the AI is one more way to press it. Turn it off and you still have the records, the search, the dates, the totals, the packets and the drafts. Turn on **offline** and nothing leaves your computer; a model running on your own machine keeps working.

Most disputes are settled by whoever kept the better records. Any of it can become evidence when you need it: a receipt becomes an exhibit, a note becomes a dated fact, a log becomes a chronology.

## When it becomes a case

The same records carry a dispute all the way through court, for lawyers and for people representing themselves, in civil cases from magistrate court to superior and federal court.

![A case in SuperSuit: the chronology with each fact cited to its page, the case board connecting claims to proof, and the proof chart](screenshots/clip-proof.gif)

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

![Chronology events citing exhibit pages, with admitted and denied statuses](screenshots/chronology.png)

## Discovery and production without the paper chase

Interrogatories, requests for production and requests for admission on both sides, with due dates that count business days and warnings before anything is deemed admitted. Ingest their PDFs to pull the requests in, link your evidence to each request, and see what's been produced.

![Requests for production with linked exhibits and response deadlines](screenshots/discovery.png)

One click produces a standard, served-ready zip: each document once, named by Bates range, originals or stamped PDFs, with an index, responses mapped to Bates numbers, privilege log, redactions and confidentiality stamps.

<img src="screenshots/production.png" alt="The Produce evidence dialog" width="420">

## See the whole case at once

The **case board** is a war room for your proof. Every claim and the elements you must prove, every fact, exhibit, interrogatory and request for production, on one canvas, connected by what *proves*, *supports* or *contradicts* what, down to the page.

![The case board: four claims, their elements, and the facts, exhibits and discovery behind each, connected](screenshots/case-board.png)

- **Arrange it in one click.** Fewest crossings, by claim, flow, mind map or timeline. Layouts run in the background, so even a board with hundreds of cards never freezes the page.
- **Status at a glance.** Each element shows *Admitted*, *Supported*, *Disputed* or *No proof yet*, and each fact its answer status.
- **The agent builds it with you.** Its suggested connections show dashed, each with a reason, until you accept them.

**Focus on one claim** and see only what proves it, two steps out: the elements, the facts behind them, and the discovery that cuts against them.

![Focus on Count 1: its elements and the facts and discovery that prove or contradict each](screenshots/case-board-focus.png)

<table>
<tr>
<td width="38%"><img src="screenshots/case-board-card.png" alt="An exhibit card opened up on the board: description, page thumbnails with the cited page marked, and its connections"></td>
<td><b>Open any card</b> to read it in place: an exhibit's description, its pages as thumbnails with the cited pages marked (click one to open the viewer), and every connection.<br><br><b>Search, minimap and saved views</b> keep a big board navigable: "Count I proof" or "Opening" is one click away.</td>
</tr>
</table>

**Go 3D** when the lines get tangled. Cards keep their places and get depth by kind, by date or by how connected they are, so crossing lines pass in front of and behind each other. **Best angle** turns it to where the fewest lines cross.

![The same board in 3D: cards at different depths, lines passing in front of and behind each other](screenshots/case-board-3d.png)

The **proof chart** turns it into a checklist for trial: every element of every claim, what proves it, what cuts against it, and the next step to close each gap.

![The proof chart listing each element's status and evidence](screenshots/proof-chart.png)

## Deadlines that can't slip

Every due date counted from your court's rules: answers, discovery responses, extensions, the extra days for how something was served, weekends and court holidays. Each one shows the rule it comes from, and requests for admission warn you before they're deemed admitted. **What's next** turns it all into a to-do list for the week.

<img src="screenshots/deadlines.png" alt="Deadlines counted from the court's rules, each with the statute it comes from" width="420">

## Win the discovery fight

Rate each of their responses as complete, evasive or missing, then draft the good-faith letter and the **motion to compel** from what's missing. **Break down their brief** checks every claim of fact against your record and every case they cite, and hands you a response outline.

![Their response to each request, rated, with the letter and motion to compel one click away](screenshots/deficiencies.png)

The **motion builder** drafts motions to compel, dismiss, in limine or for summary judgment straight from the case: every fact cites a page, and law comes only from your law library.

<img src="screenshots/motion-builder.png" alt="The motion builder" width="420">

## Evidence that holds up

Each exhibit keeps its **chain of custody**: the original file, its checksum, where it came from and everything done to it since, with a custody report and a draft authentication declaration. **Photo and video forensics** flag edited or stripped metadata, and the **clipper** cuts a recording to the part that matters, captioned, with a certificate.

<img src="screenshots/custody.png" alt="Chain of custody and authentication for an exhibit" width="420">

## Investigate like a pro

**People research** gathers public records, court dockets, business filings and archived pages for each person in the case, captured with a timestamp and checksum, and checks it against what they said under oath. **Contradictions** finds where a witness's story changes. The **money trail** reads bank statements and invoices into a dated, cited ledger. Import texts, emails and social media threads as citable evidence.

## Rehearse the trial before it happens

**Mock trial** puts your case in front of a panel of AI jurors, each with a background and their own view of lawsuits and proof. Run a **full trial** from start to finish: jury selection with strikes, openings, every witness on direct, cross, redirect and recross with objections, rulings and exhibits admitted page by page, the motion for directed verdict, closings, the judge's charge and deliberations. Watch the AI argue both sides, or argue yours yourself. Then read a debrief of what to strengthen.

![Mock trial: a jury box of AI jurors with their attitudes, ready for trial](screenshots/mock-trial.png)

On the day, **live trial** mode runs on a laptop or tablet in the courtroom: witness outlines, exhibits admitted so far, an objection cheat sheet with the rule for each, and notes of what each witness actually said. **Jury selection** and **hearing prep** cards get you ready for the rest.

![Live trial mode: witnesses, exhibits and the objections cheat sheet](screenshots/live-trial.png)

## An agent that does the grunt work

The agent is built in, not bolted on: it uses the same tools the buttons do, on the same source pages, with the same undo. Ask in plain words, or pick a skill. The agent reads your papers and sorts them, adds dated and cited events, checks a bill against the payments, finds missed discovery requests, matches evidence to their requests, drafts responses and builds the case board. It shows each step, splits big jobs across subagents, and everything it changes can be undone in one click. It suggests; you decide. It works with small models running on your own computer as well as the large ones.

![An agent run on the demo case: it lists the deadlines, accepts a suggested link on the case board, links an invoice to an element that had no proof, says what is left, and the proof chart shows the result](screenshots/agent-run.gif)

*The demo's recorded run. The model's choices were recorded; the tools and the case are real. [Play it yourself](https://swantech-stephen.github.io/SuperSuit/demo/).*

<p>
<img src="screenshots/chat-agent.png" alt="The agent working on the case in the chat" width="49%">
<img src="screenshots/agent-skills.png" alt="The list of agent skills" width="40%">
</p>

**Work on it from Claude Code.** Install the SuperSuit plugin (`/plugin marketplace add swantech-stephen/SuperSuit`, then `/plugin install opencase@opencase`; the plugin keeps the project's earlier name), turn on **Settings → Claude Code** in SuperSuit, and Claude Code gets the same tools as SuperSuit's own agent on the case open in your browser. It reads only, unless you let it change the case; every change lands in History. See [claude-code-plugin/README.md](../claude-code-plugin/README.md).

## Court-ready output

Draft pleadings and discovery from the case, total damages with each amount tied to an exhibit page, and export a captioned binder with exhibit index, trial exhibit list and witness list. **Prepare for filing** builds one bookmarked, page-numbered PDF, and **E-file** walks you through your court's e-filing site and records the file-stamped copy.

<p>
<img src="screenshots/binder.png" alt="The case binder preview" width="49%">
<img src="screenshots/damages.png" alt="The damages table with totals" width="49%">
</p>

## Your phone is how records get in

SuperSuit hands out its own small phone apps from a QR code: no app store and no extra account. They keep working without a signal and send what you captured when you're back in range, and nothing goes into your records until you accept it.

- **Scanner** finds the paper in the camera view and snaps each page: receipts, mail, a stack of discovery
- **Testify**, the everyday notebook, for jotting down what happened while you remember it, and **Recorder** for saying it out loud
- **Quick log**, **Mileage**, **Receipts**, **Work hours**, **Care visits**, **Exchange log** and more for the records that are hard to rebuild later
- **Court day** puts your exhibits, outline and the day's checklist in your pocket, and **Phone sweep** sends photos and texts from the case's dates to be sifted for what matters
- One link opens them all, with reminders for the dates coming up

![Three phone screens: the Phone apps home with Scanner, Quick log, Recorder, Receipts, Mileage, Phone sweep and Court day; Quick log's one-tap button; and Receipts with an amount typed in](screenshots/phone-apps.png)

![Testify: quick notes with tags, each time-stamped, with buttons to make one a dated fact or a statement](screenshots/testify.png)

## And more

- **Ctrl+K**, or the search box on the toolbar, to find any tool by what it does or search the whole case
- **Explain this**: select any legal text and get what it means for you, in plain words
- **Ingest the complaint** to start a case from it, then read their answer paragraph by paragraph
- **Full-size page viewer** with zoom, annotations and the original file
- **Depositions**: search transcripts, quote with page:line cites, draft outlines
- **People** in the case, linked to every page that mentions them
- **Undo and history**, plus cloud saves with version history
- **Share links**, calendar export, the chronology as a story on a globe
- **Phone upload**: scan a QR code and photos from your phone become documents
- **Work together** with co-counsel or a helper, with comments and a record of who changed what
- **Formerly OpenCase**: cases, backups and links made under the old name keep working
- **Light and dark** themes, works on a phone, in **English and Spanish**
- **Privacy & network**: see every outside host SuperSuit talked to and why, and an **offline** switch that keeps everything on your computer and your network (a local AI model keeps working)

![The workspace in the dark theme](screenshots/workspace-dark.png)
