// Shared module: ResponseFinder
// Finding one request's response in the case's documents: the Find response button on each request for
// admission (chronology), interrogatory and request for production. The pages most likely to hold the response
// are picked by the request's number and wording, sent to the AI with the request, and the reply is checked:
// the quoted response must be non-empty, the status one the request can have, and the page one that was sent.
// Nothing is written to the case until apply() is called with a suggestion the user accepted.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.ResponseFinder).
// find-item-response.js drives it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ResponseFinder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const caseDocs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const responses = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const ingest = () => (isNode ? require("./discovery-ingest") : self.DiscoveryIngest);
  const refs = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const browser = () => (isNode ? require("./doc-browser") : self.DocBrowser);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const complaints = () => (isNode ? require("./complaint-ingest") : self.ComplaintIngest);
  const answers = () => (isNode ? require("./answer-ingest") : self.AnswerIngest);

  const MAX_PAGES = 4;            // pages sent per request
  const MAX_PAGE_CHARS = 8000;   // a whole page, so a long response isn't cut off before the model sees its end
  const KIND_WORDS = {
    interrogatories: /\binterrogator(?:y|ies)\b/i,
    documentRequests: /\b(?:requests?\s+(?:for|to)\s+produc\w*|RFPs?\b|production)/i,
    admissions: /\b(?:requests?\s+(?:for|to)\s+admi\w*|RFAs?\b|admission)/i
  };
  const STOP = new Set("the and that this with from your you for have has was were are any all each which what when where their there them they shall state identify describe please document documents request admit".split(" "));

  const str = (v) => String(v == null ? "" : v).trim();
  // true, "true", "yes" (a small model may write a yes/no as text; "false" must stay false)
  const yes = (v) => v === true || /^(true|yes|y|1)$/i.test(String(v == null ? "" : v).trim());
  const words = (text) => (str(text).toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter(w => !STOP.has(w));

  /** The list key, text and status values for a kind ("admissions" are chronology items). */
  function kindInfo(kind) {
    const k = responses().KINDS[kind];
    if (!k) throw new Error(`Unknown kind: ${kind}`);
    return { listKey: k.listKey, statuses: k.statuses, textOf: item => str(kind === "admissions" ? item.event : item.text) };
  }

  /** The number the item goes by, counted per side the way it was served. */
  function numberOf(caseData, kind, index) {
    const list = caseData[kindInfo(kind).listKey] || [];
    // A chronology fact only has a request number when it was served (or ingested) with one; its place in the
    // chronology means nothing to the other side's documents
    if (kind === "admissions") return responses().storedNumber(list[index]);
    return responses().servedNumbers(list, caseData.partyRole)[index] || 0;
  }

  const pageText = (pg) => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /**
   * Who a document is from, read from its name and the top of its first page: { side, kind }, where side is
   * "PLAINTIFF" or "DEFENDANT" and kind is "responses" ("Defendant's Responses to …", "Answers of Plaintiff …")
   * or "requests" ("Plaintiff's First Interrogatories to Defendant"). Party names from the case count too.
   * { side: null } when the title doesn't say.
   */
  function docSide(doc, caseData) {
    const head = [doc && doc.id, doc && doc.userDesc, doc && doc.description, doc && doc.fileName,
      pageText(doc && Array.isArray(doc.pages) ? doc.pages[0] : null).slice(0, 1500)].map(str).join("\n");
    const info = (caseData && caseData.caseInfo) || {};
    const who = [["PLAINTIFF", "plaintiffs?"], ["DEFENDANT", "defendants?"]].map(([sd, word]) => {
      const names = str(info[sd.toLowerCase()]).split(/\s*(?:,|;|\band\b|&)\s*/).map(n => n.trim()).filter(n => n.length > 2).map(esc);
      return [sd, `(?:${[word, ...names].join("|")})`];
    });
    const RESP = "(?:responses?|answers?|objections?|supplemental\\s+responses?)";
    const REQ = "(?:interrogator(?:y|ies)|requests?\\s+(?:for|to)\\s+(?:production|produce|admissions?|admit))";
    let best = null;
    const consider = (sd, kind, m) => { if (m && (!best || m.index < best.at)) best = { side: sd, kind, at: m.index }; };
    for (const [sd, name] of who) {
      consider(sd, "responses", new RegExp(`\\b${name}(?:'s|’s|s'|’)?\\s+(?:[\\w-]+\\s+){0,5}?${RESP}\\b`, "i").exec(head));
      consider(sd, "responses", new RegExp(`\\b${RESP}\\s+(?:and\\s+objections\\s+)?(?:of|by)\\s+(?:the\\s+)?${name}\\b`, "i").exec(head));
      consider(sd, "requests", new RegExp(`\\b${name}(?:'s|’s|s'|’)?\\s+(?:[\\w-]+\\s+){0,4}?${REQ}`, "i").exec(head));
    }
    return best ? { side: best.side, kind: best.kind } : { side: null, kind: null };
  }

  /**
   * The complaint paragraph a chronology fact is, when known: its own mark (set by complaint ingest), or a clear
   * wording match against the complaint in the case. 0 when unknown. Answers often respond only by paragraph
   * number ("Defendant admits Paragraph 38"), so this is how such a response is found.
   */
  function complaintParagraphOf(caseData, kind, index) {
    if (kind !== "admissions") return 0;
    const item = (caseData.timeline || [])[index];
    const own = Number(item && item.complaintParagraph);
    if (Number.isInteger(own) && own > 0) return own;
    const C = complaints();
    const doc = C && caseDocs().complaint && caseDocs().complaint(caseData);
    if (!doc) return 0;
    return C.paragraphFor(item, C.paragraphs(C.docPages(doc))) || 0;
  }

  /** The complaint paragraph's own text, to show the AI what the fact was alleged as. */
  function complaintParagraphText(caseData, n) {
    const C = complaints();
    const doc = n && C && caseDocs().complaint && caseDocs().complaint(caseData);
    if (!doc) return "";
    const p = C.paragraphs(C.docPages(doc)).find(x => x.number === n);
    return p ? p.text : "";
  }

  /**
   * The answer's response to the fact's complaint paragraph, read by rules when the answer names it
   * ("Defendant denies the allegations contained in Paragraph 38"). A suggestion like normalizeReply()'s, or null.
   */
  function byParagraph(caseData, kind, index) {
    const n = complaintParagraphOf(caseData, kind, index);
    const answer = n && caseDocs().answer(caseData);
    if (!answer) return null;
    const A = answers();
    const hit = A.paragraphResponses(A.answerPages(answer)).find(r => r.paragraph === n);
    // A numbered answer's next paragraph number can trail the quote ("…those claims. 4.")
    const quote = str(hit.quote).replace(/\s+\d{1,3}\.\s*$/, "").trim();
    if (!quote) return null;
    hit.quote = quote;
    const statuses = kindInfo(kind).statuses;
    const status = statuses.includes(hit.status) ? hit.status : (statuses.includes(ingest().responseStatusFor(kind, hit.quote)) ? ingest().responseStatusFor(kind, hit.quote) : statuses[0]);
    return { found: true, response: hit.quote, status, page: hit.page ? `Answer, Pg ${hit.page}` : "Answer", reason: `The answer responds to Complaint ¶${n} by number.` };
  }

  /** Every page of every document, with the label a citation uses ("Discovery 2, Pg 3") and who it is from. */
  function allPages(caseData) {
    const store = caseDocs();
    const out = [];
    const add = (doc, label, source) => {
      const from = docSide(doc, caseData);
      (doc && Array.isArray(doc.pages) ? doc.pages : []).forEach((pg, i) => {
        const text = pageText(pg);
        if (text) out.push({ label: `${label}, Pg ${i + 1}`, text, source, from, order: out.length });
      });
    };
    store.discovery(caseData).forEach((doc, i) => add(doc, refs().discoveryLabel(doc, i), "discovery"));
    const answer = store.answer(caseData);
    if (answer) add(answer, "Answer", "answer");
    store.exhibits(caseData).forEach(ex => add(ex, ex.id, "exhibit"));
    return out;
  }

  /** How likely a page is to hold this request's response: its number next to the kind's name, then its wording. */
  function scorePage(page, kind, number, terms, servedBy, paragraph) {
    const text = page.text;
    // The answer page that names this fact's complaint paragraph is the place to look, whatever its wording
    if (paragraph && page.source === "answer" && answers().paragraphRefs(text).includes(paragraph)) return 20;
    if (servedBy && page.from && page.from.side === servedBy && page.from.kind === "responses") return -Infinity; // our own answers to their requests
    // Relevance first: the request's number next to the kind's name, and its wording
    let relevance = 0;
    if (number) {
      const near = new RegExp(`(?:\\bno\\.?|\\bnumber|#)\\s*${number}\\b|\\b(?:interrogatory|request|rfa|rfp)\\s*${number}\\b`, "i");
      if (near.test(text)) relevance += KIND_WORDS[kind].test(text) ? 6 : 3;
    }
    if (terms.length) {
      const lower = text.toLowerCase();
      const hits = terms.filter(t => lower.includes(t)).length;
      relevance += 5 * hits / terms.length;
    }
    if (relevance < 1.5) return 0; // nothing of this request on the page: who wrote it doesn't matter
    let score = relevance;
    // The response is written by the side the request was served on
    if (servedBy && page.from && page.from.side) {
      if (page.from.side !== servedBy && page.from.kind === "responses") score += 3;
      else if (page.from.side === servedBy && page.from.kind === "requests") score -= 2;
    }
    if (/\b(?:response|answer)\s*(?:to\s+[a-z ]*)?(?:no\.?|#)?\s*\d*\s*:/i.test(text)) score += 1;
    if (page.source !== "exhibit") score += 0.5; // filed discovery and the answer before ordinary exhibits
    // A chronology fact is usually also alleged in the complaint, so the answer admits or denies it there
    if (kind === "admissions" && page.source === "answer") score += number ? 1 : 2.5;
    return score;
  }

  /** The pages to send: the best scoring, each followed by the next page (a response often runs over). */
  function candidatePages(caseData, kind, index, { max = kind === "admissions" ? MAX_PAGES + 2 : MAX_PAGES } = {}) {
    const item = (caseData[kindInfo(kind).listKey] || [])[index];
    if (!item) return [];
    const pages = allPages(caseData);
    const terms = [...new Set(words(kindInfo(kind).textOf(item)))];
    const number = numberOf(caseData, kind, index);
    const servedBy = side().sideOf(item, caseData.partyRole);
    const paragraph = complaintParagraphOf(caseData, kind, index);
    const scored = pages.map(p => ({ p, s: scorePage(p, kind, number, terms, servedBy, paragraph) })).filter(x => x.s >= 2).sort((a, b) => b.s - a.s || a.p.order - b.p.order);
    const chosen = [];
    for (const { p } of scored) {
      if (chosen.length >= max) break;
      if (!chosen.includes(p)) chosen.push(p);
      const next = pages[p.order + 1];
      if (next && chosen.length < max && !chosen.includes(next) && next.label.split(",")[0] === p.label.split(",")[0]) chosen.push(next);
    }
    return chosen.sort((a, b) => a.order - b.order).map(p => ({ label: p.label, from: fromText(p.from), text: p.text.length > MAX_PAGE_CHARS ? p.text.slice(0, MAX_PAGE_CHARS) + " …" : p.text }));
  }

  function fromText(from) {
    if (!from || !from.side) return "";
    return `${side().possessive(from.side)} ${from.kind === "requests" ? "requests" : "responses"}`;
  }

  /** "the Defendant (Acme Corp.)": a side named, with its name from the case when there is one. */
  function partyName(caseData, sd) {
    const name = str(((caseData && caseData.caseInfo) || {})[sd.toLowerCase()]);
    return `the ${sd === "DEFENDANT" ? "Defendant" : "Plaintiff"}${name ? ` (${name})` : ""}`;
  }

  function buildSchema(kind) {
    return {
      type: "json_schema",
      json_schema: {
        name: "found_response",
        strict: true,
        schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        found: { type: "boolean" },
        response: { type: "string" },
        status: { type: "string", enum: [...kindInfo(kind).statuses, "Pending"] },
        page: { type: "string" },
        reason: { type: "string" }
      },
      required: ["found", "response", "status", "page", "reason"]
        }
      }
    };
  }

  const NAMES = { interrogatories: "interrogatory", documentRequests: "request for production", admissions: "request for admission" };

  function buildMessages(caseData, kind, index, pages) {
    const item = caseData[kindInfo(kind).listKey][index];
    const number = numberOf(caseData, kind, index);
    const P = side();
    const servedBy = P.sideOf(item, caseData.partyRole);
    const responder = P.oppositeSide(servedBy);
    const fact = kind === "admissions" && !number;
    const paragraph = complaintParagraphOf(caseData, kind, index);
    const alleged = paragraph ? complaintParagraphText(caseData, paragraph) : "";
    const system = [
      fact
        ? "You find the other side's response to one fact from a lawsuit's chronology, in pages from the case's documents. The fact may have been alleged in the complaint, so the response is often in the answer to the complaint (\"Defendant admits that … as alleged in Paragraph 4\", \"Denied.\"), or it may have been served as a request for admission."
        : `You find the written response to one ${NAMES[kind]} in pages from a lawsuit's documents.`,
      ...(fact && paragraph ? [`This fact is Paragraph ${paragraph} of the complaint. A response to Paragraph ${paragraph} (\"Defendant denies the allegations contained in Paragraph ${paragraph}\", or a numbered answer \"${paragraph}. Denied.\") is its response, even when it doesn't restate the fact. A response to any other paragraph number is not.`] : []),
      ...(fact && !paragraph ? ["Match by what the fact says, not by any number. A response to a complaint paragraph counts only when it restates or clearly covers this fact; quote that paragraph's response."] : []),
      "The response is the text that answers this request: an answer, a production statement, \"Admitted\", \"Denied\", or objections followed by an answer.",
      `This request was served by ${partyName(caseData, servedBy)}, so its response was written by ${partyName(caseData, responder)}. Only use a response written by ${partyName(caseData, responder)}.`,
      `${P.possessive(servedBy)} own responses in these pages answer requests the other side served, often with the same numbers and wording. Never use them, even when the request text matches. Pages are marked with who the document is from when its title says so.`,
      "Copy the whole response word for word from the page, in full: every sentence, objection and subpart, continuing onto the next page if it does. Never shorten, summarize or paraphrase it. Do not copy the request itself, and do not copy the response to a different request.",
      `If no page contains the response to this request, set found to false and response to "".`,
      `status is ${kindInfo(kind).statuses.map(s => `"${s}"`).join(", ")}, or "Pending" when not found.`,
      "page is the label of the page the response starts on, exactly as given. reason says in one sentence how you know it is this request's response.",
      "Reply with JSON only."
    ].join("\n");
    const user = [
      fact
        ? `Fact from ${P.possessive(servedBy).replace("'s", "")}'s chronology (find ${P.possessive(responder).replace("'s", "")}'s response):`
        : `${NAMES[kind][0].toUpperCase() + NAMES[kind].slice(1)}${number ? ` No. ${number}` : ""}, served by ${partyName(caseData, servedBy)} (find ${P.possessive(responder).replace("'s", "")}'s response):`,
      kindInfo(kind).textOf(item),
      ...(paragraph ? [`(Complaint ¶${paragraph}${alleged ? `: "${alleged}"` : ""})`] : []),
      "",
      ...pages.map(p => `=== ${p.label} ===${p.from ? ` (from: ${p.from})` : ""}\n${p.text}`)
    ].join("\n");
    return [{ role: "system", content: system }, { role: "user", content: user }];
  }

  /** The AI's reply as { found, response, status, page, reason }, or { found: false } when it isn't usable. */
  function normalizeReply(raw, kind, pages) {
    let r = raw;
    // A small model may wrap its JSON in a code fence or think out loud first
    if (typeof r === "string") { try { r = JSON.parse(r); } catch { r = browser().jsonIn(r); if (!r) return { found: false, reason: "The AI's reply couldn't be read." }; } }
    if (!r || typeof r !== "object") return { found: false, reason: "The AI gave no answer." };
    const response = str(r.response);
    const reason = str(r.reason).slice(0, 300);
    if (!yes(r.found) || !response) return { found: false, reason: reason || "No response to this request was found." };
    const label = pages.map(p => p.label).find(l => l.toLowerCase() === str(r.page).toLowerCase()) || "";
    const statuses = kindInfo(kind).statuses;
    let status = statuses.find(s => s.toLowerCase() === str(r.status).toLowerCase());
    const read = ingest().responseStatusFor(kind, response);
    if (kind === "admissions" && statuses.includes(read)) status = read; // the words decide admitted or denied
    if (!status) status = statuses.includes(read) ? read : statuses[0];
    return { found: true, response, status, page: label, reason };
  }

  /**
   * The label of the page a quote is on, word for word (spacing, line breaks and curly quotes aside): the page
   * named first, then the others. "" when no page has it, so a quote the AI reworded isn't taken for the filing's.
   */
  function locateQuote(pages, quote, prefer) {
    const flat = t => str(t).replace(/[“”]/g, "\"").replace(/[‘’]/g, "'").replace(/[\s\u00a0]+/g, " ").trim().toLowerCase();
    const q = flat(quote);
    if (!q) return "";
    const list = pages || [];
    const texts = list.map(p => flat(p.text));
    const order = list.map((p, i) => i).sort((a, b) => (list[b].label === prefer) - (list[a].label === prefer));
    // The whole quote, not just its start, so a response reworded partway through isn't taken as the filing's
    const at = order.find(i => texts[i].includes(q));
    if (at !== undefined) return list[at].label;
    // A quote that runs onto the next page: it starts on one page and ends on the next
    const docOf = p => str(p && p.label).replace(/,\s*Pg\s*\d+$/i, "");
    const run = order.find(i => i + 1 < list.length && docOf(list[i]) === docOf(list[i + 1]) && `${texts[i]} ${texts[i + 1]}`.includes(q));
    return run !== undefined ? list[run].label : "";
  }

  /** Writes an accepted suggestion to the request, replacing what was there. Returns false if it is gone. */
  function apply(caseData, kind, index, suggestion) {
    const item = (caseData[kindInfo(kind).listKey] || [])[index];
    if (!item || typeof item !== "object" || !suggestion || !suggestion.found) return false;
    item.response = suggestion.response;
    item.status = suggestion.status;
    delete item.foundResponse;  // the suggestion kept for review (find-item-response.js) is used up
    if (suggestion.page) item.responseSource = suggestion.page;
    linkReferences(caseData, kind, item, suggestion);
    return true;
  }

  /**
   * The documents a found response points at, as tags: the page it was found on, #[…] tags in it, and Bates
   * numbers it cites that are on a page in the case ("DEF-000123"). Only ones that resolve to a case document.
   */
  function referencesOf(caseData, suggestion) {
    const R = refs();
    const out = [];
    const add = tag => { const t = str(tag); if (t && R.resolve(caseData, t) && !out.includes(t)) out.push(t); };
    add(suggestion.page);
    const text = str(suggestion.response);
    (text.match(/#\[([^\]]+)\]/g) || []).forEach(m => add(m.slice(2, -1)));
    const bates = new Set((text.match(/\b[A-Z]{2,8}[-_ ]?\d{3,8}\b/g) || []).map(b => b.replace(/[-_ ]/g, "").toUpperCase()));
    if (bates.size) {
      caseDocs().exhibits(caseData).forEach(ex => (ex.pages || []).forEach((pg, i) => {
        const b = str(pg && pg.batesNumber).replace(/[-_ ]/g, "").toUpperCase();
        if (b && bates.has(b)) add(str(pg.pageLabel) || `${ex.id}, Pg ${i + 1}`);
      }));
    }
    return out;
  }

  /**
   * Links the documents a found response points at to the item, the way facts cite evidence: a #[…] tag added to
   * its text. A tag is skipped when the item already cites that page, or the whole of that document.
   * Returns the tags added.
   */
  function linkReferences(caseData, kind, item, suggestion) {
    const R = refs();
    const field = kind === "admissions" ? "event" : "text";
    const cited = (`${str(item[field])} ${str(item.response)}`.match(/#\[([^\]]+)\]/g) || [])
      .map(m => R.resolve(caseData, m.slice(2, -1))).filter(Boolean);
    const added = [];
    referencesOf(caseData, suggestion).forEach(tag => {
      const t = R.resolve(caseData, tag);
      const have = cited.some(c => c.kind === t.kind && c.index === t.index && (c.page == null || c.page === t.page));
      if (have) return;
      cited.push(t);
      added.push(tag);
    });
    if (added.length) item[field] = `${str(item[field])} ${added.map(t => `#[${t}]`).join(" ")}`.trim();
    return added;
  }

  /**
   * normalizeReply, then the quote checked against the pages sent: a response that isn't word for word on one of
   * them is not offered, and the page is the one that really holds it.
   */
  function verifiedReply(raw, kind, pages) {
    const reply = normalizeReply(raw, kind, pages);
    if (!reply.found) return reply;
    const page = locateQuote(pages, reply.response, reply.page);
    if (!page) return { found: false, reason: "The AI's quote isn't word for word on any page it was given, so it wasn't used." };
    return { ...reply, page };
  }

  return { MAX_PAGES, verifiedReply, kindInfo, numberOf, complaintParagraphOf, byParagraph, referencesOf, linkReferences, docSide, allPages, scorePage, candidatePages, buildSchema, buildMessages, normalizeReply, locateQuote, apply };
});
