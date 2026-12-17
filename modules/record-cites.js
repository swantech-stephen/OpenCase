// Record cite check (#605): does the exhibit page our draft cites say what the sentence claims? Finds every
// sentence that cites the record, works out which page each cite points at (or that it points at nothing), and
// builds the one-page question a subagent answers. A quote has to be on the page word for word to count.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecordCites = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const browser = () => (isNode ? require("./doc-browser") : self.DocBrowser);
  const str = v => (v == null ? "" : String(v));
  const squash = s => str(s).replace(/\s+/g, " ").trim();

  const VERDICTS = {
    supported: "Supported",
    partly: "Partly supported",
    not_supported: "Not supported",
    unverified: "Couldn't confirm",
    bad_cite: "Cite points at nothing",
    no_text: "Page has no text"
  };
  const PROBLEMS = new Set(["partly", "not_supported", "bad_cite"]);

  const DOC = String.raw`(?:Ex(?:h(?:ibit)?)?\.?\s*#?\s*[\dA-Z]+|Exhibit\s+[\dA-Z]+|Discovery\s+\d+|Answer|Complaint|Compl\.)`;
  // #[Exhibit 3, Pg 2]   (Ex. 3 at 2)   (Exhibit 3, Pg 2)   Discovery 2, Pg 1
  const TAG_RE = /#\[([^\]]+)\]/g;
  const PAREN_RE = new RegExp(String.raw`\(((?:see\s+|cf\.\s+)?${DOC}(?:\s*(?:,\s*)?(?:at|pg\.?|page|p\.)\s*\d+(?:\s*[-–]\s*\d+)?)?)\)`, "gi");
  const BARE_RE = new RegExp(String.raw`\b((?:Exhibit\s+[\dA-Z]+|Discovery\s+\d+|Answer|Complaint),\s*(?:Pg|Page)\.?\s*\d+)`, "g");
  const ABBR = /(?:\b(?:v|vs|No|Nos|Ex|Exh|Pg|Inc|Co|Corp|Ltd|Mr|Mrs|Ms|Dr|St|Jr|Sr|Fed|Civ|Evid|App|Ga|Supp|Cir|Ct|Compl|Dep|Tr|al|e\.g|i\.e|U\.S)|\b[A-Z])\.$/;

  /** "Ex. 3 at 2" → "Exhibit 3, Pg 2"; "Compl." → "Complaint" */
  function refOf(raw) {
    let r = squash(raw).replace(/^(?:see|cf\.)\s+/i, "");
    r = r.replace(/^Ex(?:h(?:ibit)?)?\.?\s*#?\s*/i, "Exhibit ").replace(/^Compl\.?/i, "Complaint");
    r = r.replace(/\s*,?\s*(?:at|pg\.?|page|p\.)\s*(\d+)(?:\s*[-–]\s*\d+)?$/i, ", Pg $1");
    return r;
  }

  // Where the sentence holding `at` begins and ends
  function sentenceAround(text, from, to) {
    let start = 0;
    const before = text.slice(0, from);
    const re = /[.!?]["”')\]]*\s+(?=["“(]?[A-Z#])|\n+/g;
    let m;
    while ((m = re.exec(before))) {
      const word = before.slice(Math.max(0, m.index - 12), m.index + 1);
      if (m[0].startsWith("\n") || !ABBR.test(word)) start = m.index + m[0].length;
    }
    const after = text.slice(to);
    const endRe = /[.!?]["”')\]]*(?=\s+["“(]?[A-Z#]|\s*$)|\n/g;
    let end = text.length;
    while ((m = endRe.exec(after))) {
      const word = text.slice(Math.max(0, to + m.index - 12), to + m.index + 1);
      if (m[0] === "\n" || !ABBR.test(word)) { end = to + m.index + (m[0] === "\n" ? 0 : m[0].length); break; }
    }
    return { start, end };
  }

  /** Each cite in the text: [{ sentence, claim, cite, ref, start }] (claim is the sentence without its cites) */
  function claims(textIn) {
    const text = str(textIn);
    const hits = [];
    const add = (m, raw) => { if (!hits.some(h => m.index < h.end && h.start < m.index + m[0].length)) hits.push({ start: m.index, end: m.index + m[0].length, cite: m[0], raw }); };
    for (const m of text.matchAll(TAG_RE)) add(m, m[1]);
    for (const m of text.matchAll(PAREN_RE)) add(m, m[1]);
    for (const m of text.matchAll(BARE_RE)) add(m, m[1]);
    hits.sort((a, b) => a.start - b.start);
    return hits.map(h => {
      // A cite right after a sentence ("... on March 2. #[Exhibit 1, Pg 1]") supports that sentence
      const lead = text.slice(0, h.start).match(/[.!?]["”')]*\s*$/);
      const { start, end } = lead && lead.index > 0
        ? { start: sentenceAround(text, lead.index, lead.index).start, end: h.end }
        : sentenceAround(text, h.start, h.end);
      const sentence = squash(text.slice(start, end));
      const claim = squash(sentence.replace(TAG_RE, "").replace(PAREN_RE, "").replace(BARE_RE, "").replace(/\s+([.,;:])/g, "$1").replace(/\(\s*\)/g, "").replace(/,\s*([.;:])/g, "$1"));
      return { sentence, claim, cite: h.cite, ref: refOf(h.raw), start: h.start };
    }).filter(c => c.claim.length >= 8);
  }

  /** The page a cite points at: { label, text } or { error } */
  function target(caseData, ref) {
    const B = browser();
    const d = B.find(caseData, ref);
    if (!d) return { error: `No document "${ref.replace(/,\s*Pg.*$/, "")}" in the case.` };
    const pg = (str(ref).match(/,\s*Pg\s*(\d+)/i) || [])[1];
    if (pg && Number(pg) > d.doc.pages.length) return { error: `${d.ref} has ${d.doc.pages.length} page${d.doc.pages.length === 1 ? "" : "s"}, so there is no Pg ${pg}.` };
    const got = B.read(caseData, d.ref, { pages: pg ? [Number(pg)] : ["1-3"] });
    const text = (got.read || []).map(r => (got.read.length > 1 ? `=== ${r.label} ===\n` : "") + r.text).join("\n\n").trim();
    return { label: pg ? `${d.ref}, Pg ${pg}` : d.ref, text };
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "record_cite",
      strict: true,
      schema: {
        type: "object", additionalProperties: false,
        properties: {
          verdict: { type: "string", enum: ["supported", "partly", "not_supported"] },
          quote: { type: "string" },
          reason: { type: "string" }
        },
        required: ["verdict", "quote", "reason"]
      }
    }
  };

  function messages(claim, page) {
    return [
      { role: "system", content: [
        "You check one sentence of a court filing against the page it cites.",
        "supported: the page itself says what the sentence claims. partly: the page says some of it, or says it less strongly. not_supported: the page doesn't say it.",
        "Judge only what is written on the page, not what is likely or true elsewhere.",
        "quote: copy the words on the page that support the sentence, exactly as written (one or two sentences). Leave it empty for not_supported.",
        "reason: one plain sentence, e.g. what the page says instead.",
        "Reply with JSON only."
      ].join("\n") },
      { role: "user", content: `Sentence in the filing:\n${claim.claim}\n\nIt cites: ${page.label}\n\n=== ${page.label} ===\n${page.text}` }
    ];
  }

  const norm = s => squash(str(s).toLowerCase().replace(/[“”"]/g, '"').replace(/[‘’']/g, "'").replace(/[^\w\s'"]/g, " "));
  /** The model's answer, kept honest: a supporting quote must be on the page */
  function verify(answer, pageText) {
    const a = answer || {};
    const verdict = VERDICTS[a.verdict] && ["supported", "partly", "not_supported"].includes(a.verdict) ? a.verdict : "unverified";
    const quote = squash(a.quote);
    const reason = squash(a.reason);
    if (verdict === "not_supported") return { verdict, quote: "", reason };
    if (verdict === "unverified") return { verdict, quote: "", reason: reason || "The reply couldn't be read." };
    const q = norm(quote);
    if (q.length < 8 || !norm(pageText).includes(q)) return { verdict: "unverified", quote: "", reason: `The model said ${VERDICTS[verdict].toLowerCase()}, but its quote isn't on the page, so this wasn't confirmed. Read the page yourself.` };
    return { verdict, quote, reason };
  }

  function summary(results) {
    const n = k => (results || []).filter(r => r.verdict === k).length;
    const total = (results || []).length;
    if (!total) return "No record citations found in this draft.";
    const bits = [`${n("supported")} of ${total} supported`];
    for (const k of ["partly", "not_supported", "bad_cite", "unverified", "no_text"]) if (n(k)) bits.push(`${n(k)} ${VERDICTS[k].toLowerCase()}`);
    return bits.join(", ");
  }
  const problems = results => (results || []).filter(r => PROBLEMS.has(r.verdict));

  return { VERDICTS, claims, refOf, target, SCHEMA, messages, verify, summary, problems };
});
