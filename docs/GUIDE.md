# SuperSuit guide

Everything SuperSuit does, in detail. For setup, configuration and contributing, see [DEVELOPMENT.md](DEVELOPMENT.md).

**Contents:** [Features](#features) · [Undo and history](#undo-and-history) · [Using the workspace](#using-the-workspace) · [AI features](#ai-features) · [Phone apps](#phone-apps) · [Testify](#testify) · [Records](#records) · [Channels](#channels)

## Features

### Guided start

A new, empty case shows **Guided start** (also under **Case → Guided start**). It begins with a plain notice: SuperSuit is software for organizing your own case, not a law firm or a lawyer, and nothing in it is legal advice. Then it walks through:

1. **Your case**: which side you're on and what's on the first page of your papers (the parties, the court's state, the county and the case number). Anything left blank can be filled in later.
2. **Your papers**: upload the complaint, which is marked as the complaint straight away, and read its numbered paragraphs into facts and its counts into claims (you review it all first). Other papers and evidence can be added too.
3. **AI help (optional)**: connect a model on your own computer (LM Studio) or a cloud provider with your own key, or skip it.
4. **A short tour** of the screen, one part at a time. Esc ends it.

### Evidence in one tagged list

Drop in PDFs, images, Word documents, text files or recordings. Each becomes an exhibit with page images, extracted text, Bates numbers and the file's own metadata (date taken, camera, GPS, PDF author, SHA-256). A category tag marks a document as evidence, the other side's answer or a discovery document, and your own tags ("Key", "Damages") let you filter and sort. See [Documents](#documents).

<img src="screenshots/documents.png" alt="The document list: category and tag filters, sort, Bates range and exhibit cards with tags" width="330">

### A chronology that cites its evidence

Every fact in the chronology can cite exhibit pages: type `#` to pick one, and the citation becomes a tag that jumps to that page. Type `§` to cite a statute or court rule: the Georgia Code titles and sections, the Uniform Superior Court Rules and the Federal Rules of Civil Procedure are built in. Each event tracks who asked the other side to admit it and their response (admitted, denied, objected), so the chronology doubles as your requests for admission.

![Chronology events with exhibit citations, admission statuses and responses](screenshots/chronology.png)

### Deadlines, discovery and documents

- **Actions required** lists what needs you now: discovery served on you with its due date, counts without an answer, and exhibits you haven't described. Their requests for admission come first, with the day they are deemed admitted if you don't answer (O.C.G.A. § 9-11-36(a)(2)). Your own requests for admission that they let pass are listed too, with **Treat as admitted** to record them as established facts. An extension can be entered on any request (**Response extended to**), and its due date follows it.
- **Discovery**: interrogatories, requests for production and requests for admission on both sides, with responses, objections and due dates. Ingest a discovery PDF to pull its numbered requests in ([how](#ingesting-discovery-documents)).
- **New document** drafts a complaint, requests for admission, interrogatories, requests for production, a good-faith letter or your responses to the other side's discovery, captioned for the case's court. Supported jurisdictions: Georgia, Florida, Alabama, South Carolina, Tennessee, California, North Carolina, Texas, Virginia and U.S. District Courts. Under the court fields, the case details say which rules book the deadlines come from and which day counts haven't been checked against the rule text yet; check those yourself before relying on a date. `docs/RULES-COVERAGE.md` lists what's on record for every state.
- **New document → Certificate of Service** covers discovery, responses, a production (with its Bates range) or a privilege log that you serve rather than file, and cites Uniform Superior Court Rule 5.2 in Georgia. For your own requests, it offers to record its date as their served date, so the other side's response deadline counts from it.
- **Case law** searches court opinions through CourtListener (Free Law Project).
- The **clerk calendar** and **clerk accepted documents** keep filing deadlines, court dates and court-stamped filings in one place.
- Response due dates that land on a weekend or a court holiday move to the next court day, as O.C.G.A. § 1-3-1(d)(3) and Fed. R. Civ. P. 6(a) provide, and the due date says so ("moved from Jul 4, 2026, a Saturday"). Holidays are the U.S. federal holidays; check your court's own closures.
- **Deadlines** (on the overview tab, and **Case → Deadlines**) lists every due date with the rule behind it and how it was counted: our answer to the complaint (enter the date the complaint was served on you), our responses to their discovery (from the date served under each request), and deadlines on the clerk calendar. Choose how each batch was served: where the court's rule adds days for service by mail (Fed. R. Civ. P. 6(d), O.C.G.A. § 9-11-6(e), Fla. R. Gen. Prac. & Jud. Admin. 2.514(b)), they're added and cited; elsewhere you're told to check. A banner on every tab warns two weeks ahead, then louder at 7, 3 and 1 days and once overdue. In Agent mode, **Check deadlines** lists them and records service from the certificates of service.
- **Case → Export deadlines to a calendar (.ics)** puts every response due date and clerk calendar date in Google Calendar, Outlook or Apple Calendar, with a reminder beforehand and a link back to SuperSuit. Importing a newer export updates those entries instead of adding copies.

### Every page, full size

Open any page in a viewer with zoom, rotate, page-by-page navigation and the original file to download. See [Viewing pages](#viewing-pages).

![The page viewer showing an exhibit page at full size](screenshots/page-viewer.png)

### A binder for court

**Duplicates:** uploading a file the case already has (same SHA-256) asks first: **Skip**, **Add anyway** or **Show the existing one**. A document that is the same file as another, or has the same text (a re-scan), says so on its card, and a production that includes both copies says so when it downloads.

**Damages** (in the Relief section, or Case → Damages) itemizes the damages: category, item, date, amount and the exhibit page behind each line. **Find amounts in exhibits** proposes lines from the dollar amounts in the exhibits' text, and you keep or drop each one. It shows totals by category and, if you set a rate, simple prejudgment interest from each item's date (or a start date you choose). **Use total in prayer for relief** puts the total in the prayer for relief, the binder includes the schedule, and the agent can propose lines and read the totals when answering interrogatories about damages.

**Payments** (Case → Payments) builds the money trail from your bank statements, invoices and receipts. **Find in exhibits** reads each statement line (date, description, amount), each invoice's and receipt's total, and lists them in date order with the page each came from and a running total paid out. A bank's CSV export can be imported too, tied to the exhibit it is. Flags point out invoices with no matching payment, receipts that match no payment, possible double payments, and months missing from the statements (worth asking for in discovery). Tick the lines that are your damages and **Add to Damages** puts them in the Damages list with their citations.
**Discovery & court → Docket watch** links the case to its docket: paste a CourtListener docket address (federal courts, and the state courts CourtListener covers) or a court's RSS feed. The first check records what's already on the docket. After that SuperSuit checks once a day while the case is open: new filings and orders appear in **Actions required** and on the clerk calendar, and they're listed in the reminder email. A new motion gets a response deadline (30 days in Georgia under Uniform Superior Court Rule 6.2; elsewhere set the days your local rules give), and a "due by" date written in a docket entry always wins. Free RECAP documents can be added to the clerk filings with **Add PDF to clerk filings**. For a court with no feed, paste its docket page instead and Actions required reminds you to look at it each week.

**Case → People** lists the parties, witnesses, counsel, experts and organizations, with contact details, other names they go by and what they know. **Suggest from case details** proposes the parties and counsel from the caption; in Agent mode the agent proposes the people the documents name. Each person shows where they are mentioned (exhibit pages, chronology facts, discovery). Kept people can go on the case board as cards, **Make witness list** drafts a captioned witness list, the agent uses the list to answer "persons with knowledge" interrogatories, and the privilege log marks exhibits that mention someone listed as counsel.

![People: each person with their role, organization, contact, what they know and where the case mentions them](screenshots/people.png)

**Research** on a person or organization looks up public records. Federal court cases naming them load straight away from CourtListener (RECAP dockets). For an organization, **Search** under OpenCorporates lists its company registrations with status, formation date, registered agent and address (this needs `OPENCORPORATES_API_TOKEN` on the server; otherwise use **Open site**). Links open the other searches with the name filled in: PACER, court opinions, and web searches for state court records, the Secretary of State business registry, UCC filings, property and tax records and professional licenses in the case's state. **Save to** keeps a finding on the person with its source and the date found, **Save something you found elsewhere** adds one by hand, and **Capture page** saves the source page as a dated exhibit. Only courts and official registries are used, never data brokers, and a name match isn't proof it's the same party. In Chat or Agent mode, the AI can run the same lookups, for example "what other lawsuits has Acme Rentals LLC been in?"

Research also links site searches of the main social networks (Facebook, Instagram, X, LinkedIn, TikTok, YouTube, Reddit), and each saved finding with a web address has an **archived copies** link to the Internet Archive, for posts since deleted. **Capture page** keeps a finding as an exhibit with its checksum and time. **Check against their testimony** then sets the person's findings against what they said in their deposition (an exhibit marked with them as the witness) and, for a party, their answers: each conflict shows what they said, what the record shows, and why, and is kept only if both quotes are found word for word. The agent can do the same with `check_person_records`.
**Scanned pages** (images and PDF pages with no text layer) are read with OCR when they're uploaded, in the browser: nothing is sent anywhere, and the OCR library (tesseract.js, about 7 MB) loads from the CDN the first time it's needed. The text is stored on the page marked as OCR, so search, ingest, depositions and the agent can use it; pages OCR found hard to read still go to the AI as images. Turn it off in AI settings to run it on request instead: **Read scanned pages** on a document, **Evidence → Read scanned pages (OCR)** for the whole case, or ask the agent. PDF text now keeps its line breaks.
**Packs:** not every matter needs every tool. Case → More → **Packs** (also in the Records menu) lists the sets that can be switched per matter: Everyday disputes (the Situations button and its tools), Trial, After judgment, Business records and Farm records. A new lawsuit starts with Trial and After judgment on; a farm matter starts with Farm and Business records on; a pack whose tools you've already used stays on. Turning a pack off hides its buttons and keeps the AI from being offered its tools; what you saved with them stays. Can't find a tool? Press Ctrl+K and type its name: tools in a pack that is off are listed with the pack's name, and choosing one offers to turn the pack on.

**Take a note from a page:** in the page viewer, press Annotate and drag a square around what matters (it's the tool annotate mode starts with). SuperSuit reads the words in the square and shows them beside that piece of the page so you can fix anything read wrong; add why it matters and press **Save to Testify**. The note quotes the words, names the document and page, and has the document attached, so you can get back to the page from the note. A box is left on the page unless you untick it. A locked exhibit still takes notes; it just gets no box.

**Redaction:** in the page viewer, Annotate → **Redact** (the black bar) marks what to black out. When evidence is produced, an exhibit with redactions goes out as a Bates-stamped PDF with the boxes burned in solid black and labelled "REDACTED - <privilege>", never as its original and never with the text of those pages. The privilege log has a section for each redacted exhibit (the privilege and what is redacted) and lists the redacted pages by Bates number, and the filled-in response says the exhibit is produced with redactions. On screen the box stays see-through, so you can check what it covers.
**Evidence → Depositions** marks an uploaded transcript with the witness and date, and reads its page:line numbering. Search finds lines across the transcripts, each with its citation ("Hedgehog Dep. 42:2"); pick lines from:to and **Add to chronology** quotes them word for word with the citation and a link to the transcript page. **Draft outline** builds an outline for deposing someone under People: the chronology facts that mention them (denied ones first, to pin down), the exhibits to mark, their discovery answers and earlier testimony. In Agent mode the agent can search and quote transcripts, mark one, and draft an outline with further topics and questions.
**Motions & trial → Trial exhibits** picks the exhibits for trial (the first time, the ones the chronology and counts cite are ticked) and numbers them P-1, P-2 … (D-1 … for the defense), apart from the working exhibit numbers. Once numbered, an exhibit keeps its number; ones added later go at the end. **Make exhibit list** drafts a captioned trial exhibit list with number, exhibit, description and Bates range, and Offered, Objection and Admitted columns, filled in from the exhibit log in Present (blank until then). **Download zip** gives the exhibits named by trial number ("P-1 - … .pdf"). The binder and the exhibit cards show each one's trial number.

**Motions & trial → Live trial** runs a trial day from one screen, sized for a tablet. On the left, pick the witness on the stand: their outline (facts to pin down, exhibits, discovery answers, earlier testimony) is a checklist, and under it you type what they actually said (Ctrl+Enter adds the note, with the time). In the middle, each trial exhibit shows where it stands, with **Offer**, **Admit** and **Exclude**. On the right are the common objections with their rule (Federal Rules of Evidence numbering, which most states' codes follow); tap one, then the judge's ruling, and it's logged under the witness. Choose **Ours** or **Theirs** for whose objection it was. Everything is saved with the case as you go and feeds the trial exhibit list. **Day report** downloads the day's exhibits, objections and notes as text; the day selector shows earlier days. The chat agent can log the same things for you ("log that P-3 was admitted") and read a day back.

**Motions & trial → Present** is for hearings and trial. **Open audience screen** opens a second window: drag it to the projector or courtroom display and press F for full screen. It shows whatever the presenter panel sends, and everything stays on your computer, so it keeps working without internet once loaded. Type an exhibit and page, such as "P-14, page 3", "P-14 3" or "Exhibit 5, p. 2", and press Enter to put it on screen. Drag on the preview to **Zoom** to a region, **Highlight** a passage, or **Call out** a passage (it's enlarged over the dimmed page); **Clear** undoes them. **Side by side** puts a second document beside the first, for impeachment; click a side to choose which one the tools and log act on. **Blank screen** hides everything. The **exhibit log** records each exhibit offered, objected to, admitted, excluded or withdrawn, with the time, and fills in the trial exhibit list. Under **Witness**, pick a person to get a checklist of the facts to pin down, exhibits, discovery answers and earlier testimony about them; ticks are saved with the case.

**Export binder** builds a printable binder: caption, exhibit index with Bates ranges, counts and answers, the chronology and every exhibit page, with each file's details. Print it or save it as a PDF.

**Evidence → Produce evidence** is for answering the other side's requests for production. Choose **For their requests for production** and tick, under each of their requests, the exhibits that answer it. When only part of an exhibit answers a request (a few messages in a long text-message export), type its pages in the box beside it ("2-3, 5"); the production then holds a Bates-stamped PDF of just those pages, and the response cites them ("PLTF-000002 through PLTF-000003 (Exhibit 1, Pg 2–3)"). Leave the box as all pages to produce the whole exhibit. You can do the same for one request straight from the discovery list: each of their requests for production shows what is linked to it ("Produced: Exhibit 1, Pg 2"), with **Link evidence** to choose its exhibits and pages and review the agent's suggestions, and **Suggest evidence** to have the agent suggest them. As is standard, each document is produced **once**, with its own Bates numbers, however many requests it answers: the zip holds the documents named by Bates range, a `Responses by request.csv` listing for each request the documents and Bates ranges produced for it (or "None"), and each empty response filled in with those Bates ranges (untick it to leave them). A document only part of which answers every request it is linked to is produced as the pages they need. In a supplemental production a document already served isn't produced again; the responses cite its earlier Bates numbers. To produce everything in the same output, tick **Also produce the evidence not linked to any request**: those exhibits are added once each, Bates-numbered after the same scheme, and the index lists them as "None (produced in addition)"; the responses stay as they are. Tick **Also copy each document into a folder per request** only if opposing counsel asked for that. After the download it offers to draft your **Responses to Requests for Production**, which answer each request, cite the Bates numbers and end with a certificate of service, to serve with the production. The choices are saved with the case. You can also produce all the evidence, the exhibits with one tag, or ones ticked by hand. By default it holds each exhibit's **original files**, unchanged, renamed by Bates range ("PLTF-000001-000004 Exhibit 1 - lease.docx"). It can instead, or as well, hold a **Bates-stamped PDF** of each exhibit's pages. Or choose **Original files, with Bates numbers stamped on original PDFs**: each original PDF gets its Bates numbers (and any confidentiality legend) drawn on its pages, keeping its text and page size, and other originals go in unchanged. A `Production index.csv` lists what was produced, with each original's SHA-256. An exhibit uploaded before originals were kept is marked "PDF only" and gets the stamped PDF, rebuilt from its page images and text. To produce its original instead, click **PDF only · attach** (or **Attach original** on the exhibit) and pick the file; **attach their originals** takes several files at once and matches each to its exhibit by SHA-256 or file name. A file whose SHA-256 or page count doesn't fit the exhibit is flagged before it is attached.

Each download is recorded on the case as a numbered production: date, files, Bates range, exhibits, the requests each answered, anything withheld, and who it went to. **Past productions** in the dialog lists them, and each one's index can be downloaded again. Once there is a past production, **Supplemental** is ticked when producing for their requests: each request gets only the exhibits not yet produced for it, which is your duty to supplement. If an exhibit's pages or Bates numbers have changed since it was produced, the dialog says so. The agent can make supplemental productions too.

Under a protective order, open **Confidentiality** in the same dialog and designate exhibits *Confidential* or *Confidential – attorneys' eyes only*: the legend is stamped next to the Bates number on PDF pages, added to file names ("… - AEO.pdf") and listed in the index.

**Evidence → Privilege log** marks exhibits withheld as privileged. For each one you give the privilege asserted, the date, type, author and recipients (filled in from the file's metadata where it has them), and a description that doesn't reveal the privileged content. When evidence is produced, a withheld exhibit is replaced by a slip sheet stamped with its Bates number, the zip includes `Privilege log.csv`, and a filled-in response says which documents were withheld. **Save and download log** gives the log on its own.

![The case binder preview with the caption and exhibit index](screenshots/binder.png)

### Case board and proof chart

The **Case board** button on the toolbar opens a canvas for pinning down proof before trial. Put each claim on it with the elements you must prove (**Add every claim with its usual elements** starts you off, and you can edit them), then add facts, exhibits and discovery from **Add to board**. Drag from a card's ● handle onto another card to connect them, and say how: *proves*, *supports*, *contradicts*, *authenticates*, *witness to* or *related*. Drag cards to arrange them, drag the background to pan and use the wheel to zoom, or use **Arrange**:

- **Fewest crossings** tries the arrangements below, untangles each, and keeps the one whose lines cross least (it says which, and how many lines still cross or run behind a card).
- **By claim**: each claim with its elements down the side and their evidence beside them.
- **Flow**: claims → elements → evidence → what backs that up, left to right, each column ordered to keep lines short and uncrossed.
- **Mind map**: each claim in the middle of its own map, its elements around it and their evidence around those.
- **Spread out**: each connected group of cards drawn together and the groups packed side by side.
- **Timeline**: facts left to right by date, with what each connects to beneath it.
Every arrangement uses the cards' real sizes, so nothing overlaps, and cards glide to their new places. Arranging (and **Best angle** and **Spread in 3D**) runs in the background, so the page never freezes: a bar across the top of the board shows the progress, and **Cancel** stops it and leaves the cards where they were.

Every arrangement uses the cards' real sizes, so nothing overlaps, and cards glide to their new places.

On a big board, **Search the board** brightens the cards that mention every word you type and dims the rest; Enter pans to the next match (Shift+Enter the previous one). The **minimap** in the corner shows the whole board and the part on screen: click or drag it to move around. A card's ◎ button focuses on it, showing only it and what it connects to, **1 step** or **2 steps** out. **View → Save this view** keeps the shown kinds of card, the focus, the search and the zoom under a name such as "Count I proof" or "Opening", to open again from the same menu.

**3D** in the board's toolbar stands the board up in depth, so lines that cross on the flat board pass in front of or behind each other. Cards keep their place across the board; **Depth** sets how far back each one sits: **By kind** (exhibits in front, then facts, discovery and people, then elements, with claims at the back), **By date** (latest in front; an exhibit without a date sits with the facts it's linked to, and a card with no date at all goes to the back) or **By connections** (loose ends in front, the most connected cards at the back). Shift+drag to turn the board (drag right to turn it left, down to tip it back), drag the background to pan or a card to move it (in 3D only; the flat board keeps its place), scroll to zoom, or use the arrow buttons (or the arrow keys on a card). **Look from** jumps to the front, top or side. **Best angle** turns to where the fewest lines cross and cards cover each other least, and **Spread in 3D** moves cards apart with their depth kept, so connected cards sit together and crossings drop (it shows how many before and after). The flat board keeps its own arrangement, and **Reset** puts the 3D view back on it. The toolbar line shows how many lines still cross, and the 3D settings are saved with the case.

Expand a card with its ▸ button, by double-clicking it, or with Enter when it has focus. An expanded card is wider and shows the item in full: a fact's date, text and response; an exhibit's description, relevance, file and tags, a thumbnail of each page (the pages its connections cite are marked; click one to open it in the page viewer, which also plays recordings), a **View** button and the **Original** download; a claim's elements with their status; a request or interrogatory with its answer; a person's role, contact and what they know. Facts, elements, claims, requests and notes show the **Evidence** behind them as thumbnails: the exhibit pages their text cites and the pages of the exhibits they're linked to. A collapsed exhibit card shows its first page. Every card also lists every connection, with the kind of link, the pages it cites and the reason given for it; click one to jump to that card. **Show in the case** closes the board and highlights the fact or exhibit where it lives in the case. Expanding pushes the cards below it out of the way, **Expand all** and **Collapse all** in the toolbar change every card shown (and re-arrange the board), and which cards are expanded is saved with the case.

A link from an exhibit can cite its pages: the link's label then shows them (**Pg 2–3**), and clicking that opens the page. Select a link to type or change its pages. Interrogatories and requests for production go on the board with their answers, and requests for admission are the chronology's facts, with their Admitted or Denied response. **Build with agent** cites the exhibit pages that show each point rather than the whole exhibit, and links the interrogatory answers that bear on an element. The proof chart lists exhibits with their pages ("Exhibit 3, Pg 2–4") and discovery with its answer.

Each element shows where it stands: **Admitted** (an admitted fact proves it), **Supported**, **Disputed** (something contradicts it, or the fact proving it is denied) or **No proof yet**. The **Proof chart** tab lists every element of every claim with its admissions, exhibits, facts and discovery, what cuts against it, and a next step for each gap; **Print / save as PDF** puts it in your trial binder. **Build with agent** has the agent do the work while you watch, with the chat floating beside the board. It gives each claim its elements, puts the facts, admissions, exhibits and discovery on the board and connects them to what they prove or contradict, adds notes for open questions, arranges the board by claim and tells you where the gaps are. Links the evidence clearly shows are made outright. Judgment calls come as dashed suggestions you accept (✓) or reject (✕), or tell the agent to accept or reject. You can also ask it in the chat for anything else on the board ("link Exhibit 4 to the damages element", "drop element 2 of Count 3"), and **Undo the agent's changes** takes back a whole run.

**Summary judgment** (from **Motions & trial**, or the proof chart's **Summary judgment…** button) lists the facts behind every element the chart shows as admitted or supported, admitted ones first, each with its citations: the other side's admission, the exhibit pages the fact cites, or the discovery answer. Tick and reword the ones to state as undisputed, and **Make draft** writes a captioned statement of undisputed material facts with numbered, cited paragraphs, an argument outline element by element ("See SUMF ¶¶ 1, 3"), and an appendix of the exhibits cited. Elements that are disputed or have no proof are listed in the dialog and marked with a drafting note in the outline, since summary judgment would fail on them.


#### Suggest connections for one card

Press **⇄** on any card. SuperSuit first links the card to whatever its `#[…]` tags cite (a fact citing `#[Exhibit 2, Pg 3]` is connected to Exhibit 2, page 3), and links any card whose tags cite this one. Those are accepted links, since the citation is already in the case.

Then the AI is asked about **every other card on the board** that isn't connected yet, and must answer for each one: connect or not, which way, what kind of link, which exhibit pages, and why. The cards are split into batches, one subagent per batch, run side by side up to the subagent limits in **AI settings**. A bubble over each card shows the subagent checking it and then its answer; the bubble over your card logs the run and has **■** to stop. The AI's answers come in as dashed suggestions: **✓** accepts one, **✕** rejects it.

### The chronology as a story on a globe

**File → Export chronology as a story (God's Eye View)** saves the chronology as a scene file for [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view), an open-source 3D globe. Each event becomes a camera shot, titled with its date and text. Import the file in God's Eye View's Scenes panel to play the events in order.

An event's place comes from its **Location** (in the event's edit form: coordinates such as `33.7490, -84.3880`, or a pasted Google Maps link), or else from the GPS in the metadata of the first photo exhibit it cites. An event with neither is shown at the place of the event before it. Nothing is looked up online.

### Chat and an agent that works on the case

With an AI provider connected, **Chat with SuperSuit** answers questions about the case from its documents, chronology and discovery. Switch it to **Agent** and it works on the case: re-analyzing exhibits, adding cited events to the chronology, tagging documents, finding discovery requests the ingest missed, answering requests for production and suggesting what proves each claim on the case board, showing each step as it goes. See [Chat and Agent mode](#chat-and-agent-mode).

<img src="screenshots/chat-agent.png" alt="The chat in Agent mode, showing the steps it took and its summary (example thread)" width="400">

### Saved, shared and yours

Cases save in your browser as you work and to the server with **Save to cloud**. **Share** makes a read-only link. **Export case file** downloads the case as JSON (page images, but not the original files). **File → Download full backup** downloads one `.opencase.zip` with the case and every original file, each with its SHA-256; restore it on any SuperSuit server with **Import case file or restore a backup**, which uploads the originals again and re-links them. The short hash under the case title changes with every edit, so two copies can be told apart at a glance. Light, dark or system theme.

**Save to cloud** keeps the copy it replaces, and **File → Cloud versions** lists those earlier copies (the last 20 saves, and the last save of each day for 30 days) to load any of them. If the cloud copy was saved from another device or browser since this one last synced, Save to cloud asks before replacing it.

![The workspace in the dark theme](screenshots/workspace-dark.png)

## What's next

The Overview tab's **Next steps** panel reads the case and says what to do now and why, most pressing first: deadlines and requests for admission, discovery to answer or chase, new docket entries, letters due for a follow-up, deficient answers to your discovery, and elements of your claims that nothing proves yet. Each step has the button that does it. **Show all** lists every step, and in the chat **What's next?** asks the agent for the same list.
## Explain this

Select any legal text in SuperSuit, such as an order on an exhibit page, a rule, their motion or a draft, and press the **Explain** button that appears beside it. You get what the text says in plain words, what it means for your side, what you must do, its legal terms, and the deadline it sets. The AI only reads the deadline's rule out of the text ("within 14 days after service"); SuperSuit counts the date, moving it off weekends and court holidays. When the text counts from a date it doesn't state, enter that date. **Add to calendar** puts the deadline on the court calendar with the words that set it. In the chat, the agent's **Explain this** skill does the same. It's general information, not legal advice: check the rule or order itself.

## Undo and history

**Undo** (or Ctrl+Z outside a text field) takes back the last change to the case, and **File → History** lists the last 20 versions kept in this browser, each labelled with what changed it ("before deleting Exhibit 2", "before the agent's changes"), to restore any of them. An agent run, reading the answer or ingesting discovery is one step, and after an agent run the chat offers **Undo the agent's changes**. Restoring keeps the version you leave, and the chat thread stays as it is.

**If the browser runs out of room.** A case with many page images can fill the space a browser allows one site. The save chip at the top then reads **Not saved in this browser**; press it for **Where this case is saved**, which says how much room is used and offers a full backup file, a cloud copy, clearing the earlier versions kept for Undo, and trying the save again. Your work stays in the open tab meanwhile.

<img src="screenshots/browser-room.png" alt="Where this case is saved: the browser is out of room, with buttons to download a full backup, save to cloud, clear earlier versions and try again" width="380">

## Using the workspace

### The workspace in tabs

The case workspace in the middle is split into tabs, so a large case isn't one long scroll: **Overview** (actions required, documents, case details), **Chronology**, **Claims & relief**, **Discovery**, **Court & clerk** and **All** (every section, as before). Each tab shows how many items it holds, the bar stays at the top while you scroll, and arrow keys move between tabs. The tab you pick is remembered in this browser. Links that jump to something, such as a fact from the case board, a response from Actions required or a search result, switch to its tab.

The **Search tools and your case** box at the top of the workspace, or **Ctrl+K** (Cmd+K on a Mac), opens the command palette: type part of any command in the menus ("produce", "backup", "calendar"), a tab ("go to discovery") or a tool (case board, people, damages) and press Enter. Typing two or more letters also searches the whole case, as Ctrl+F does: exhibit and transcript text (OCR included), the chronology, counts, discovery by served number, filings, people, damages lines and case board notes. Pick a match to jump to it. Tools are also found by what they do: "geotagged" finds Map, "redaction" finds Check for bad redactions.

The **«** button beside **Documents** and the **»** beside **Activity** hide those panels so the workspace gets the full width; the slim rail left behind brings each back, and the choice is remembered. In the toolbar menus, the arrow keys move between items and Home and End jump to the first and last.

### Toolbar menus and Situations

The toolbar keeps the everyday work in five menus, each opening as a wide panel with one column per heading so every group is in view at once:

- **Evidence**: Organize, Collect (phone, messages, mailbox, web pages), Review and Produce.
- **Case**: Get started, People and facts, Dates and deadlines, Money and After judgment.
- **Discovery & court**: discovery, depositions and subpoenas, evidence to keep or get, starting out and defaults, parties and pleadings, and service and getting to court.
- **Motions & trial**: motions, their pleading, summary judgment, getting ready for trial, exhibits, at trial, and after a ruling or verdict.
- **New document**, **File** and **Demos** as before.

**Situations** (beside Case board) holds the tools for one kind of problem: a security deposit, unpaid wages, a towed car, a divorce, an IRS notice and over a hundred more. They're grouped by topic (home and renting, work and pay, money and debt, things you bought, cars and travel, insurance and benefits, family, injuries and privacy, and police, courts, schools and government). Type in the search box to find one by what happened ("kept my deposit", "towed"), pick a topic to narrow the list, and press Enter to open the first match. The kind of case you chose in Guided start is pinned at the top, or a guess from the case details, along with the case interview for when you're not sure yet. The command palette finds every situation tool too.

### Documents

Every file you add goes into one **Documents** list in the left sidebar and starts as evidence (an exhibit). Each document carries tags:

- **A category tag**: Evidence, Answer (the other side's answer) or Discovery. Every document has exactly one, and it decides how SuperSuit treats the document: exhibits get Bates numbers, the answer can be read into the timeline and counts, discovery documents can be ingested. Click it to move the document to another category; its pages, original files, notes and other tags go with it. Exhibits are renumbered, and a document made the answer when there already is one adds its pages to that answer.
- **Your own tags** ("Medical", "Key"), added with **+ Tag** and removed with ×. Clicking a tag shows only the documents that have it. **Manage tags** renames (renaming onto another tag merges them), recolors or deletes a tag on every document at once.

The buttons above the list filter by category or by tag, each with a count. **Sort by** orders the list by category, name, page count or tag. Tags are searched by Ctrl+F and listed with each exhibit for the AI.

**Cards, List, Grid, Pages** choose how the documents are drawn. Cards shows everything about each one. List is one line each: name, description, tags and page count. Grid is a tile with each document's first page, and Pages is a tile for every page; **Tiles** sets their size. **Wider** makes the panel about half the window, for more tiles across. In List, Grid and Pages, a tile's picture opens the page full size, and its name opens the document's full card in place. A link to a document from a fact or a search opens its card the same way. The choice is kept on this computer.

Cases saved before tags existed (with separate exhibit, answer and discovery lists) open as before: they are converted when they load, and keep everything.

### Viewing pages

Every page of an exhibit, the answer, a discovery document or a court document has a **View** button (the expand icon); clicking the thumbnail does the same. It opens the page at full size in a viewer with previous / next page (arrow keys), zoom (buttons, `+` / `-` / `0`, ctrl + wheel, pinch), drag to move a zoomed page (Shift + arrows from the keyboard), rotate 90° (`R`), a download button for the original file, and close (Esc, the backdrop or the close button). Pages that are only text show the extracted text instead. Zoom and rotate are CSS transforms, so a large scan is decoded once. The code is in `modules/open-page-viewer.js` and the other `page-viewer-*.js` files.

### Transcribing recordings

Open a recording in the page viewer and press **Transcribe** (shown when the transcription service is set up; see `docs/DEVELOPMENT.md`). It runs on your own server, and the transcript appears under the player as timestamped lines: click a time to play from there, and the line being played is highlighted. Name the speakers ("Speaker 2" → "Mr. Jones"), search the lines, **Cite** copies a citation to that moment such as `#[Exhibit 7, 04:31]`, and **Add to chronology** adds the line as a fact cited to its moment. A citation with a time opens the recording at that second wherever it's clicked. The transcript is the recording's text for search, the AI and the binder. **Export with certificate** downloads it as text, ending with a certificate of transcription naming the file, its SHA-256, the length, and the engine and model used; it's a machine transcript, so check it against the recording before relying on it.

### Emails

Upload `.eml` files (most mail programs save or drag out emails this way) or Outlook `.msg` files like any other exhibit. The email becomes one page of text: From, To, Cc, Date and Subject, then the message. Each attachment becomes its own exhibit right after it, and the two cards link to each other ("Attachments: Exhibit 6", "Attached to the email in Exhibit 5"), even after exhibits are renumbered. The `.eml` or `.msg` file is kept as the original, so it can be produced as sent.

The sender, recipients and date are saved as the exhibit's metadata, so a privilege log entry for an email starts with its author, recipients and date filled in. Uploaded to discovery, the answer or a clerk document, an email's attachments are listed by name rather than split out.

### Exhibit metadata

When an exhibit file is uploaded, SuperSuit reads the details stored inside the untouched original (not the page images made from it) in the browser and saves them on the exhibit:

- Images: date taken, camera make and model, lens, software, orientation, size in pixels, GPS position, artist and copyright (read with [exifr](https://github.com/MikeKovarik/exifr) 7.1.3).
- PDFs: title, author, subject, keywords, creator, producer, created and modified dates, page count (read with pdf.js).
- Every file: name, type, size, last modified time and SHA-256.

The details show in a collapsible **File metadata** panel on each exhibit and print in a **File details** block on the first page made from each file in the exported binder. GPS is shown as coordinates only; no map is loaded. A file with nothing embedded, or one that can't be read, still gets its file details.

Exhibits uploaded before this existed show **Read metadata** in the document list; it reads the stored originals on request. Exhibits with no stored original can't be read.

### Reading the answer

When you make a document the other side's answer (with its category tag) or press **Read the answer** on it, SuperSuit reads its text and proposes updates to the case:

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
Ticking one anyway replaces the case's copy (its text, and its response when the document gives one). A request is only matched to one served by the same side, so a response to their interrogatory never lands on an identical one of yours.

**Find response.** Each request for admission in the chronology, interrogatory and request for production has a magnifier button. The AI looks through the case's documents the way you would: it lists them by title, skims the likely ones page by page (their headings and numbered items), reads the pages that look right, and quotes the response word for word. The quote is only used if it is on a page it actually read. The pages most likely to hold the response (by its number and wording) are suggested as a place to start; if the model can't browse, those pages are sent to it instead. The suggestion shows under the request with its status and the page it came from. It is told who served the request and so whose response to look for. Each document's author is read from its title ("Defendant's Responses to …", "Answers of Plaintiff …", or a party's name from the case), and your own responses, which often repeat the same numbers and wording, are never sent. **Accept** replaces the current response; **Dismiss** drops it. For a chronology fact, the Answer's line for the fact's complaint paragraph ("Defendant denies the allegations contained in Paragraph 38") is given to the subagent as a lead, which it must confirm by reading the complaint and the answer, since the paragraph may have been matched to the fact by wording. You can click several; they run as subagents, as many at a time as AI settings allows, and the rest wait their turn. The logic is in `modules/response-finder.js`.

Each ingested request keeps the number it was served with. A request missed at ingest and added later, or one that is deleted, doesn't renumber the others. If a section's numbers skip or repeat ("Their requests for production: No. 2 is missing."), a note under its header says so. Editing an item lets you set its number by hand; left empty, it follows the item before it.

The logic is in `modules/discovery-ingest.js`. `node test-fixtures/make-discovery-pdfs.js` writes two sample PDFs to try it with: a set of requests served by the defendant and the defendant's answers to the plaintiff's interrogatories.

## AI features

Exhibit analysis, claim and relief drafting and the chat all go through one AI provider layer. Choose the provider with **Settings → AI settings** in the top bar. Everything else in SuperSuit works without AI.

| Provider | Where the call is made | Needs |
| --- | --- | --- |
| LM Studio (default) | From the browser to `http://localhost:1234`, or the **LM Studio address** you set, default model `google/gemma-4-e4b` | LM Studio running with its server on and a model loaded |
| OpenAI | From the SuperSuit server | API key from platform.openai.com. Default model `gpt-4o`. |
| Anthropic Claude | From the SuperSuit server (Messages API) | API key from console.anthropic.com. Default model `claude-sonnet-5-5`. |
| Google Gemini | From the SuperSuit server | API key from aistudio.google.com. Default model `gemini-2.5-flash`. |
| Custom endpoint | From the SuperSuit server | The address of any OpenAI-compatible server (include `/v1`, for example `https://openrouter.ai/api/v1` or an Ollama or vLLM server) and a model name. The key is optional. |

In AI settings, pick the provider, type the model name (or press **Test connection** to load the models your key can use), add the key and save. The top bar shows **AI: connected** once the provider is ready. Each user has their own provider, model and keys.

The AI doesn't read new uploads on its own: each document has its own button for that (**Analyze** on an exhibit, **Read the answer**, **Find dates** on a clerk document, **Ingest** on a discovery document). To have every upload read straight away, as before, tick **Run AI on new uploads automatically** in AI settings.

**LM Studio on another machine.** If LM Studio runs on a different computer (say, one with a better graphics card), open **AI settings**, keep LM Studio as the provider and enter that computer's address and port under **LM Studio address**, such as `192.168.1.20:1234`; `http://` and `/v1` are added for you. On that computer, turn on **Serve on Local Network** and **Enable CORS** in LM Studio's server settings, then press **Test connection**. The browser calls LM Studio directly, so it's the computer you're using SuperSuit on that must reach it, not the SuperSuit server. If you open SuperSuit over `https://`, the browser blocks a plain `http://` address; open SuperSuit over http on your network, or put LM Studio behind https.

**Several LM Studio computers at once.** Under **More LM Studio servers** in AI settings, press **+ Add a server** for each other computer running LM Studio and enter its address (such as `192.168.1.21`; port 1234 is assumed) and how many requests it takes **At once**. The address above gets its own **At once** too. Each AI request then goes to the least busy server with room; when all are full it waits for one to finish. A server that stops answering, or answers with an error, is skipped for a minute and its request goes to another. Subagents run as many at once as the servers take together: for example this computer at 3 plus three more at 3 each runs 12 at the same time. Load the same model on each, turn on **Serve on Local Network** and **Enable CORS** on each, and press **Test connection**, which checks every server.

With a cloud provider, the case text and exhibit page images for each AI action are sent to that company. Use LM Studio if they must stay on this computer.

### Chat and Agent mode

While an AI provider is connected, the chat button in the bottom-right corner opens **Chat with SuperSuit**. The switch at the top of the chat picks a mode:

- **Chat** answers questions. It can read the case (every document page by page, the chronology, discovery and search) but changes nothing.
- **Agent** can also work on the case. Tell it what to do, for example "analyze the case" or "check Exhibit 2 for the payment date", or click one of its skills above the chat: **Analyze case**, **Check the chronology**, **Find missed discovery requests**, **Match evidence to their RFPs** and **Build the case board**. **All skills…** (or **What can the agent do?** in Chat mode) lists everything it can do, grouped, with a **Run** button each; a skill marked **Fill in** puts its prompt in the chat box with the part to fill in (an exhibit, a document, a name) selected. It starts from what the case still needs (the **Actions required** list) and can:
  - have the AI look at an exhibit again, updating its description and relevance;
  - add an event to the chronology, citing the exhibit pages that show it (it won't add one that is already there);
  - cite an exhibit in an existing event;
  - put a custom tag on an exhibit, such as "damages";
  - find discovery requests the **Ingest** button missed. Ask, for example, "find the interrogatories that weren't ingested". It checks each discovery document against the case, reads the pages where a number is missing, and adds the request in its numbered place, or fills in a response the case lacks. It only adds wording the document actually contains;
  - run **Ingest** on a discovery document for you, showing you the same review the button does;
  - find responses to any discovery request, both sides, all three kinds. Ask, for example, "find their responses to our requests for admission" or "suggest answers to their interrogatories". It quotes the other side's responses word for word from their answers, or drafts yours from the case, and shows them in the same review as **Suggest responses**, saying where each came from. Only what you keep is written, and only to requests without a response;
  - answer the other side's requests for production. Ask, for example, "answer their requests for production and give me the files". It reads each request and the exhibits and **suggests** the ones that answer it (or, with **Suggest evidence** on one of their requests in the discovery list or in Produce evidence, just that request), each with a one-line reason, reading long exhibits page by page and naming just the pages that answer when only part of one does (you can widen it to the whole exhibit before accepting). Suggestions don't count until you accept them: **Evidence → Produce evidence** (or **Review** on the agent's step) shows them first under each request, dashed, with the reason; tick one to accept it, **Reject** it, or **Accept all suggestions**, then **Save choices** or download. A rejected exhibit isn't suggested again for that request. You can also tell the agent to accept its suggestions or to link exhibits you name. From the linked exhibits it writes the responses still blank (what was produced, or that nothing responsive exists), can set the Bates numbering when you ask, and downloads the production zip. It never changes a response you've written, and it asks you when an exhibit's fit or an objection is a judgment call. It can also withhold exhibits you name as privileged, writing their privilege log entries, and download the log.

  Each step shows in the chat with a **Show** link to the document or event. When a decision is yours it asks you in the chat; your reply carries on the work.

For work on many items (every request for production, every exhibit), the agent can hand each one to its own **subagent**: a fresh conversation with just that task, so the model's whole attention goes to it. Ask for it ("use a subagent for each RFP") or pick **One subagent per item** under All skills. By default it hands out at most 10 tasks per request and runs 3 subagents at the same time; change both (or tick **Unlimited**) under **Agent limits, per message** in AI settings, and set *at the same time* to 1 to run them one after another, for a local model that can only answer one request at a time. Subagents show their steps in the chat, and report a short summary back to the agent, which then answers you. They share the message's limits on changes, **Stop** and **Undo the agent's changes**, and each may take as many steps as one message allows. The agent can give a subagent just the tools its task needs.

**The Subagents panel.** Whenever AI work is running side by side (the chat's subagents, Find response on several requests, or Suggest connections on the case board) a small panel at the bottom left shows how many are running and how many are waiting. Click it to see each one and how long it has run; **■** stops one and **Stop all** stops everything. One limit, *at the same time* in AI settings, covers all of them together, so a local model is never sent more than it can take.

**When the AI hits trouble.** A dropped connection, a busy or restarting server, or a model that goes quiet partway through (nothing for 90 seconds once it has started writing, or 5 minutes before its first word) is tried again on its own, up to three times, with a note in the AI log. A reply that isn't valid JSON is asked for once more, with the model told what was wrong. A request the server refuses outright (for example, too long for the model's context) isn't retried. **Stop**, in the chat or the Subagents panel, cuts off the AI request in progress at once; a subagent that doesn't wind up within a few seconds is let go so its place goes to the next one. A subagent that fails stays in the panel, marked red with its error, until you press **Dismiss failures**.

**Check against filings.** *Case → Check against filings* compares everything in the case that came from a filing (each request's wording, each response and its status, and the complaint's facts) with the filed documents themselves: the complaint, the answer, and the discovery documents and responses. Some problems are caught straight away (a request listed twice, a response marked *Denied* that says "Admitted", a response that's just the request repeated). Then a subagent checks each item, several at once: it lists the documents, skims the filings it thinks hold the item, reads the pages it picks, and quotes what they say (if the model can't browse, it is sent the likeliest pages instead). A fix is only offered when the filing's exact words were found on a filed page it actually read, so the check can't put words in your case that aren't in a filing; anything else odd becomes a question. Each fix shows what the case says now and what was filed, with a button to open the page; **Accept**, **Dismiss** or **Accept all fixes**. Facts you typed yourself aren't checked. The agent can run the same check (**Check against the filings** under its skills): it tells you what doesn't match and asks you about the questions, and only corrects things when you ask it to. Its fixes wait for you: the **Review** button on its step in the chat opens them with **Accept** and **Dismiss**, and so does *Case → Check against filings* while any are still waiting (press **Check again** there for a new check). When several subagents run the check at once, each waits for the one before, and none loses what the others found.

**Looking through documents.** The agent finds things in the case's documents like a person at a file cabinet, whatever their format: `list_documents` lists them by title (like `ls`), `outline_document` skims one page by page, `read_pages` reads the pages it picks, and `find_in_documents` searches all of them for exact words. These only read, so they work in Ask mode too. The logic is in `modules/doc-browser.js`.

**Responses the agent finds while reading** are left under their requests with **Accept** and **Dismiss**, the same as Find response (`propose_responses`). This works from subagents too, since no dialog opens. A response is only taken if it is word for word on the page the agent names; any that aren't are sent back to the agent to fix.

**The buttons are the agent's tools.** Besides adding and editing items, the agent can press the same buttons you can: **Find response** on many requests at once (`find_responses`, leaving the suggestions under each item for you unless you tell it to accept them), **Suggest connections** on a case board card, the **Privilege check**, and **Ingest** on the complaint or **Read the answer**, which open the same review for you to tick.

By default each message to the agent may take 30 steps, re-analyze at most 6 times (one exhibit at most twice) and make at most 100 other changes, which covers a full set of requests for production. Change any of these, or tick **Unlimited**, under **Agent limits, per message** in AI settings. If it runs out of steps or changes, it says what is left: reply **continue** and it carries on. Looking at the same pages again with the same question replaces the earlier result instead of adding a copy. **Stop** ends the run after the step it is on. The agent's steps also appear in the Activity panel.

Agent mode replaces the former **Analyze case** button. Answers given to that button's questions in older cases are still passed to the chat.

### How keys are stored

- Keys are never kept in the browser, in `localStorage` or in the case file. After you save one, the browser only learns that a key exists.
- The server stores them per user, encrypted with AES-256-GCM, in the `ai_settings` table of `data/users.db`. The encryption secret is `AI_KEY_SECRET`, or if that is not set, a random value created on first run in `data/ai-key-secret`. Back up or set the secret along with `data/`, or saved keys cannot be read after a restore.
- Cloud calls go through `POST /api/ai/chat`, which needs a signed-in account and uses the saved key. Cloud answers arrive all at once, so the activity log shows the finished reply instead of streaming it.
- A custom endpoint is called by the server, so it can reach addresses the server can reach (for example a model on the same network). Addresses that are not `http(s)` or that point at cloud metadata services are refused. In Docker, `localhost` means the container; use `host.docker.internal` for a model running on the host.

### Errors

Settings and AI actions report plain messages: a rejected key, a rate limit (with the wait time when the provider gives one), a model that was not found, a provider outage, or no answer within two minutes.

### Correspondence and meet-and-confer log

**Discovery & court → Correspondence and conferences** logs letters, emails, calls and conferences with opposing counsel: the date, how, with whom, the topic, what was said, the discovery requests it concerns, and the letter itself if it's an exhibit. An **agreed extension** moves the response date of each request ticked, and a **follow-up date** is flagged once it passes. **Make conference certificate** drafts a captioned certificate of good-faith conference from the entries, for all of them or for one request, ready to attach to a motion to compel.

### Settlement

**Case → Settlement** logs offers and counteroffers with their dates and terms, and shows the gap between the last offer from each side. **Draft demand letter** builds a confidential settlement letter from the case: the chronology facts (denied ones left out), liability claim by claim from the proof chart with the proof behind each element, the damages schedule, and your demand with a deadline. **Draft mediation statement** builds a confidential statement for the mediator with the strengths of each claim, the risks (disputed and unproven elements, with what would close them), damages and the settlement history.

### Jury instructions and verdict form

**Motions & trial → Jury instructions** drafts a captioned request to charge for each claim, listing its elements from the case board (a claim with no elements gets a slot and a drafting note), with a slot for the pattern-instruction citation and Given / Refused / Modified lines. **Motions & trial → Verdict form** drafts a question per claim and a damages line for each category in the damages table. The latest of each goes into the printable binder.

### Time and costs

**Case → Time and costs** logs attorney time (date, who, hours, rate, the work done) and case costs (filing fees, service, transcripts, copies and so on, each with its receipt as an exhibit). It shows the totals, downloads them as a CSV, and drafts a captioned **schedule of attorney's fees and costs** for a fee petition or a **bill of costs**. **Include costs in damages** puts the costs total in the damages table as one line, which follows the costs as you add more; use it only when the claim allows recovering them.

## Email reminders

**File → Email reminders** turns on a daily email to your account's address: responses that are overdue, what's due in the next 1, 3, 7, 14 or 30 days, and requests for admission close to being deemed admitted. It's only sent on days something is due, and it reads the cloud copy of the case, so **Save to cloud** after changes. **Save and send a test** sends one straight away. The server needs `SMTP_URL` set (see docs/DEVELOPMENT.md).

## Security

**Settings → Security** in the top bar (accounts only):
- **Two-factor sign-in:** set it up with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and the like) by entering the key it shows, then a code. You get 10 one-time **recovery codes** for when you lose your phone; save them somewhere safe. Turning it off, or making new recovery codes, asks for your password.
- **Signed in:** the browsers signed in to your account, and **Sign out everywhere else**.
- **Recent sign-ins:** successful and failed sign-ins, with the browser and address.

An administrator can require two-factor sign-in for every account on the Admin page. A server can also encrypt saved cases at rest (`CASE_ENCRYPTION`, see docs/DEVELOPMENT.md).


## Experts

**Case → Experts** keeps a record for each expert on both sides: field, CV, report, opinions, what they relied on, and fees.

- **Disclosure dates:** enter the dates from the scheduling order (ours, theirs, rebuttal). They show in Deadlines, marked done when every expert on that side is disclosed.
- **Opinions and the case board:** pick the claim elements each opinion goes to, then **Link opinions on the case board**. Our experts' opinions prove those elements; theirs contradict them.
- **Prep card:** prints an expert's opinions, reliance and fees, any deposition transcripts where they're the witness, and other pages in the case file that name them, with questions to think about.
- **Missing:** no field, report, opinions or CV, or not disclosed after the deadline.
- The chat agent can read expert reports and record them.

## Privacy & network

The **Online / Offline** badge at the top opens **Privacy & network**.

- **Connections this session:** every outside host SuperSuit talked to, why (AI, case law, public records, web capture, page libraries), how many requests, and how much was sent and received. Requests to this computer and your local network are listed separately.
- **Offline mode:** SuperSuit connects only to this computer and your local network. A local AI model keeps working, including LM Studio on another PC on your network. Cloud AI, case law search, public records, docket watch, web capture and judge research are switched off, and anything that tries to go out is blocked and listed. The setting is remembered when SuperSuit restarts.
- Only someone at the computer SuperSuit runs on, or an admin, can change it.
- The PDF, Word and zip readers load from the internet when the page opens. In offline mode they still load from your browser's cache if you've opened SuperSuit before.

## Their production

**Evidence → Their production** tracks the documents the other side produces for our requests for production:
- Upload their documents as exhibits, then **log the production**: the date received, a name, and which exhibits it held. Bates numbers ("JONES000001") are read from the pages, and files named for a request ("RFP 3 - invoices.pdf", "Request Nos. 4-6") are linked to it. You can link or unlink documents for each request by hand.
- Each of our requests shows their response, the documents received with their Bates ranges, and a flag when it needs follow-up: no response past the due date, an objection with nothing produced, a response saying "produced" with nothing received, or an objection with only some documents produced.
- **Draft deficiency letter** writes a meet-and-confer letter covering the flagged requests and logs it in **Discovery & court → Correspondence and conferences**, so the conference certificate for a motion to compel can cite it.

## Discovery deficiencies

**Discovery & court → Discovery deficiencies** lists the other side's response to each of your interrogatories, requests for production and requests for admission, rated **Complete**, **Incomplete**, **Evasive**, **Objections only** or **No response**:
- The rating starts from the response's wording: only objections, a promise to supplement, "lacks knowledge" on an admission without saying a reasonable inquiry was made, or no response past the due date. Requests not yet due aren't flagged.
- **Suggest ratings with AI** asks the AI to rate each one you haven't rated (one subagent per response, in the shared pool). Its ratings wait for you to **Accept** or **Dismiss**. You can always change a rating and add a note on what's missing.
- **Draft letter** writes a meet-and-confer letter quoting each deficient request and response and saying what's wrong, and logs it in **Correspondence and conferences**.
- **Draft motion to compel** writes the motion: the deficiencies by request, your logged conferences, and Exhibit A quoting each request and response word for word. Federal and Georgia cases cite the rule that an evasive or incomplete answer counts as no answer.

## Import messages

**Evidence → Import messages** (or drop the file on the documents) reads the exports phones and social media give you:
- **WhatsApp:** "Export chat" (the `.txt`, or the `.zip` with media).
- **Android text messages:** the `.xml` from the SMS Backup & Restore app, MMS pictures included.
- **Facebook Messenger and Instagram:** the `message_1.json` files from "Download your information" (choose JSON).
- **iPhone:** a CSV export from a tool such as iMazing.

Pick the conversations, and optionally a date range and whose messages to keep. Each conversation becomes one exhibit with a page per day; every message is numbered, so you can cite one as `#[Exhibit 4, msg 12]`. Pictures sent in the chat follow the day's page as their own pages. The export file is kept as the original, so it can be produced and its SHA-256 checked. The agent and case search read the messages like any other exhibit text.

## Capture a web page

**Evidence → Capture a web page** saves online evidence before it's deleted or changed. The server fetches the page itself and adds one exhibit with:
- a full-page screenshot and PDF (when the server has Chromium; see docs/DEVELOPMENT.md);
- the page's HTML, and a WARC file (the web-archiving standard) of the exchange, redirects included;
- a record of the requested and final address, the time from the server's clock (UTC), the site's IP address, the HTTP status and response headers, and the SHA-256 of every file.

Tick **Also ask the Internet Archive to save a copy** for an independent record; its link is kept with the capture. **Verify** on the exhibit downloads each file again and checks it still matches its SHA-256.

The dialog also has a **Capture in SuperSuit** bookmarklet: drag it to your bookmarks bar, and clicking it on a page opens this dialog with that page's address. The server can only fetch public pages: for a page you need to be signed in to see, save it as a PDF from your browser and upload it. Addresses on the server's own machine or a private network are refused.

**Evidence → Custody and authentication** shows an exhibit's chain of custody, built from what SuperSuit records: when each original file came in and its SHA-256 checksum, the web capture or message import it came from, forensic checks, and each production with its Bates range.
- **Check checksums** downloads each stored file again and recomputes its checksum. Each check goes in the log, and a file that changed is flagged.
- **Custody report** (one exhibit or all) drafts a captioned report with a table of that history.
- **Draft declaration** drafts a declaration to authenticate the exhibit, filled in from its records: a records custodian declaration for business records, a certification of electronic records (web pages, files and device data, identified by checksum), or a personal-knowledge declaration for photos and messages you took or received. The rules cited follow the case's court; complete the bracketed parts and check them before signing.

## Citation check

**Check citations** in the document editor checks every case citation against CourtListener's database of published opinions:
- **Found:** shows the real case name and year, with a link to the opinion.
- **Not found:** no case has that citation. It may be a typo, or made up (AI tools invent citations).
- **Check the name or year:** the citation is real but points to a different case, or the year in the draft is wrong.
- **Statutes:** O.C.G.A. sections are checked against the title list and named when they're in the law library; U.S.C. sections get a link to read the text.

**Prepare for filing**, next to Print / Save PDF in the document editor, turns a draft into a filing. It checks for the caption with the case number, a signature block, a certificate of service and, for a motion, a proposed order. It ticks the exhibits the document cites (you can add others), then builds one PDF: the document, a cover sheet before each exhibit, a bookmark for each part, page numbers on every page, and PDF/A metadata. Exhibits use their original PDF or picture, with any OCR text kept searchable. If the file would be over the size limit (10 MB by default, saved per case), it's split at exhibit boundaries into a zip of parts. A checklist lists what only you can confirm: the caption against the docket, the deadline, the filing fee and your court's e-filing rules. It needs Chromium on the server (see docs/DEVELOPMENT.md). The PDF/A output hasn't been checked with a PDF/A validator, so if your court rejects it, untick PDF/A.

**E-file**, beside Prepare for filing, walks through filing: build the filing PDF, file it on the court's e-filing site (it lists the sites it knows for your state, such as PeachCourt and eFileGA in Georgia, and keeps the address you enter for the case), then attach the file-stamped copy the court sends back. The copy's stamp is read (the filed date, case number, envelope or transaction number), you check it and press **Save the filing**: the copy is kept as an original with its checksum, the document shows "Filed" with the date in your list, and an empty case number is filled in. A scanned copy has no text to read, so you type what the stamp shows. Courts' filing systems only connect directly to certified filing service providers, so SuperSuit opens the court's own site rather than filing for you; a certified provider can be added later as an integration (docs/DEVELOPMENT.md). The agent can say what's been filed (`get_filings`) but can't file.

**Print / Save PDF** checks first and asks before exporting a document with a citation that wasn't found or doesn't match. In Agent mode, the agent checks the citations in anything it writes. The server needs `COURTLISTENER_TOKEN` (see docs/DEVELOPMENT.md); without it, case citations are listed as not checked.

## Free Law Project tools

When the server runs them (see docs/DEVELOPMENT.md), the Evidence menu has:
- **Check for bad redactions:** checks every PDF original in the case for text still hidden under a black box, which anyone can copy out. Useful before producing a PDF someone else redacted, and on what the other side produces. It lists each page and the hidden text. SuperSuit's own Redact tool isn't affected: it removes the text when producing.
- **Find legal citations:** lists every case, statute and article the case documents cite, with the pages that cite each one and a link to search CourtListener for it.

Uploading a Word 97-2003 (`.doc`), WordPerfect (`.wpd`) or `.rtf` file also reads its text properly when the server has Doctor.

## Phone apps

The **Phone apps** button on the toolbar (when signed in) hands out SuperSuit's own small apps for your phone. Pick one, scan its QR code with the phone's camera, and it opens; there is no app store and no extra account. Each app keeps what you capture on the phone until it can reach your computer, so it works with no signal, and sends it when you're back in range.

What a phone sends waits in the phone inbox. Nothing goes into the case until you accept it there, and accepting puts it where it belongs: a scan becomes an exhibit, a receipt a payment with its photo, a drive a line in the vehicle log.

| App | What it's for |
|---|---|
| Scanner | Photograph papers into one clean PDF per document. Quick scan finds the page in the camera view and takes each picture for you. |
| Share to SuperSuit | Send screenshots, photos, PDFs, links and text from any app with the phone's Share button. |
| Testify | Jot down what happened while you remember it (see [Testify](#testify)). |
| Recorder | Record audio or video as it happens; the file is fingerprinted when you stop, so it can be shown unchanged. |
| Quick log | One tap records something that keeps happening (no heat, a missed exchange, noise) with the time. |
| Mail and service | Log papers that came or that you sent, with a photo of the envelope or receipt. |
| Receipts, Mileage, Work hours | The everyday records money claims turn on. |
| Recovery diary, Care visits | After an injury: how each day went, and each appointment. |
| Exchange log | Each parenting-time exchange: on time, late or a no-show. |
| Walkthrough, Repairs, Home inventory | A rental's condition room by room, a repair problem and each visit after, and what you own. |
| Farm log, Stand board | Field work as you do it, and the farm stand's public screen and sales. |
| Call notes | Right after a call: who, when, what was said and what they promised. |
| Witness statement | A one-time link for a witness to answer your questions in their own words. |
| Phone sweep | Send the photos and texts from the case's dates; the AI sifts them and suggests what matters. |
| Case card, Court day | The case's details, and one hearing with its exhibits and outline, kept on the phone for no signal. |
| Check, Answers | In a spare minute: confirm what the readers filled in, and answer what the AI asked instead of guessing. |

**One link for all of them.** Phone apps home is a single link that lists every app you've turned on, with reminders for the dates coming up.

A phone link is a secret address: anyone who has it can send to your inbox until you turn it off, which you can do from the same window.

## Testify

**Testify** (on the toolbar) is the one notebook and journal for a matter. Jot what happened, what someone said, an idea or a to-do, with #tags and photos or files attached. Each note is time-stamped and fingerprinted when written, and an edit keeps the earlier version, so a note's history shows.

- **A record of something that happened:** open **When, where, who was there** under the note and fill in what applies. It suits disputes that keep going, such as custody, a landlord or a workplace.
- **Find it again:** search by words, a place or a person, pick a #tag or a day, or set **From** and **To** dates.
- **Print the log** gives a printable table of the notes shown, oldest first, with when each was written, its fingerprint and its edits.
- **Make it a fact** turns a note into a chronology fact (with where and who), citing its attachments. **Add to My statements** keeps it as your own words.
- **From your phone:** Testify is one of the [phone apps](#phone-apps), and the phone upload page's **Write a journal entry** saves a note here.
- The agent can search the notes (by words, tag, dates or person), add one you describe, and send notes to the chronology. Notes from a Memos server can be brought in.

The incident journal used to be its own window. Its entries are Testify notes now: a case saved with journal entries gets them moved over the first time it is opened, each with the same words, time, place, people and attachments, its old number (J3) beside the new one, and the fingerprint it had kept on the printed log.

## Records

**Records** (on the toolbar) keeps the papers the rest of life runs on, for a home, a farm or a small business. **Records overview** shows every area on one screen with what needs a look: missing proof, renewals due, unpaid, unsigned. Among them: a home inventory, important papers, insurance policies, loans, dates and renewals, sales and expenses, equipment, payroll, contracts and farm logs.

They are ordinary records until you need them. Any of them can be used as evidence in a case, with the page that proves it.

### A records matter

A matter does not have to be a lawsuit. Set its type to **Personal**, **Business** or **Farm** and the screen speaks in those words: documents are "Document 3", not "Exhibit 3", the court tools step out of the way (**Show the court tools anyway** brings them back), and what you export says Document too. Nothing stored changes, so the same matter can become a case later.

### Start with your papers

Drop in a pile of papers, or scan them from your phone. On a records matter SuperSuit sorts the pile: what a reader can fill in (a pay stub, a bill, a lease), what looks like a court paper, photos, and the rest. With a model connected, **Name and read these with AI** gives each paper a short title and, for a receipt or a bill, who was paid and the total. An amount or a name that is not printed on the page is dropped. You tick what to keep.

### The month and the year

- **Records → This month** is one page for a month: money paid out and in with the largest payments, sales, notes, what happened, service and repairs, the dates that fell in the month, and what is due next month. Step back and forward, copy it, or print it.
- **Records → This year** is the same for a year, month by month with a bar for each, the largest payments, service and the dates that came around. When the year before has records it sets the two side by side; a year still running is set against the same months of the year before.

Both add up what is kept. They give numbers, not advice.

### Paper behind the money

From **This year**, **See them** opens a list of the money lines that have no document behind them. For each one SuperSuit looks through the pages you already keep for one that prints the same amount and a nearby date or a word from the line, and offers it; **Link it** ties the page to the line. Look at the page first: the match is by what is printed, nothing more. A second list shows costs on the equipment log that never made it into Money, with **Add to Money**.

### Work your records

**Work your records** runs a set of checks in one go and writes a short brief, changing nothing: **Where my records stand**, **Close out the month**, **Get ready for tax time** and **Before I share my records**. In a month's first week the main screen offers to close out the month before; from January to April it offers last year's tax-time run. **Not now** puts an offer away.

## Channels

A channel plays your own records on a spare monitor or a TV, one card after another. Nothing on it is made up; every card comes from a record.

- **Case channel** (Motions & trial) and **Records channel** (Records) open in their own window: what's coming up, the story in order, an exhibit in the spotlight, the numbers. A card can be added to the case from the channel.
- **On a TV** gives a secret link any browser on your network opens with no sign-in. **Private room** is on by default there: no names, pictures or private exhibits.
- **Record a loop** saves the channel as a video.
- **Channel board** (Records) is for a screen anyone can see, such as a farm stand's counter or a waiting room: posts, prices and hours. A public channel is built from the board alone and never shows the rest of your records.

## Add photos from a phone

The **Phone upload** button on the toolbar (when signed in) shows a QR code. Scan it with your phone's camera to open a page where you can take a photo or pick photos, videos, recordings or PDFs; each one is added to the open case as evidence while the window on your computer is open. The phone needs no account: the link is the only key, works for 30 minutes, accepts only files (25 MB each, 40 at most) and ends when you close the window.

The QR code uses this computer's network address, even if you opened SuperSuit at `localhost`, so your phone must be on the same Wi-Fi. The server must also accept connections from other devices. If it doesn't yet, the dialog says so and shows **Let my phone connect**: press it and SuperSuit also listens on this computer's network address, with no restart, and remembers that next time (**Turn off** in the same dialog stops it). Devices on your network then see SuperSuit's sign-in page, and only the upload link works without signing in. You can also start the server with `HOST=0.0.0.0` (Docker already does), or set `PUBLIC_URL` to the address your phone should use.

**Installing Testify on your phone needs https, and SuperSuit brings its own.** Phones only install a web app, and open it with no signal, from an https address they trust. SuperSuit makes its own small certificate on your computer (kept in `data/phone-cert`) and also serves the phone link over https on the next port (`PORT + 1`, or `PHONE_HTTPS_PORT`). The first time you open the Testify link, the phone page shows **Download the certificate** and the steps to trust it once (Android: Settings → search "CA certificate"; iPhone: install the profile, then turn it on under General → About → Certificate Trust Settings). After that the page moves to https by itself, carrying any notes still waiting, and you get a real **Install**. The certificate can only vouch for home and office network addresses (10.x, 172.16–31.x, 192.168.x, 100.64.x and this computer), so it can't be used to impersonate other sites; check the fingerprint on the phone page matches the one in the computer's Phone link window. `PHONE_HTTPS=0` turns this off.

If you'd rather not install a certificate, use **Testify → Phone link → Use an https address** instead. The easiest way is Tailscale on the computer and the phone: `tailscale serve --bg <port>` gives an `https://….ts.net` address. Paste that address in, and the Testify link and phone upload both use it. On a plain `http://192.168…` address with neither, you get a home-screen shortcut: notes you save are still kept on the phone until they're sent, but the page won't open with no signal.

## Service of papers

**Deadlines → Service of papers** records who was served with each paper, how (personal delivery, left with a resident, mail, certified mail, e-service, publication, waiver), by whom, when and where. Attach the return of service or affidavit as an exhibit.

- **Missing:** the window lists parties named in the caption with no recorded service of the complaint, papers with no service date (so their deadlines can't be counted), and served complaints with no return attached.
- **Deadlines:** recording service on you of their discovery dates the undated requests of that kind, so the deadline engine counts from that day, including any extra days for mail. Service of the complaint on you sets when your answer is due.
- **Proof of service** prints a proof filled in from the record. Many courts require their own form, and the rules say who may serve papers: check before you file.
- The chat agent can read returns and certificates of service in your documents and record them.

## Subpoenas

**Deadlines → Subpoenas** tracks subpoenas for records or testimony from people outside the case: a bank, a phone company, an employer, a witness.

- **Draft** fills in a subpoena from the record (caption, who it's for, the documents, where and when). Courts have their own forms and rules on who may issue one, notice to the other parties, fees and the recipient's rights: copy it onto your court's form and check those rules first.
- **Record service** adds it to Service of papers. **Log notice to parties** adds the notice to the correspondence log.
- **Add produced records** files what comes back as exhibits tagged with the subpoena, such as `Subpoena SP1`, so it's easy to find and cite.
- Each subpoena shows where it stands: not served, served, overdue, objections received, produced or closed.
- The chat agent can list them and draft new ones for you to review.

## Plugins

**Case → Plugins** lists the installed plugins, what each one adds (agent tools, jurisdictions, document templates) and what it can reach (the case, your AI model, the internet).

- A new plugin starts turned off. Tick **Turned on**, then reload SuperSuit.
- Turning a plugin off, or removing it, keeps anything it added to your cases.
- Installing, turning on and removing are done on the computer SuperSuit runs on, or by an admin. Install from a folder, or from the web address of a plugin's `plugin.json`.
- Plugins run inside SuperSuit with the same access as its own features, so only use plugins from people you trust.

To write one, see docs/PLUGINS.md. `plugins/example-word-count` is a small example to copy.
## Import from other tools

**Evidence → Import from other tools** brings in what you already have. Nothing changes until you press Add, and anything already in the case starts unticked.

- **A docket:** save the docket page from PACER or your court's portal (File → Save page as, .html), or copy the docket text into a .txt file, one dated entry per line. Each entry goes to the docket list and the clerk calendar. Imported entries count as already reviewed, so the docket watch doesn't flag them as new.
- **A CSV export:** contacts go to People, events to the chronology, and a document index (file name, date, description) to the chronology as "Document: …" entries. SuperSuit works out which kind it is from the column names.
- **A folder:** every file becomes an exhibit, tagged with the folders it was in (Medical/Bills/x.pdf gets #Medical and #Bills). Files that match one already in the case by SHA-256 start unticked, and a file that appears twice in the folder is added once.

The chat agent can import docket text or a CSV you paste into the chat: it shows what's new first, and adds it when you say so.

## Appeal

**Motions & trial → Appeal** helps organize an appeal after judgment. Appellate courts have their own rules and deadlines; check them, as this is a tool for organizing, not legal advice.

- **Notice of appeal:** enter the date the judgment was entered. The deadline is counted under your court's rule, moved off weekends and court holidays, and shown in Deadlines. Where the period was entered from memory the steps say so; motions after judgment can change it.
- **Record on appeal:** pick the filings, orders, exhibits and transcripts the appeal relies on, and the pages of each. They're numbered R. 1, R. 2 … in order, with an index by tab. **Print the record** gives the index and every page with its R. number.
- **Record citations:** write `#[R. 12]` anywhere in the case and it opens that page, the way exhibit citations do.
- **Brief:** write each section (statement of the case, issues, facts, standard of review, argument, conclusion). It counts words against the court's limit where one is on record, flags citations past the end of the record and facts with no record citation, and prints with a certificate of compliance.
- The chat agent can read the appeal and add documents to the record.

## Search a phone

**Evidence → Search a phone** reads a phone on the computer SuperSuit runs on and finds the texts and photos about your case. Nothing on the phone is changed, and nothing is added to the case until you tick it.

- **iPhone:** back the phone up to this computer first (the **Apple Devices** app on Windows, **Finder** on a Mac), with **Encrypt local backup** unticked. SuperSuit reads the backup: texts and iMessages with their attachments, contact names, and the camera roll. Encrypted backups can't be read yet.
- **Android:** turn on **USB debugging** (Settings → About phone → tap Build number seven times, then Developer options), install Google's free **SDK Platform-Tools** for `adb`, plug the phone in and tap **Allow**. SuperSuit reads photos, screenshots, videos and downloads. If Android won't let it read the texts, export them with **SMS Backup & Restore** and use **Import messages**.

Then:
1. **What to search:** the dates start from your chronology (45 days either side). Conversations with the case's people (their names, a/k/a names and phone numbers) or that mention the case are ticked; tick **Show every conversation** to add others. Add your own search words if you like.
2. **Subagents search** in the shared pool (the **Subagents** panel shows them): one for each batch of 60 messages, and one for every 4 photos. Photos need an AI model that can see images; they're shrunk on your computer first. Videos, recordings and PDFs in the date range are listed for you to open yourself.
3. **Tick what to keep.** Each suggestion says why it matters. Strong ones start ticked. **Add** makes each message run an exhibit (one page per day, every message numbered) and each photo its own exhibit. The original file and its SHA-256 are kept, and the custody report says which phone and file it came from.

The chat agent can open it too ("Search my phone"), and with your say-so add the suggestions marked strong.

## Checking photos and videos

Open a photo exhibit in the page viewer and press the magnifier (**Check photo**). SuperSuit reads the photo's full metadata from the original file (or what was read when it was uploaded, if the original wasn't kept) and lists:

- **Warnings:** the date taken and the date last saved disagree; the file was saved by editing software such as Photoshop, Lightroom or Snapseed; or the camera and date were stripped, as messaging and social media apps do.
- **Error level analysis:** the photo re-saved as a JPEG and compared with itself. Areas edited after the last save often show brighter. It's a screening aid, not proof: edges, text and photos saved many times also show bright.
- **Reverse image search** links to Google Lens, Bing, TinEye and Yandex. Nothing is uploaded unless you add the image on those sites yourself.
- **All metadata** as a table, and the file's SHA-256 checksum.

**Save findings to the exhibit** keeps the warnings, the analysis and the tool versions on the exhibit, so you can show what was checked and when.

For a video exhibit, play or seek to a moment and press **Capture frame**: the still is added as a new page of the exhibit, captioned "Frame at 1:05 of clip.mp4", so you can cite it like any other page.

## Clip a recording

Open an audio or video exhibit in the page viewer and use the **Clip** row under the player: type the start and end (or press **Here** at the moment the player is on), keep **Captions** ticked to draw the transcript's lines over it, and press **Make clip**. The recording plays through once, silently, while the clip is recorded. The clip is added as a new exhibit, with the captions as its transcript and a **certificate of excerpt** saved on it naming the source file, both checksums and the start and end times; download the clip, the certificate and the captions (.srt) from the same row. The clip shows the source exhibit and its running time in the corner, so it can be checked against the original, which is kept unchanged. The agent can do the same with `clip_recording`.
## Visual exhibits

**Case → Visual exhibits** turns your chronology into demonstrative slides. Tick the events to show: each becomes a slide with its date, what happened and the page it cites, with a timeline across the top marking where it falls. **Add a comparison** puts two cited pages side by side. Step through the preview or press **Play**, then **Download PDF** (one landscape page per slide, to file or hand up) or **Download video** (each slide animates in for about 3 seconds, to play at a hearing). The agent can make one too: ask it to "make a visual exhibit".

A demonstrative only illustrates evidence already in the record; the court decides whether you may show it.

## Map

**Case → Map** shows the chronology facts that have a place and the photos and videos with GPS in their metadata on an OpenStreetMap map, numbered in date order and joined by a dotted line. A fact's place is its own **Location** (coordinates or a pasted Google Maps link, set when editing it) or, failing that, the GPS of the photo it cites. Nothing is looked up online except the map tiles; addresses aren't turned into places.

- **The list** beside the map is the same points in order; click one to go to its pin. A pin's popup opens the photo or video, or shows the fact in the chronology.
- **The slider** shows the case up to a date (later pins fade), and **Play** steps through it.
- **Measure:** click two pins for the straight-line distance, a rough driving and walking time, and how far apart in time they were.
- **Doesn't match** lists photos taken more than 1 km from the Location of the fact citing them, or more than 36 hours from its date.

## Hearing prep

**Motions & trial → Hearing prep** builds cards for a hearing on your court calendar.

- Pick the hearing and, if it's about a motion you drafted, the motion.
- **Build cards** makes three cards: your argument (a headline, the points with citations, and what you're asking the judge for), the questions the judge is likely to ask with short answers, and the exhibits to have ready.
- Every citation must point to a real page in your case; any that don't are removed and counted. The cards are saved with the case.
- **Print** prints the cards to take to court.
## Step-by-step help

**Case → Step-by-step help** (or the **Step by step** row in What's next) walks you through a common situation one step at a time, using what's already in your case. The first one is **They asked for a protective order; I want to compel production**:

1. Add their motion for a protective order to the case.
2. Note when it was served on you; the response date is counted from it (30 days in Georgia under Uniform Superior Court Rule 6.2; check your court's rules).
3. Mark which of your requests they refused and why (Deficiencies).
4. Confer with the other side and log it (good-faith letter or a conference).
5. Draft a response to their motion together with a motion to compel (Motion builder → "Response to Motion for Protective Order and Motion to Compel"). It reads their motion and answers each reason they give.
6. Make the certificate of conference.
7. Attach the requests, their responses and your letters as exhibits.
8. File and serve it, and log the service.

Each step is ticked once the case shows it's done, and has buttons for the tools it needs plus **Ask the chat to help**, which hands that step to the chat agent. You can also just ask the chat, for example "walk me through answering their protective order motion". This is general information about how the process usually works, not legal advice; check your court's rules or ask a lawyer about your own case.

## Court forms

**New document → Court forms (fillable PDFs)** keeps your court's own forms with the case: civil cover sheets, summonses, financial affidavits, fee waivers, notices of hearing. Get the form from your court's or state's official website; SuperSuit doesn't choose forms for you.

- **Add a form:** pick the PDF you downloaded, or paste the https:// link to it and press Download. SuperSuit records where it came from, the date and its SHA-256 fingerprint.
- **Fill:** fields whose names match the case details (parties, case number, court, county, your name, address, phone and email) are filled in from the case and say so. A plain "Date" field gets today's date. Everything else is marked **fill in**. Check boxes are never ticked for you.
- **Save draft** keeps what you typed with the case. **Save filled PDF** downloads the filled form; tick **Flatten** if your court wants forms that can't be edited.
- **Check for a newer version** downloads the form's link again. If the court's file changed, the form is marked **Newer version published**: download it again before filing.
- The chat agent can read a form's fields and save values into its draft. You save the PDF yourself.

Only PDFs with fillable fields can be filled. For a scanned or flat form, look for the court's fillable version.

## Motion builder

**Motions & trial → Motion builder** drafts a motion to compel, to dismiss, in limine, or for summary judgment from your case. Every fact in it cites a page in the case (citations that point at nothing are left out), and it may only cite the rules and statutes in your law library for that motion; any other law the AI writes is listed for you to check. The citation check runs on the draft, which opens in the editor. The agent can do the same with `draft_motion`. Always read and fix the draft before you file it.

## Your judge
## Jury selection

**Motions & trial → Jury selection** is a seat chart for voir dire.

- **Questions:** add your own, the standard set, or **Add from mock trial**, which turns what the AI jurors found weak and the gaps in your proof chart into questions.
- **Each seat** has a name, notes, an answer to each question, and a strike: yours, theirs or for cause, with the reason.
- **Warnings:** too many strikes, a strike with no reason, a vague reason such as "gut feeling", and any reason that mentions race, sex, religion or national origin. Striking a juror for those is unlawful (*Batson v. Kentucky*), and you may challenge the other side's strikes if they seem to follow them.
- **Download sheet** saves the chart as a spreadsheet (CSV).
- Set **Strikes each side** to the number your court allows (3 in federal civil cases).


**Motions & trial → Your judge** helps you learn how the judge on your case works.

- **How this judge has ruled:** pick a kind of motion (summary judgment, motion to compel, dismissal, sanctions and more) and search the judge's published opinions on CourtListener. Each shows whether the motion was granted, denied or granted in part, read from the opinion's text, with a count at the top. Open the opinion to confirm. Many state trial-court orders are never published, so few results doesn't mean the judge hasn't ruled.
- **Save** the useful ones to the case with their citation; **Copy citation** puts it on the clipboard.
- **Standing orders and courtroom rules:** searches for the judge's standing orders and courtroom procedures, and a place to keep them (a link, an uploaded copy, and what each requires), plus your own notes on the courtroom.
- **Summarize with AI** explains how the judge has ruled, citing only the rulings you saved, and points out what the standing orders require.

Searching needs the server's `COURTLISTENER_TOKEN`, the same as case-law search.

## Break down their brief

**Motions & trial → Break down their brief** reads the other side's motion or brief (upload it as a document first) and lists every claim it makes:
- **Claims of fact** are each checked against your record by a subagent, which looks through the exhibits, discovery, the complaint and the answer. Each shows **Supported**, **Contradicted by the record** or **Not in the record**, with the page it was checked against and that page's words. A quote that isn't word for word on a page the subagent read is never used.
- **Claims of law** go through the citation check: **Citation problem** (a case not found, or the name or year doesn't match), **No authority cited**, or **Citations check out** (still read them: a real case can be cited for something it doesn't say).
- **Copy response outline** gives you a starting outline: their facts the record contradicts, their facts with no support, their law with problems, and what to concede or distinguish.

Breakdowns are saved with the case. In Agent mode, **Break down their brief** does the same and gives you the outline in the chat.

## Mock trial

The **Mock trial** button on the toolbar lets you practise trying the case against an AI jury, an AI judge and AI opposing counsel, all working only from the case file. It's practice, not a prediction: the results show what to strengthen, not how a real jury will decide.

- **Jury box.** 6, 8 or 12 jurors, each with an age, an occupation, some life experience and three attitudes: trust in companies and institutions, their view of lawsuits, and how much proof they need. Click a juror to edit them, or **New panel** for a fresh mix. There are deliberately no fields for race, religion or other protected traits. Choose a unanimous or majority verdict.
- **Full trial.** The whole trial in order, with the AI as the judge, both lawyers and the witnesses:
  1. **Jury selection:** a larger pool is called; each side strikes up to two jurors with a reason (never race, sex, religion or national origin), and the first ones left are seated.
  2. **Preliminary instructions** from the judge.
  3. **Opening statements**, plaintiff first.
  4. **The plaintiff's case:** each witness they call, on direct and then cross (and with **Thorough**, redirect and recross), with objections, rulings, and exhibits offered through the witness. The judge admits or excludes each one, using its custody record and the foundation laid.
  5. **Motion for directed verdict:** a claim with no evidence on an element is taken from the jury and fails.
  6. **The defendant's case**, the same way.
  7. **Closing arguments**, then the **charge** to the jury, then **deliberation and the verdict**. Each seat shows the juror's vote as it comes in. The result gives the verdict on each claim, each juror's reasons, and a debrief: weak points jurors named, gaps in the proof chart, what persuaded them, and the jurors who changed their mind or were unsure. Jurors run as many at once as **AI settings → Agent limits** allows.

  Before you start, choose who each side calls (the parties are called by their own side by default), and write your own opening and closing if you like; left empty, the AI gives them. Tick **Pause after each stage** to read along and press **Continue** at each step. **Stop** halts it, and **Resume** carries on from the stage it stopped in. **Thorough** (on by default) has the lawyers question each witness until they've covered everything that matters and argue from the whole case file; there's no limit on AI calls, so it suits a model on your own computer, and the count shows as it runs. Untick it for a quicker trial.
  Under **Who argues your side**, choose **You** to practise being the attorney yourself. The AI still plays the judge, the other side's lawyer, the witnesses and the jury, but at each of your turns the trial waits for you: strike jurors (with a reason for each), give your opening and closing, question your witnesses and cross-examine theirs, offer exhibits, and press **Object** when their lawyer asks something improper. When the other side examines, press **Next question** to hear each one. If you're the defendant, you also decide whether to move for a directed verdict when the plaintiff rests.
- **Past runs.** The last 10 runs are kept with the case, with their transcripts, verdicts and debriefs, so you can compare them as the case improves.

## Find contradictions

**Evidence → Find contradictions** sets their statements against each other and against the evidence, for impeachment. Their statements are their answers to your discovery, the facts they denied or admitted, their answer, and deposition transcripts; the evidence is every exhibit page and the rest of the chronology. The AI compares them in batches (so a big case still compares every page with everything they said), and a finding is kept only if both citations exist in the case and both quotes appear there word for word; the dialog says how many it left out. Each finding shows both statements side by side with their citations (click an exhibit citation to go to it) and why they conflict:

- **Put on case board** adds both as cards linked **contradicts**, with the reason and the cited page (a request for admission or a page of their answer goes on as a note with its quote).
- **Add to deposition outline** picks a person; **Draft outline** under Depositions then asks about it: "You said … (Our Interrogatory 4). Exhibit 1, Pg 1 says …. Which is true?"
- **Dismiss** drops one that isn't a real conflict.

The agent can do the same (**Find contradictions** under its skills), using a subagent per witness or topic on a big case, and its findings go through the same word-for-word check.

## Privilege check

**Evidence → Privilege check** flags exhibits that may be privileged or work product: privilege wording in the text ("attorney-client", "privileged", "work product", "legal advice", "in anticipation of litigation"), and anyone listed as **Counsel** under People, in the text or as an email's sender or recipient. "Draft" and "do not forward" count only alongside another reason. For each flag, **Withhold** it (slip sheet and privilege log), **Redact** the part that's privileged in the page viewer, or mark it **Not privileged**. A cleared flag comes back if new reasons turn up.

**Produce evidence** runs the same check before downloading and stops on anything not yet reviewed, with **Review them** or **Produce anyway**. The agent's productions list unreviewed flags in their summary.

## Several cases

**File → My cases** lists every case on your account. **Create and open** starts a new, empty case; **Open** switches to another one (the page reloads into it). Each case has its own cloud copy, saved versions, people with access, read-only link and original files, and its own copy in this browser. When you have more than one case, a bar under the header names the open one.

- **Rename** a case, or leave the name blank to use the parties' names.
- **Archive** a case you're done with: it leaves the list and the reminder emails, and you can restore it. Your first case can't be archived.
- **Delete** an archived case to remove it from the server for good. Download a full backup first if you might need it.
- Reminder emails cover all your active cases. The MCP server still works on your first case.

## Working together

**File → People with access** lets you invite other accounts on this server to your case:
- **Editor:** can change and delete anything.
- **Contributor:** can add and edit, but a save that deletes anything (an exhibit, a chronology fact, a claim, a request…) is refused.
- **Viewer:** can look, but not save.

They open it from **File → Cases shared with me**. A banner shows whose case is open, their role, and who else has it open right now; **Back to my case** returns to their own. Each case keeps its own copy in the browser, so opening a shared case never touches your own.

Changes are shared through **Save to cloud**. While a shared case is open, SuperSuit checks every 30 seconds whether someone else has saved:

- **Nothing unsaved on your side:** their copy loads by itself, with a note saying who saved and what changed.
- **You have unsaved changes:** the banner shows who saved, with **Merge their changes**. Merging keeps what you changed and what they changed. Where you both changed the same thing, yours is kept and the note says where. Then **Save to cloud** to share the result.
- **Saving over a newer copy:** Save to cloud offers **Merge and save**, or **Save anyway**, which replaces their copy (it stays under **File → Cloud versions**).

Chronology facts have no id, so if you both edit the same fact, both versions are kept and you can delete one.

### Comments and @mentions

Each exhibit, chronology fact, claim and discovery request has a comment button. Comment on it, or on one page of an exhibit, and type `@` plus someone's email (or pick them from **Mention**) to ask them something. They see it under **Actions required**, and in their reminder email if they get one, until the thread is resolved. **File → Comments** lists every thread. Comments are saved with the case but aren't included in exports, productions or court documents. Files added to a shared case are stored with the case, under the owner's storage. **Recent changes** in People with access lists each save, who made it and what it added or removed.

## Languages

Pick **Español** in the language menu at the top right. The menus, buttons and guides switch to Spanish, and the chat answers in Spanish. Your choice is remembered on this computer.

- **Your case stays as you wrote it.** Facts, documents, names and quotes are never changed.
- **Papers for court stay in English**, the court's language. The New document menu says so when another language is on.
- **Translate a page (unofficial):** in the page viewer, press the translate button to see a page's text beside a translation. It's kept with the page and marked unofficial; the original is the record, so file and quote the original. If the page's text changes, the translation is marked out of date.
- The chat agent can do the same with `translate_page`.

Spanish is the first language. Others are added by writing a `modules/strings-<lang>.js` file like `strings-es.js` and adding the language to `I18n.LANGUAGES`.

## Lawyer consult packet

If you can afford an hour with a lawyer, **Case → Lawyer consult packet** helps you use it well. Write your questions (and reorder them), say what you hope to get out of the meeting, and tick the key exhibits. The packet puts your questions first, then the case details, claims, upcoming deadlines, open discovery problems, the key exhibits with the pages your chronology cites, and the chronology.

<img src="screenshots/consult-packet.png" alt="The consult packet: your questions first, the key exhibits ticked, and a preview of the packet" width="520">

**Print or save as PDF** opens it for printing; **Download zip with cited pages** adds those pages as images or text. The packet states facts and questions only; it gives no opinions. **Ask the agent to suggest questions** has the chat agent add questions, marked "suggested", for you to edit or remove.

## Deposition practice

**Evidence → Deposition practice** (or **Practice depo** on a person in People) lets you rehearse being deposed. Pick the person and who's asking: the other side's lawyer, or your own side preparing. The AI asks one question at a time, using what the case file says about the person; you type the answers, and can mark an objection (form, or an instruction not to answer for privilege).

<img src="screenshots/depo-practice.png" alt="Deposition practice: questions and your answers, with a review that flags an answer that conflicts with a receipt" width="520">

**End and review** goes through your answers and points out ones that conflict with the record (quoting the earlier statement and where it is), volunteer more than asked, state a guess as a fact, or don't answer the question. It's coaching on giving clear, truthful answers, not on what the facts should be.

Practice sessions are saved under past sessions and are never mixed with real deposition transcripts. The chat agent can open practice for a person or review a session.

## Exhibit foundations

**Motions and trial → Exhibit foundations** goes through each exhibit and shows what the evidence rules ask for before it can be admitted. It's general information about the rules, not legal advice; check your court's rules.

<img src="screenshots/foundations.png" alt="Exhibit foundations: what each exhibit still needs, who can lay it, and the questions to ask the witness" width="620">

- **Kind of exhibit:** guessed from the file (photo, recording, messages, email, web page, business record, public record, signed document, summary), and you can change it.
- **Witness:** someone in People who can say what it is. People named in the exhibit are listed first.
- **Authentication steps,** each with its rule (Federal Rules of Evidence, or Georgia's O.C.G.A. Title 24 for a Georgia court). Tick the ones you have. A fact the other side admitted ("the lease is genuine") counts.
- **How its words come in:** for messages, emails and records, choose whether they're the other side's own statements, a business record, and so on.
- **Questions to ask the witness,** filled in with the exhibit and witness. **Question sheet** puts them for every exhibit in your drafts, and **Draft a declaration** starts a records or authenticity declaration.

The list on the left shows how many things each exhibit still needs. The chat agent can do the same ("go through the exhibit foundations").

## Compare two documents

**Evidence → Compare two documents** shows what changed between two versions of a contract, lease, policy or draft.

![Two versions of a lease compared: each changed passage side by side, with a button to save it as a fact](screenshots/compare.png)

- Pick the older and newer document (and page ranges if you like). Line breaks and repeated page headers are ignored; you can also ignore capital letters and punctuation.
- Each change shows the words in both versions side by side, marked **changed**, **added**, **removed** or **moved**, with the page in each.
- **Save as a fact** puts a change in the chronology, citing both pages, for example: *Exhibit 1 says "$500" where Exhibit 2 says "$650". #[Exhibit 1, Pg 1] #[Exhibit 2, Pg 1]*
- No AI is needed. The chat agent can do the same with `compare_documents`.

## Install as an app

**File → Install as an app** puts SuperSuit on your home screen or in your apps, with its own window and shortcuts for **Testify note**, **Add photos** and **Deadlines**. The app's screens are kept on the device, so SuperSuit opens without a connection and shows the case it last loaded; changes save when you're back online.

**File → App notifications** turns on reminders on that device: deadlines 7, 3 and 1 days ahead, new docket entries, and subagent work finishing while SuperSuit is in the background. They come from the device itself; no push service is used.

Browsers only install a page or show notifications from a secure address: `localhost` on the computer running SuperSuit, or an `https` address. A phone reaching SuperSuit over the Wi-Fi address (`http://192.168…`) can still use it in the browser, but can't install it. Signing out removes the offline copy.

## Location history

**Evidence → Import location history** reads Google Takeout's Location History (`Records.json`, a Semantic Location History month, or the whole Takeout `.zip`), the Timeline export from Google Maps on the phone (Settings → Location → Timeline → Export), or a GPX or KML track.

<img src="screenshots/location-history.png" alt="Import location history: the visits in the dates chosen, each with a tick box" width="420">

- Pick the dates (the chronology's dates plus 45 days either side to start) and, if you like, a place name. The visits in those dates become one exhibit with a page per day, and the file is kept as the original with its fingerprint.
- Tick visits to add them to the chronology; each fact cites the page for its day, like `#[Exhibit 7, Pg 3]`.
- **Map** shows the places as small purple dots, and lists **Location history disagrees**: facts with a Location that the history puts somewhere else that day (or within an hour, if the fact has a time).
- The chat agent can list visits, check the chronology against them, and add visits as facts.

Location history shows where a phone reported being, not who was holding it. Check it against the other evidence before you rely on it.

## Speak instead of typing

- **Dictate:** click into any text box (the chat, a Testify note, a fact) and a microphone button appears at its corner. Press it, speak, and press it again; the words go where the cursor is. The audio is turned into text by the Whisper transcription service next to SuperSuit (see `docs/DEVELOPMENT.md`, Transcription), so it stays on your server and isn't kept. If that isn't set up, SuperSuit offers the browser's own speech recognition, and asks first, because most browsers send the audio to their maker.
- **Case → Tell your story:** say (or type) what happened in your own words, then **Split into facts**. The AI separates it into dated facts in your words, each checked against what you said; tick the ones to add to the chronology.
- **Read aloud:** the 🔊 under each chat reply, and the speaker button in the page viewer, read the text with a voice installed on your device. Press again to stop.
