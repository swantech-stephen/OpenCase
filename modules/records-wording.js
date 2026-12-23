// Shared module: RecordsWording (#1380)
// The words a records matter (household, business, farm) shows where a lawsuit's screens say "exhibit" and
// "the case". A whole sentence is swapped when it is in SENTENCES, a part of a paragraph when it is in FRAGMENTS;
// elsewhere only the word "exhibit" becomes "document". Used by the page's translator (apply-language.js), so the stored matter and the papers made from
// it are untouched. Pure: no DOM.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecordsWording = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const norm = t => String(t == null ? "" : t).replace(/\s+/g, " ").trim();

  // Short labels, matched whole -> how a records matter reads them
  const SENTENCES = new Map(Object.entries({
    "Attached evidence": "Attached documents",
    "Your case": "Your records",
    "Work the case": "Work your records",
    "Today in the case": "Today in your records",
    "Know your case (a quiz)": "Know your records (a quiz)",
    "Start over with an empty case": "Start over with empty records"
  }));

  // Sentences and parts of paragraphs, each long enough to mean one thing only
  const FRAGMENTS = [
    ["to review before filing or producing.", "to review before sharing."],
    ["A playbook works through the whole case in a set order", "A playbook works through your records in a set order"],
    ["Playbooks: where things stand, fill in what's missing, check before filing", "Playbooks: where your records stand, close out the month, get ready for tax time"],
    ["The screenshots stay as the evidence; each message points to the one it came from.", "The screenshots stay as they are; each message points to the one it came from."],
    ["You then choose the conversations to look through, and tick the emails to add as evidence.", "You then choose the conversations to look through, and tick the emails to add as documents."],
    ["Nothing changes until you press Add, and rows already in the case start unticked.", "Nothing changes until you press Add, and rows already in your records start unticked."],
    ["Quick notes for the case: what happened, what someone said, an idea, a to-do.", "Quick notes for your records: what happened, what someone said, an idea, a to-do."],
    ["Tell the chat or the case interview what happened, or add a statement above.", "Tell the chat or the interview what happened, or add a statement above."],
    ["Earlier versions of this case in this browser.", "Earlier versions of these records in this browser."],
    ["Add the stub images or PDFs; ones already in the case are found by their text.", "Add the stub images or PDFs; ones already in your records are found by their text."],
    ["SuperSuit is software for organizing your own case: your papers, dates, evidence and notes.", "SuperSuit is software for organizing your own records: your papers, dates, documents and notes."],
    ["reads what's already in your case (the chronology, discovery and their responses, and the documents)", "reads what's already in your records (the chronology, your notes and the documents)"],
    ["Look things up in the case before each question", "Look things up in your records before each question"],
    ["Nothing goes into the case until you add it.", "Nothing goes into your records until you add it."],
    ["Start from what's in the case", "Start from what's in your records"],
    ["Documents and evidence", "Your documents"],
    ["Courts ask for these at scheduling, and SuperSuit warns you when a hearing, deposition or deadline lands on one.", "SuperSuit warns you when a date or deadline lands on one."],
    ["Nothing on the court calendar or in your deadlines lands on these dates.", "Nothing in your dates or deadlines lands on these dates."],
    ["It can't tell you what to do in your case or how a court will decide.", "It can't tell you what to do about your own situation."],
    ["Save it as a PDF to hand up, or a video to play at a hearing.", "Save it as a PDF to hand over, or a video to play."],
    ['Private room: show "Plaintiff" and "Defendant" instead of names, and no pictures or private exhibits (for a screen others can see)', "Private room: no pictures or private documents (for a screen others can see)"],
    ["Use the comment button on an exhibit, chronology fact, claim or discovery request.", "Use the comment button on a document or a chronology fact."],
    ["nothing in the case changes on its own", "nothing in your records changes on its own"],
    ["A channel made from this case,", "A channel made from these records,"],
    ["can be added to the case from the channel", "can be added to your records from the channel"],
    ["A adds the card on screen to the case,", "A adds the card on screen to your records,"],
    ["O opens it in the case,", "O opens it in your records,"],
    ["This clears the case in this browser.", "This clears these records in this browser."]
  ];

  const hasWord = /exhibit/i;
  /** "an exhibit" -> "a document", "Exhibit 3" -> "Document 3", "EXHIBITS" -> "DOCUMENTS" */
  function words(text) {
    if (!hasWord.test(text)) return text;
    return String(text)
      .replace(/\b(a)n (exhibits?)\b/gi, (_, a, w) => `${a} ${w}`)
      .replace(/\bexhibit(s?)\b/gi, (m, s) => (m === m.toUpperCase() ? `DOCUMENT${s ? "S" : ""}` : `${m[0] === "E" ? "D" : "d"}ocument${s}`));
  }

  /** The records wording of a piece of screen text, or null when it reads the same */
  function lookup(text) {
    const key = norm(text);
    if (!key) return null;
    if (SENTENCES.has(key)) return SENTENCES.get(key);
    let out = key;
    for (const [from, to] of FRAGMENTS) if (out.includes(from)) out = out.split(from).join(to);
    out = words(out);
    return out === key ? null : out;
  }

  /** The same for a piece of HTML (the agent's reply, drawn from markdown): only the text between tags changes */
  function html(markup) {
    const text = String(markup == null ? "" : markup);
    if (!hasWord.test(text)) return text;
    return text.split(/(<[^>]*>)/).map((part, i) => (i % 2 ? part : words(part))).join("");
  }

  return { lookup, words, html, SENTENCES, FRAGMENTS };
});
