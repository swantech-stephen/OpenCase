// Source check (issue #602): every chronology fact should trace to something filed or produced. This sorts the
// facts by what backs them, and builds and checks the request a subagent answers when it looks through the case's
// documents for a fact's source. Pure logic shared by the browser and the tests.
//
//   SourceCheck.statusOf(item)        -> "cited" | "admitted" | "pleaded" | "testimony" | "not-found" | "missing"
//   SourceCheck.summary(caseData)     -> { total, sourced, cited, admitted, pleaded, testimony, notFound, missing }
//   SourceCheck.needing(caseData)     -> indexes of the facts to look for a source for (missing, pleaded)
//   SourceCheck.messages(caseData, i) -> [system, user] for the subagent
//   SourceCheck.verify(answer, read)  -> { found, page, quote } with the quote checked word for word, or { found: false, reason }
//   SourceCheck.apply(caseData, i, s) -> adds the citation tag to the fact
//   item.sourceSearch = { state: "found" | "none", suggestion?, reason?, at }   kept until accepted or dismissed
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SourceCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const agent = () => (isNode ? require("./chat-agent") : self.ChatAgent);
  const kinds = () => (isNode ? require("./fact-kind") : self.FactKind);
  const str = v => (v == null ? "" : String(v));

  const STATUS = {
    cited: "Cited",
    admitted: "Admitted in a filing",
    pleaded: "Only in a pleading",
    testimony: "Your testimony",
    "not-found": "No source found",
    missing: "No source"
  };
  const SOURCED = new Set(["cited", "admitted"]);

  const textOf = item => (item && typeof item === "object" ? str(item.event) : str(item));

  /** The citations written in a fact: #[Exhibit 3, Pg 2] tags and "(Answer, Pg 4)" references */
  function citesOf(item) {
    if (!item || typeof item !== "object") return (str(item).match(/#\[[^\]]+\]/g) || []);
    const text = [item.event, item.notes, item.source].map(str).join(" ");
    const tags = text.match(/#\[[^\]]+\]/g) || [];
    const refs = (text.match(/\(([^()]{2,80}?),\s*(?:Pg|Page|p\.)\s*\d+\)/gi) || []);
    return [...tags, ...refs];
  }

  function statusOf(item) {
    if (citesOf(item).length) return "cited";
    if (!item || typeof item !== "object") return "missing";
    if (item.responseSource && /^admit/i.test(str(item.status))) return "admitted";
    if (kinds().isTestimony(item) || item.fromTestimony) return "testimony";
    if (item.sourceSearch && item.sourceSearch.state === "none") return "not-found";
    if (item.requestSource || Number(item.complaintParagraph) > 0) return "pleaded";
    return "missing";
  }

  function summary(caseData) {
    const out = { total: 0, sourced: 0, cited: 0, admitted: 0, pleaded: 0, testimony: 0, notFound: 0, missing: 0 };
    (Array.isArray(caseData && caseData.timeline) ? caseData.timeline : []).forEach(item => {
      if (!textOf(item).trim()) return;
      const s = statusOf(item);
      out.total++;
      out[s === "not-found" ? "notFound" : s]++;
      if (SOURCED.has(s)) out.sourced++;
    });
    return out;
  }

  /** The facts a source search is for: no source, or only the pleading that alleged them */
  function needing(caseData, { retry = false } = {}) {
    const out = [];
    (Array.isArray(caseData && caseData.timeline) ? caseData.timeline : []).forEach((item, i) => {
      if (!textOf(item).trim()) return;
      const s = statusOf(item);
      if (s === "missing" || s === "pleaded" || (retry && s === "not-found")) out.push(i);
    });
    return out;
  }

  const SCHEMA = {
    type: "object",
    properties: {
      found: { type: "boolean", description: "true when a page you read supports the fact" },
      page: { type: "string", description: "The page it's on, as listed, e.g. \"Exhibit 3, Pg 2\"" },
      quote: { type: "string", description: "The words on that page that support the fact, copied exactly" },
      reason: { type: "string", description: "Why the quote supports the fact, or why nothing does" }
    },
    required: ["found", "page", "quote", "reason"]
  };

  function messages(caseData, i) {
    const item = (caseData.timeline || [])[i];
    const fact = textOf(item).replace(/#\[[^\]]*\]/g, "").trim();
    const date = item && typeof item === "object" ? str(item.date) : "";
    const pleaded = item && typeof item === "object" && item.requestSource ? `\nIt was alleged in ${item.requestSource}. A pleading only claims it; find a document that shows it (an exhibit, a record, an email, an admission or a discovery response), not the pleading itself.` : "";
    return [
      { role: "system", content: "You find the source for a fact in a lawsuit: the page of one of the case's documents that shows the fact is true. List the documents, read the likely pages, and answer with the page and the exact words on it that support the fact. Copy the quote word for word from the page; never reword it or fill it in. A page that only mentions the same people or topic is not a source. If no page you read supports the fact, answer found: false and say what you read." },
      { role: "user", content: `The fact${date ? ` (${date})` : ""}: ${fact}${pleaded}\n\nFind the page that supports it.` }
    ];
  }

  const flat = t => str(t).replace(/[“”]/g, "\"").replace(/[‘’]/g, "'").replace(/[\s\u00a0]+/g, " ").trim().toLowerCase();

  /** The model's answer, kept only when its quote is word for word on a page it read */
  function verify(answer, read) {
    const a = answer && typeof answer === "object" ? answer : {};
    if (!a.found) return { found: false, reason: str(a.reason).trim() || "No page it read supports the fact." };
    const quote = str(a.quote).trim();
    if (quote.length < 8) return { found: false, reason: "The AI gave no quote to check, so its answer wasn't used." };
    const pages = Array.isArray(read) ? read : [];
    const q = flat(quote);
    const order = pages.slice().sort((x, y) => (y.label === a.page) - (x.label === a.page));
    const hit = order.find(p => flat(p.text).includes(q));
    if (!hit) return { found: false, reason: "The AI's quote isn't word for word on any page it read, so it wasn't used." };
    return { found: true, page: hit.label, quote, reason: str(a.reason).trim() };
  }

  /** Adds the source's citation to the fact. Returns false when the fact is gone or already cites it. */
  function apply(caseData, i, suggestion) {
    const item = (caseData.timeline || [])[i];
    if (!item || typeof item !== "object" || !suggestion || !suggestion.page) return false;
    const before = str(item.event);
    item.event = agent().withCitations(before, [`#[${suggestion.page}]`]);
    delete item.sourceSearch;
    return item.event !== before;
  }

  return { STATUS, SOURCED, citesOf, statusOf, summary, needing, SCHEMA, messages, verify, apply };
});
