// What the chat agent can do, as ready-made prompts: the "Agent skills" list in the chat (chips and the full list).
// Each skill names the agent tools it uses, so a test can check every action tool has a skill that shows it off.
// A prompt with a [bracketed part] needs a detail from the user: it goes into the chat box with that part selected.
// Pure data with no DOM code, so the browser (window.AgentSkills) and the tests share it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentSkills = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SKILLS = [
    // Review the case
    { id: "deadlines", group: "Review the case", label: "Check deadlines", tools: ["list_deadlines", "set_service"],
      description: "Lists every deadline with the rule behind it, records how their papers were served from the certificates of service, and says what is due first.",
      prompt: "Check our deadlines: list them, read the certificate of service on any of their discovery that has no service date or method recorded and record it, then tell me what is due first and the rule behind each date." },
    { id: "brief", group: "Review the case", label: "Break down their brief", tools: ["break_down_brief"],
      description: "Checks every claim in the other side's motion or brief against the record and the cited cases, and drafts a response outline.",
      prompt: "Break down their brief in [Discovery 1]: check every claim of fact against the record and every claim of law against its citations, then give me the response outline." },
    { id: "whats-next", group: "Review the case", label: "What's next?", tools: ["whats_next"],
      description: "Says what to do now and why, most pressing first: deadlines, discovery, the docket, follow-ups and gaps in the proof.",
      prompt: "What should I do next in this case? List the most pressing steps first, say why each matters, and which button does it." },
    { id: "depo-practice", group: "Review the case", label: "Deposition practice", tools: ["practice_deposition"],
      description: "Opens deposition practice for a person, or reviews a practice session's answers against the record.",
      prompt: "Review my latest practice deposition: what conflicts with the record, and which answers should be shorter or clearer?" },
    { id: "foundations", group: "Review the case", label: "Exhibit foundations", tools: ["exhibit_foundation"],
      description: "For each exhibit: who can authenticate it, the questions to ask, how its words come in, and what's missing before it can be admitted.",
      prompt: "Go through the exhibit foundations: for each exhibit, pick the kind and the witness who can lay it where it's clear from the case, then list what's still missing, most important first." },
    { id: "compare", group: "Review the case", label: "Compare two documents", tools: ["compare_documents"],
      description: "Finds what changed between two versions of a document, word by word, with the pages in each, and can save a change as a fact.",
      prompt: "Compare [older document] with [newer document], tell me what changed that matters to the case, and save those changes to the chronology." },
    { id: "translate", group: "Review the case", label: "Translate a page (unofficial)", tools: ["translate_page"],
      description: "Makes an unofficial translation of a document page, kept beside the original. The original stays the record.",
      prompt: "Translate [exhibit or document], page [n], into [language], as an unofficial translation."},
    { id: "explain", group: "Review the case", label: "Explain this", tools: ["explain_legal_text", "add_court_deadline"],
      description: "Explains an order, a rule or their motion in plain words, with what you must do and the deadline it sets, which it can put on the calendar.",
      prompt: "Explain this in plain words, tell me what I must do and by when, and add the deadline to the calendar: [paste the text, or name the document and page]" },
    { id: "analyze", group: "Review the case", label: "Analyze case", chip: true, tools: ["reanalyze_exhibit"],
      description: "Reviews every exhibit, re-analyzes thin or unclear ones, and sums up what the evidence shows and what's missing.",
      prompt: "Analyze the case: review every exhibit, re-analyze any whose description is missing, thin or unclear, focusing on what matters for our claims and defenses, then summarize what the evidence shows and what is still missing." },
    { id: "chronology", group: "Review the case", label: "Check the chronology", chip: true, tools: ["cite_exhibit_in_event"],
      description: "Checks each chronology event against the exhibits it cites, adds missing citations, and lists events without support.",
      prompt: "Check each event in the chronology against the exhibits it cites. Re-analyze an exhibit where it is unclear whether it supports the event, cite exhibits that support an event but aren't cited, then list any events that lack support." },
    { id: "service", group: "Review the case", label: "Check service", tools: ["list_service", "record_service"],
      description: "Records how each paper was served from the returns and certificates of service, dates the papers so their deadlines count, and lists what service is missing.",
      prompt: "Check service in this case: read any return of service, affidavit of service or certificate of service in the documents, record each one, then tell me which parties or papers still have no recorded service." },
    { id: "experts", group: "Review the case", label: "Read expert reports", tools: ["list_experts", "record_expert"],
      description: "Reads the expert reports and disclosures in your documents, records each expert's opinions, reliance and fees, and links each opinion to the claim elements it goes to.",
      prompt: "Find the expert reports and disclosures in the case. For each expert, record their side, field, report, opinions (linked to the claim elements each goes to), what they relied on and fees with record_expert. Then list what's missing and, for their experts, any earlier testimony in the case file." },
    { id: "protective-compel", group: "Discovery", label: "Answer a protective order motion", tools: ["step_by_step", "rate_deficiency", "draft_motion"],
      description: "Walks you through answering their motion for a protective order with a motion to compel, one step at a time, doing each step with you.",
      prompt: "They filed a motion for a protective order about discovery I asked for. Walk me through it with step_by_step (protective-order-compel): tell me where I am and the next step in plain words, then help me do it." },
    { id: "court-forms", group: "Review the case", label: "Fill a court form", tools: ["fill_court_form"],
      description: "Reads a court form you added (New document → Court forms), fills what it can from the case, and saves the rest you tell it into the draft.",
      prompt: "Open the court form I added most recently with fill_court_form, tell me which fields are still blank, and ask me for anything the case doesn't say." },
    { id: "subpoenas", group: "Review the case", label: "Plan subpoenas", tools: ["list_subpoenas", "add_subpoena"],
      description: "Looks for records only someone outside the case has (bank, phone, employer, medical) and drafts subpoenas for them for you to review.",
      prompt: "Read the case and list the records we need that only someone outside the case has. For each, draft a subpoena with add_subpoena naming the specific categories of documents and the date range, then list them. Don't add any we already have." },
    { id: "import", group: "Review the case", label: "Import a docket or export", tools: ["import_records"],
      description: "Reads docket entries or a CSV export (contacts, events, a document index) that you paste, shows what's new, and adds it when you say so.",
      prompt: "I'll paste my docket next. Show me which entries are new, then add them when I say so." },
    { id: "appeal", group: "Review the case", label: "Build the record on appeal", tools: ["get_appeal", "add_to_appeal_record"],
      description: "Puts the filings, orders, exhibits and transcripts the appeal relies on into the record on appeal, numbered R. 1, R. 2 …, and checks the brief's record citations.",
      prompt: "Read the case and add the documents an appeal from the judgment would rely on to the record on appeal with add_to_appeal_record (the complaint and answer, the orders, and the exhibits and transcript pages the key facts rest on). Then show the record's index and the notice of appeal deadline." },
    { id: "journal", group: "Review the case", label: "Incident journal", tools: ["list_journal", "add_journal_entry", "journal_to_chronology"],
      description: "Records what happened in your incident journal, time-stamped and fingerprinted, and turns entries into chronology facts that cite their photos and recordings.",
      prompt: "Go through my incident journal and add every entry that isn't in the chronology yet as a fact, then tell me which entries have no photo or recording attached." },
    { id: "events", group: "Review the case", label: "Add events from an exhibit", tools: ["add_timeline_event"],
      description: "Reads an exhibit and adds the dated events it shows to the chronology, citing the page.",
      prompt: "Read [Exhibit 1] and add the dated events it shows to the chronology, citing the exhibit page for each." },
    { id: "tag", group: "Review the case", label: "Tag documents", tools: ["tag_document"],
      description: "Reads the documents and tags them by what they are (lease, invoice, photo, correspondence…).",
      prompt: "Tag every document by what it is (for example lease, invoice, photo, correspondence, notice), reusing the case's existing tags where they fit." },
    { id: "look-through", group: "Review the case", label: "Look through the documents", tools: ["list_documents", "outline_document", "read_pages", "find_in_documents", "read_case_items"],
      description: "Lists the documents by title, skims the likely ones page by page and reads the pages that matter, like a person at a file cabinet. Works with any format.",
      prompt: "Look through the documents and find [what you're looking for]. Tell me which document and page it's on, and quote it." },
    { id: "ocr", group: "Review the case", label: "Read scanned pages", tools: ["read_scanned_pages"],
      description: "Runs OCR on scanned pages that have no text yet, so search and the agent can read them.",
      prompt: "Read the scanned pages in the case that don't have text yet (OCR), then tell me which documents had scans and anything hard to read." },
    { id: "hearing-prep", group: "Review the case", label: "Prepare for a hearing", tools: ["prepare_hearing"],
      description: "Builds argument, likely questions and exhibit cards for your next hearing, citing only what's in the case.",
      prompt: "Prepare me for my next hearing: build the argument card, the judge's likely questions with answers, and the exhibits to have ready, citing only pages in the case." },
    { id: "jury-selection", group: "Review the case", label: "Prepare jury selection", tools: ["jury_selection_status", "add_voir_dire_questions", "record_juror"],
      description: "Adds voir dire questions from the mock trial's weak points and checks your strikes for missing or unlawful reasons.",
      prompt: "Prepare jury selection: add the standard voir dire questions and ones from the mock trial's weak points, then check the seat chart's strikes and tell me any that need a better reason." },

    { id: "motion-builder", group: "Review the case", label: "Draft a motion", tools: ["draft_motion"],
      description: "Drafts a motion to compel, to dismiss, in limine or for summary judgment, citing only pages in the case and your law library.",
      prompt: "Draft a motion to compel from the case file, citing only pages in the case, and tell me anything I need to check." },

    { id: "clip-recording", group: "Review the case", label: "Clip a recording", tools: ["clip_recording"],
      description: "Clips part of an audio or video exhibit, with captions from its transcript, as a new exhibit with a certificate.",
      prompt: "Clip [Exhibit 7] from [1:05] to [1:35] with captions, and tell me the new exhibit." },

    // Discovery
    { id: "ingest", group: "Discovery", label: "Ingest a discovery document", tools: ["ingest_discovery_document"],
      description: "Runs Ingest on a discovery document; you review what it found before anything is added.",
      prompt: "Ingest [Discovery 1]." },
    { id: "missed", group: "Discovery", label: "Find missed discovery requests", tools: ["add_discovery_request"],
      description: "Checks each discovery document for numbered requests Ingest missed and adds them in their numbered place.",
      prompt: "Check every discovery document for interrogatories, requests for production and requests for admission that weren't ingested, and add the missing ones word for word in their numbered place." },
    { id: "their-responses", group: "Discovery", label: "Find their responses", tools: ["suggest_responses", "propose_responses"],
      description: "Finds the other side's responses to our requests in their answers, quoted word for word, for you to review.",
      prompt: "Find the other side's responses to our requests for admission, interrogatories and requests for production in their discovery answers, and suggest them for review, quoted word for word." },
    { id: "our-responses", group: "Discovery", label: "Draft our responses", tools: ["suggest_responses"],
      description: "Drafts our responses to their requests from the case; you keep the ones you want.",
      prompt: "Draft our responses to their [interrogatories] from the case's counts, chronology and exhibits, and suggest them for review." },
    { id: "find-responses", group: "Discovery", label: "Find missing responses", tools: ["find_responses"],
      description: "Presses Find response on every request still without one, as subagents; the suggestions show under each request for you to accept.",
      prompt: "Find the responses to every request for admission, interrogatory and request for production that still has none, using find_responses, and tell me what was found and what is still missing." },
    { id: "read-filings", group: "Discovery", label: "Read the complaint and answer", tools: ["ingest_complaint", "read_answer"],
      description: "Ingests the complaint into facts and counts, then reads the answer against them; you review each step.",
      prompt: "Ingest the complaint, then read the answer, and tell me which facts were admitted, which were denied and which are still pending." },

    { id: "check-filings", group: "Discovery", label: "Check against the filings", chip: true, tools: ["check_filings"],
      description: "Compares every request, response and complaint fact with the filed documents and asks you about anything that doesn't match or make sense.",
      prompt: "Check the case against the filed documents. Tell me what doesn't match, ask me about anything that doesn't make sense, and don't change anything until I say so." },
    { id: "filings", group: "Discovery", label: "What's been filed", tools: ["get_filings"],
      description: "Lists the documents recorded as filed (from the file-stamped copies attached in E-file), what isn't filed yet, and the court's e-filing sites.",
      prompt: "What have we filed so far, what drafts haven't been filed yet, and where do I e-file in this court?" },

    { id: "deficiencies", group: "Discovery", label: "Find deficient responses", tools: ["list_deficiencies", "rate_deficiency", "draft_deficiency_documents"],
      description: "Rates their responses to your requests (incomplete, evasive, objections only, no response) and drafts the letter and motion to compel.",
      prompt: "Go through their responses to our discovery requests and suggest which are incomplete, evasive or objections only, with what's missing in each." },

    // Producing documents
    { id: "phone-search", group: "Producing documents", label: "Search my phone", tools: ["search_phone"],
      description: "Reads an iPhone backup or a plugged-in Android phone; subagents find the texts and photos about the case, and you tick what to add as evidence.",
      prompt: "Search my phone for texts and photos about this case. Open Search a phone so I can pick the phone, then tell me what it found." },
    { id: "privilege-check", group: "Producing documents", label: "Privilege check", tools: ["check_privilege"],
      description: "Lists the exhibits that may be privileged and why, so you can decide before producing.",
      prompt: "Run the privilege check and tell me which exhibits may be privileged, why, and which still need a decision." },
    { id: "match-rfps", group: "Producing documents", label: "Match evidence to their RFPs", chip: true, tools: ["suggest_exhibits_for_request"],
      description: "Reads their requests for production and suggests the exhibits that answer each, with a reason. You accept or reject them in Produce evidence.",
      prompt: "Read their requests for production and the evidence, and suggest the exhibits that answer each request, with a reason for each. Don't explain your choices in the chat (the reasons show with each suggestion): when you've made the suggestions, reply only \"Done.\" and, if any, which requests have nothing responsive." },
    { id: "accept-rfps", group: "Producing documents", label: "Accept the suggestions", tools: ["review_production_suggestions", "link_exhibits_to_request"],
      description: "Accepts the agent's suggested exhibits for their requests (or just the ones you name).",
      prompt: "Accept your suggested exhibits for [every request]." },
    { id: "rfp-responses", group: "Producing documents", label: "Write production responses", tools: ["write_production_response"],
      description: "Fills in each blank response to their requests for production from what's linked to it.",
      prompt: "Write the responses to their requests for production that are still blank, stating what is produced from the linked exhibits, and tell me which have nothing to produce." },
    { id: "produce", group: "Producing documents", label: "Download the production", tools: ["download_production", "set_bates_numbering"],
      description: "Downloads the production zip: a folder per request with the original files, an index and responses by request.",
      prompt: "Download the production for their requests for production as original files, with a folder per request." },
    { id: "privilege", group: "Producing documents", label: "Flag privileged documents", tools: ["withhold_exhibit", "download_privilege_log"],
      description: "Points out documents that look privileged and, once you agree, withholds them and drafts the privilege log.",
      prompt: "Look through the evidence for documents that may be privileged (for example communications with a lawyer) and list them with why. Don't withhold anything until I confirm." },
    { id: "confidential", group: "Producing documents", label: "Mark confidential", tools: ["set_confidentiality"],
      description: "Marks exhibits Confidential or Attorneys' eyes only for a protective order.",
      prompt: "Mark [Exhibit 1] as Confidential for the production." },

    { id: "subagents", group: "Review the case", label: "One subagent per item", tools: ["run_subagents"],
      description: "Hands each item to its own subagent so each gets full attention (one per exhibit, request or document), then sums up.",
      prompt: "Use a separate subagent for each [of their requests for production, to suggest the evidence that answers it], then give me a short summary." },

    { id: "contradictions", group: "Review the case", label: "Find contradictions", chip: true, tools: ["record_contradictions"],
      description: "Compares their discovery answers, denials, answer and testimony with each other and with the evidence, and records each contradiction with both quotes.",
      prompt: "Find contradictions for impeachment: compare their discovery answers, denials, answer and deposition testimony with each other and with the exhibits and chronology (use a subagent per witness or topic if there's a lot). Record each one with exact quotes, put the strongest on the case board, then list them briefly." },
    { id: "visual-exhibit", group: "Review the case", label: "Make a visual exhibit", tools: ["make_visual_exhibit"],
      description: "Turns the key chronology events and their evidence into timeline slides, with pages side by side, as a PDF or a video.",
      prompt: "Make a visual exhibit: pick the key events from the chronology that tell our story (get_timeline), and any two pages worth showing side by side, then make_visual_exhibit as a PDF. Say which events you picked." },

    // Case board
    { id: "board", group: "Case board", label: "Build the case board", chip: true, tools: ["add_claim_elements", "link_board_items", "add_to_board", "add_board_note", "edit_claim_element", "arrange_board"],
      description: "Breaks each claim into elements, links the facts, admissions and exhibits that prove or contradict them, and arranges the board.",
      prompt: "Build the case board: give each claim its elements, link the facts, admissions, exhibits and discovery that prove or contradict each one, add notes for open questions, arrange the board, then tell me what each element still needs." },
    { id: "board-review", group: "Case board", label: "Accept board suggestions", tools: ["review_board_suggestions", "remove_board_link"],
      description: "Accepts or rejects the agent's dashed suggestions on the case board.",
      prompt: "Accept your suggested connections on the case board for [Count 1]." },
    { id: "board-suggest", group: "Case board", label: "Suggest connections for a card", tools: ["suggest_board_connections"],
      description: "Presses ⇄ on a card: links its #tags, then asks about every other card, one subagent per batch.",
      prompt: "Suggest connections for [Fact 1] on the case board, then tell me which are worth accepting." },

    // At trial
    { id: "live-trial", group: "At trial", label: "Log what happened in court", tools: ["log_trial_event", "trial_day_report"],
      description: "Records testimony notes, objections with their rulings and exhibits admitted, and reads back a trial day.",
      prompt: "Log this from court: [Smith testified she never saw the invoice; our hearsay objection was sustained; P-3 admitted]." },

    // People, depositions, damages
    { id: "people", group: "People, depositions and damages", label: "Find people", tools: ["propose_people"],
      description: "Finds the witnesses, counsel and others the documents name, with what they know, for you to keep.",
      prompt: "Find the people and organizations the case documents name, with their role and what they know, and propose them for the People list." },
    { id: "records-vs-testimony", group: "People, depositions and damages", label: "Check records against testimony", tools: ["check_person_records"],
      description: "Sets a person's saved public records and social posts against what they said under oath, quoting both word for word.",
      prompt: "Check [person]'s saved records against what they said under oath, and list each conflict with both citations." },
    { id: "outline", group: "People, depositions and damages", label: "Draft a deposition outline", tools: ["draft_deposition_outline"],
      description: "Drafts an outline for deposing someone, with inconsistencies first, exhibits to mark and earlier testimony.",
      prompt: "Draft a deposition outline for [name], starting with inconsistencies in what they've said." },
    { id: "quote", group: "People, depositions and damages", label: "Quote testimony", tools: ["quote_deposition", "mark_transcript"],
      description: "Searches the deposition transcripts and adds testimony to the chronology with page:line citations.",
      prompt: "Search the deposition transcripts for testimony about [topic] and add the key lines to the chronology, word for word with their citations." },
    { id: "damages", group: "People, depositions and damages", label: "Find damages", tools: ["propose_damages"],
      description: "Reads invoices, bills and records for damages amounts, each tied to its exhibit page, for you to keep.",
      prompt: "Read the exhibits that show amounts (invoices, bills, pay records) and propose damages lines with the page for each." },
    { id: "payments", group: "People, depositions and damages", label: "Trace the payments", tools: ["find_payments", "list_payments", "add_payments_to_damages"],
      description: "Reads bank statements, invoices and receipts into a payment trail, flags gaps and double payments, and adds proven costs to Damages.",
      prompt: "Trace the payments: find the payments, invoices and receipts in the exhibits, tell me the flags (unpaid invoices, double payments, missing statements), and add the payments that are our damages to Damages with their exhibit pages." }
  ];

  const list = () => SKILLS.slice();
  const chips = () => SKILLS.filter(s => s.chip);
  const groups = () => [...new Set(SKILLS.map(s => s.group))].map(name => ({ name, skills: SKILLS.filter(s => s.group === name) }));
  const byId = id => SKILLS.find(s => s.id === id) || null;
  /** The [bracketed part] of a prompt the user fills in, as { start, end } in the prompt, or null */
  function blank(prompt) {
    const m = /\[[^\]]+\]/.exec(String(prompt || ""));
    return m ? { start: m.index, end: m.index + m[0].length } : null;
  }

  return { list, chips, groups, byId, blank };
});
