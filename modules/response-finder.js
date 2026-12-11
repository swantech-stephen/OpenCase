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

  const MAX_PAGES = 4;            // pages sent per request
  const MAX_PAGE_CHARS = 3500;
  const MAX_RESPONSE_CHARS = 2500;
  const KIND_WORDS = {
    interrogatories: /\binterrogator(?:y|ies)\b/i,
    documentRequests: /\b(?:requests?\s+(?:for|to)\s+produc\w*|RFPs?\b|production)/i,
    admissions: /\b(?:requests?\s+(?:for|to)\s+admi\w*|RFAs?\b|admission)/i
  };
  const STOP = new Set("the and that this with from your you for have has was were are any all each which what when where their there them they shall state identify describe please document documents request admit".split(" "));

  const str = (v) => String(v == null ? "" : v).trim();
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
    return responses().servedNumbers(list, caseData.partyRole)[index] || 0;
  }

  /** Every page of every document, with the label a citation uses ("Discovery 2, Pg 3"). */
  function allPages(caseData) {
    const store = caseDocs();
    const out = [];
    const add = (doc, label, source) => (doc && Array.isArray(doc.pages) ? doc.pages : []).forEach((pg, i) => {
      const text = str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));
      if (text) out.push({ label: `${label}, Pg ${i + 1}`, text, source, order: out.length });
    });
    store.discovery(caseData).forEach((doc, i) => add(doc, refs().discoveryLabel(doc, i), "discovery"));
    const answer = store.answer(caseData);
    if (answer) add(answer, "Answer", "answer");
    store.exhibits(caseData).forEach(ex => add(ex, ex.id, "exhibit"));
    return out;
  }

  /** How likely a page is to hold this request's response: its number next to the kind's name, then its wording. */
  function scorePage(page, kind, number, terms) {
    const text = page.text;
    let score = 0;
    if (number) {
      const near = new RegExp(`(?:\\bno\\.?|\\bnumber|#)\\s*${number}\\b|\\b(?:interrogatory|request|rfa|rfp)\\s*${number}\\b`, "i");
      if (near.test(text)) score += KIND_WORDS[kind].test(text) ? 6 : 3;
    }
    if (/\b(?:response|answer)\s*(?:to\s+[a-z ]*)?(?:no\.?|#)?\s*\d*\s*:/i.test(text)) score += 1;
    if (terms.length) {
      const lower = text.toLowerCase();
      const hits = terms.filter(t => lower.includes(t)).length;
      score += 5 * hits / terms.length;
    }
    if (page.source !== "exhibit") score += 0.5; // filed discovery and the answer before ordinary exhibits
    return score;
  }

  /** The pages to send: the best scoring, each followed by the next page (a response often runs over). */
  function candidatePages(caseData, kind, index, { max = MAX_PAGES } = {}) {
    const item = (caseData[kindInfo(kind).listKey] || [])[index];
    if (!item) return [];
    const pages = allPages(caseData);
    const terms = [...new Set(words(kindInfo(kind).textOf(item)))];
    const number = numberOf(caseData, kind, index);
    const scored = pages.map(p => ({ p, s: scorePage(p, kind, number, terms) })).filter(x => x.s >= 2).sort((a, b) => b.s - a.s || a.p.order - b.p.order);
    const chosen = [];
    for (const { p } of scored) {
      if (chosen.length >= max) break;
      if (!chosen.includes(p)) chosen.push(p);
      const next = pages[p.order + 1];
      if (next && chosen.length < max && !chosen.includes(next) && next.label.split(",")[0] === p.label.split(",")[0]) chosen.push(next);
    }
    return chosen.sort((a, b) => a.order - b.order).map(p => ({ label: p.label, text: p.text.length > MAX_PAGE_CHARS ? p.text.slice(0, MAX_PAGE_CHARS) + " …" : p.text }));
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
    const system = [
      `You find the written response to one ${NAMES[kind]} in pages from a lawsuit's documents.`,
      "The response is the text that answers this request: an answer, a production statement, \"Admitted\", \"Denied\", or objections followed by an answer.",
      "Copy the response word for word from the page, including any objections. Do not copy the request itself, and do not copy the response to a different request.",
      `If no page contains the response to this request, set found to false and response to "".`,
      `status is ${kindInfo(kind).statuses.map(s => `"${s}"`).join(", ")}, or "Pending" when not found.`,
      "page is the label of the page the response starts on, exactly as given. reason says in one sentence how you know it is this request's response.",
      "Reply with JSON only."
    ].join("\n");
    const user = [
      `${NAMES[kind][0].toUpperCase() + NAMES[kind].slice(1)}${number ? ` No. ${number}` : ""}:`,
      kindInfo(kind).textOf(item),
      "",
      ...pages.map(p => `=== ${p.label} ===\n${p.text}`)
    ].join("\n");
    return [{ role: "system", content: system }, { role: "user", content: user }];
  }

  /** The AI's reply as { found, response, status, page, reason }, or { found: false } when it isn't usable. */
  function normalizeReply(raw, kind, pages) {
    let r = raw;
    if (typeof r === "string") { try { r = JSON.parse(r); } catch { return { found: false, reason: "The AI's reply couldn't be read." }; } }
    if (!r || typeof r !== "object") return { found: false, reason: "The AI gave no answer." };
    const response = str(r.response).slice(0, MAX_RESPONSE_CHARS);
    const reason = str(r.reason).slice(0, 300);
    if (!r.found || !response) return { found: false, reason: reason || "No response to this request was found." };
    const label = pages.map(p => p.label).find(l => l.toLowerCase() === str(r.page).toLowerCase()) || "";
    const statuses = kindInfo(kind).statuses;
    let status = statuses.find(s => s.toLowerCase() === str(r.status).toLowerCase());
    const read = ingest().responseStatusFor(kind, response);
    if (kind === "admissions" && statuses.includes(read)) status = read; // the words decide admitted or denied
    if (!status) status = statuses.includes(read) ? read : statuses[0];
    return { found: true, response, status, page: label, reason };
  }

  /** Writes an accepted suggestion to the request, replacing what was there. Returns false if it is gone. */
  function apply(caseData, kind, index, suggestion) {
    const item = (caseData[kindInfo(kind).listKey] || [])[index];
    if (!item || typeof item !== "object" || !suggestion || !suggestion.found) return false;
    item.response = suggestion.response;
    item.status = suggestion.status;
    if (suggestion.page) item.responseSource = suggestion.page;
    return true;
  }

  return { MAX_PAGES, kindInfo, numberOf, allPages, scorePage, candidatePages, buildSchema, buildMessages, normalizeReply, apply };
});
