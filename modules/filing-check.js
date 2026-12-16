// Shared module: FilingCheck
// "Check against the filings": every request, response and complaint fact in the case should say what the filed
// documents say, word for word. Two passes:
//   ruleChecks()  no AI. Things that can't be right on their face: a status the response contradicts, a response
//                 with no status, the same request listed twice, a response that is the request repeated or
//                 that names another request's number.
//   per item      the AI reads the filed pages most likely to hold the item and quotes what they say. Its quotes
//                 are only believed when they are on the page it names (whitespace and quote marks aside), so it
//                 can't put words in the case that aren't in a filing. A real difference becomes a proposed fix;
//                 anything else odd it notices becomes a question for the user.
// Nothing is written until apply() is called with a finding the user (or the agent, when told to) accepted.
//
// Dual-format, no DOM code: require()d in tests, imported as a module in the browser (sets window.FilingCheck).
// check-filings.js draws the review; agent-tool-filing-check.js lets the agent run it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FilingCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const caseDocs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const responses = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const ingest = () => (isNode ? require("./discovery-ingest") : self.DiscoveryIngest);
  const refs = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const finder = () => (isNode ? require("./response-finder") : self.ResponseFinder);

  const KINDS = ["admissions", "interrogatories", "documentRequests"];
  const MAX_PAGES = 4;
  const MAX_PAGE_CHARS = 8000;
  const str = (v) => String(v == null ? "" : v).trim();
  // true, "true", "yes" (a small model may write a yes/no as text; "false" must stay false)
  const yes = (v) => v === true || /^(true|yes|y|1)$/i.test(String(v == null ? "" : v).trim());
  const STOP = new Set("the and that this with from your you for have has was were are any all each which what when where their there them they shall state identify describe please document documents request admit".split(" "));
  const words = (text) => (str(text).toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter(w => !STOP.has(w));

  /** Text compared the way a quote is checked: one space for any run of whitespace, plain quote marks and dashes. */
  function flat(text) {
    return str(text)
      .replace(/[‘’‛′]/g, "'").replace(/[“”‟″]/g, '"')
      .replace(/[‐-―−]/g, "-").replace(/-\s*\n\s*/g, "-")
      .replace(/\s+/g, " ").trim();
  }
  /** Looser still, for "is this the same thing": case, punctuation and spacing ignored. */
  const loose = (text) => flat(text).toLowerCase().replace(/[^a-z0-9]+/g, "");

  /** Whether a quote is really on a page. */
  const onPage = (quote, pageText) => {
    const q = flat(quote);
    if (!q) return false;
    if (flat(pageText).includes(q)) return true;
    // A word split by a hyphen at the end of a line ("admit-" / "ted"), as the model would copy it whole
    return flat(str(pageText).replace(/([a-z])-[ \t]*\r?\n[ \t]*([a-z])/g, "$1$2")).includes(q);
  };

  const listOf = (caseData, kind) => (caseData && Array.isArray(caseData[responses().KINDS[kind].listKey]) ? caseData[responses().KINDS[kind].listKey] : []);
  const textOf = (kind, item) => str(kind === "admissions" ? item.event : item.text);

  /** A chronology fact only counts as filed when it came from a filing: served, numbered, sourced or from the complaint. */
  function fromFilings(kind, item) {
    if (!item || typeof item !== "object" || !textOf(kind, item)) return false;
    if (kind !== "admissions") return true;
    // (every fact has a side once the case is loaded, so that alone says nothing)
    return !!(/^(?:please\s+)?admit\b/i.test(textOf(kind, item)) || responses().storedNumber(item) || item.requestSource || item.responseSource || Number(item.complaintParagraph) > 0 || str(item.response));
  }

  /** Every item the check covers: { kind, index }. */
  function items(caseData, kinds = KINDS) {
    const out = [];
    kinds.forEach(kind => listOf(caseData, kind).forEach((item, index) => { if (fromFilings(kind, item)) out.push({ kind, index }); }));
    return out;
  }

  /** "Request for admission No. 3", "Interrogatory No. 2", "Complaint ¶12", or the fact's first words. */
  function itemLabel(caseData, kind, index) {
    const item = listOf(caseData, kind)[index] || {};
    const k = responses().KINDS[kind];
    const n = kind === "admissions" ? responses().storedNumber(item) : responses().servedNumbers(listOf(caseData, kind), caseData.partyRole)[index];
    if (kind === "admissions" && !n) {
      const para = Number(item.complaintParagraph);
      const lead = textOf(kind, item).slice(0, 50) + (textOf(kind, item).length > 50 ? "…" : "");
      return para > 0 ? `Complaint ¶${para}: "${lead}"` : `"${lead}"`;
    }
    return `${kind === "admissions" ? "Request for admission" : k.itemLabel} No. ${n}`;
  }

  // --- Pass 1: no AI ------------------------------------------------------------------------------

  /**
   * Findings that need no document: [{ kind, index, field, current, proposed?, reason, question? }].
   * A finding with `proposed` is a fix; one with `question: true` is for the user to look at.
   */
  function ruleChecks(caseData, kinds = KINDS) {
    const out = [];
    const role = caseData && caseData.partyRole;
    kinds.forEach(kind => {
      const list = listOf(caseData, kind);
      const statuses = responses().KINDS[kind].statuses;
      const seen = new Map();
      const numbers = kind === "admissions" ? list.map(it => responses().storedNumber(it)) : responses().servedNumbers(list, role);
      list.forEach((item, index) => {
        if (!fromFilings(kind, item)) return;
        const text = textOf(kind, item);
        const response = str(item.response);
        const status = str(item.status);
        // The same request twice, on the same side
        const key = `${side().sideOf(item, role)}|${loose(text)}`;
        if (seen.has(key)) out.push({ kind, index, field: "duplicate", question: true, current: text, reason: `Listed twice: the same wording as ${itemLabel(caseData, kind, seen.get(key))}. Delete one, or check that each says what was filed.` });
        else seen.set(key, index);
        if (!response) {
          if (statuses.includes(status) && kind === "admissions") out.push({ kind, index, field: "status", current: status, proposed: "Pending", reason: `Marked ${status}, but there's no response that says so.` });
          return;
        }
        if (loose(response) === loose(text)) {
          out.push({ kind, index, field: "response", question: true, current: response, reason: "The response is the request repeated; the real response was probably not read in." });
          return;
        }
        // A response that starts with another request's heading belongs to that request
        const other = /^\s*(?:(?:our\s+|plaintiff.s\s+|defendant.s\s+)?response\s+to\s+)?(?:(?:request|interrogatory|rfa|rfp)\s*(?:for\s+[a-z ]{1,40}?\s*)?(?:no\.?|number|#)\s*(\d+))/i.exec(response);
        if (other && numbers[index] && Number(other[1]) !== numbers[index]) {
          out.push({ kind, index, field: "response", question: true, current: response, reason: `The response starts with No. ${other[1]}, but this is No. ${numbers[index]}: it may be another request's response.` });
        }
        // The words decide admitted or denied
        const read = ingest().responseStatusFor(kind, response);
        if (kind === "admissions") {
          if (statuses.includes(read) && read !== status) out.push({ kind, index, field: "status", current: status || "Pending", proposed: read, reason: `The response reads as ${read}, but it's marked ${status || "not yet answered"}.` });
        } else if (!statuses.includes(status) || (read === "Objection" && status !== "Objection" && !/\banswer|subject to|without waiving/i.test(response))) {
          if (statuses.includes(read) && read !== status) out.push({ kind, index, field: "status", current: status || "Pending", proposed: read, reason: `There's a response, but it's marked ${status || "not yet answered"}.` });
        }
      });
    });
    return out;
  }

  // --- Pass 2: the AI reads the filings -------------------------------------------------------------

  /** Every page of the filings (discovery, the answer, the complaint) with its citation label and who it's from. */
  function filedPages(caseData) {
    const store = caseDocs();
    const out = [];
    const add = (doc, label, source) => {
      const from = finder().docSide(doc, caseData);
      (doc && Array.isArray(doc.pages) ? doc.pages : []).forEach((pg, i) => {
        const text = str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));
        if (text) out.push({ label: `${label}, Pg ${i + 1}`, text, source, from, order: out.length });
      });
    };
    store.discovery(caseData).forEach((doc, i) => add(doc, refs().discoveryLabel(doc, i), "discovery"));
    const answer = store.answer(caseData);
    if (answer) add(answer, "Answer", "answer");
    const complaint = store.complaint(caseData);
    if (complaint) add(complaint, "Complaint", "complaint");
    return out;
  }

  /** The cited page labels in a source note ("Source: Discovery 1, Pg 2" or "Answer, Pg 10 ¶3"). */
  function sourceLabels(note) {
    return (str(note).match(/[^,;]+?,\s*Pg\s*\d+/gi) || []).map(s => s.trim().toLowerCase());
  }

  /** The filed pages most likely to hold this item and its response: its own sources first, then by wording and number. */
  function pagesFor(caseData, kind, index) {
    const item = listOf(caseData, kind)[index];
    if (!item) return [];
    const pages = filedPages(caseData);
    const terms = [...new Set(words(textOf(kind, item)))];
    const number = kind === "admissions" ? responses().storedNumber(item) : responses().servedNumbers(listOf(caseData, kind), caseData.partyRole)[index];
    const own = new Set([...sourceLabels(item.requestSource), ...sourceLabels(item.responseSource)]);
    const para = Number(item.complaintParagraph) || 0;
    const scored = pages.map(p => {
      let s = own.has(p.label.toLowerCase()) ? 20 : 0;
      const lower = p.text.toLowerCase();
      if (terms.length) s += 6 * terms.filter(t => lower.includes(t)).length / terms.length;
      if (number && new RegExp(`(?:\\bno\\.?|\\bnumber|#)\\s*${number}\\b`, "i").test(p.text)) s += 2;
      if (para && (p.source === "complaint" || p.source === "answer") && new RegExp(`(?:^|\\n)\\s*${para}\\.\\s|paragraphs?\\s+${para}\\b|¶\\s*${para}\\b`, "i").test(p.text)) s += 5;
      return { p, s };
    }).filter(x => x.s >= 3).sort((a, b) => b.s - a.s || a.p.order - b.p.order);
    const chosen = [];
    for (const { p } of scored) {
      if (chosen.length >= MAX_PAGES) break;
      if (!chosen.includes(p)) chosen.push(p);
      const next = pages[p.order + 1];
      if (next && chosen.length < MAX_PAGES && !chosen.includes(next) && next.label.split(",")[0] === p.label.split(",")[0]) chosen.push(next);
    }
    return chosen.sort((a, b) => a.order - b.order).map(p => ({
      label: p.label,
      from: p.source === "complaint" ? "the complaint" : p.source === "answer" ? "the answer" : (p.from && p.from.side ? `${side().possessive(p.from.side)} ${p.from.kind === "requests" ? "requests" : "responses"}` : ""),
      text: p.text.length > MAX_PAGE_CHARS ? p.text.slice(0, MAX_PAGE_CHARS) + " …" : p.text
    }));
  }

  /** The reply format, wrapped the way LM Studio and other OpenAI-compatible servers require. */
  function buildSchema() {
    const quote = { type: "object", additionalProperties: false, properties: { found: { type: "boolean" }, filed: { type: "string" }, page: { type: "string" } }, required: ["found", "filed", "page"] };
    return {
      type: "json_schema",
      json_schema: {
        name: "filing_check",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: { request: quote, response: quote, problem: { type: "string" } },
          required: ["request", "response", "problem"]
        }
      }
    };
  }

  function buildMessages(caseData, kind, index, pages) {
    const item = listOf(caseData, kind)[index];
    const k = responses().KINDS[kind];
    const servedBy = side().sideOf(item, caseData.partyRole);
    const fact = kind === "admissions" && !responses().storedNumber(item);
    const what = fact ? "a fact from the case's chronology (alleged in the complaint or served as a request for admission)" : `${/^[aeiou]/i.test(k.noun) ? "an" : "a"} ${k.noun}`;
    const system = [
      `You check one item of a lawsuit's case file against the filed documents. The case file must say exactly what the filings say. The item is ${what} served by the ${servedBy === "DEFENDANT" ? "Defendant" : "Plaintiff"}; its response, if any, was written by the other side.`,
      "From the pages below:",
      "- request: find where this item itself is stated in a filing. filed = the full text of it copied character for character from the page, without its heading or number (\"REQUEST NO. 3:\") and without the response. page = that page's label exactly as given. found=false if it is not on these pages.",
      "- response: find the other side's response to it (in their written responses, or for a complaint fact, the answer to that paragraph). filed = the whole response copied character for character, including any objection, without the \"RESPONSE:\" label. found=false if it is not on these pages.",
      "- problem: one sentence on anything else about this item that doesn't make sense against the filings (a different number, the wrong side, a response that answers a different request). \"\" if nothing.",
      "Never correct spelling, never summarize, never fill in what isn't on the page. Copy exactly or say found=false."
    ].join("\n");
    const user = [
      `Item: ${itemLabel(caseData, kind, index)}`,
      `As the case file has it: ${textOf(kind, item)}`,
      `Response as the case file has it: ${str(item.response) || "(none)"}`,
      "",
      ...pages.map(p => `=== ${p.label}${p.from ? ` (${p.from})` : ""} ===\n${p.text}`)
    ].join("\n");
    return [{ role: "system", content: system }, { role: "user", content: user }];
  }

  /**
   * The AI's reply turned into findings, keeping only quotes that are on the page they name. A quote that matches
   * the case file already (ignoring spacing and punctuation) is no finding.
   */
  function findingsFromReply(caseData, kind, index, raw, pages) {
    let r = raw;
    if (typeof r === "string") {
      const read = (typeof module === "object" && module.exports ? require("./model-json") : self.ModelJSON).read(r);
      r = read && read.value && typeof read.value === "object" ? read.value : null;
      if (!r) return [{ kind, index, field: "check", question: true, reason: "The AI's reply couldn't be read." }];
    }
    if (!r || typeof r !== "object") return [];
    const item = listOf(caseData, kind)[index] || {};
    const out = [];
    const pageOf = (label) => pages.find(p => p.label.toLowerCase() === str(label).toLowerCase());
    const check = (part, field, current) => {
      const q = r[part];
      if (!q || typeof q !== "object" || !yes(q.found)) return;
      const filed = str(q.filed).replace(/^\s*(?:response|answer)\s*:\s*/i, "");
      if (!filed) return;
      // The page it names; a small model often names it loosely ("Pg 2"), so else the page shown to it that holds the quote
      const named = pageOf(q.page);
      const page = named && onPage(filed, named.text) ? named : pages.find(p => onPage(filed, p.text));
      if (!page) return; // not really on a page: dropped, never put in the case
      if (loose(filed) === loose(current)) return;
      const finding = { kind, index, field, current, proposed: flat(filed), page: page.label, reason: field === "text" ? `The filing says it differently (${page.label}).` : current ? `The filed response is different (${page.label}).` : `Filed response found (${page.label}).` };
      if (field === "response") {
        const statuses = responses().KINDS[kind].statuses;
        const read = ingest().responseStatusFor(kind, finding.proposed);
        finding.status = statuses.includes(read) ? read : statuses[0];
      }
      out.push(finding);
    };
    check("request", "text", textOf(kind, item));
    check("response", "response", str(item.response));
    const problem = str(r.problem).slice(0, 300);
    if (problem && !/^(none|n\/a|nothing)\.?$/i.test(problem)) out.push({ kind, index, field: "check", question: true, reason: problem });
    return out;
  }

  /** Writes an accepted fix. Returns false if the item is gone or the finding is only a question. */
  function apply(caseData, finding) {
    if (!finding || finding.question || finding.proposed === undefined) return false;
    const item = listOf(caseData, finding.kind)[finding.index];
    if (!item || typeof item !== "object") return false;
    if (finding.field === "text") {
      if (finding.kind === "admissions") item.event = finding.proposed; else item.text = finding.proposed;
      if (finding.page) item.requestSource = finding.page;
    } else if (finding.field === "response") {
      item.response = finding.proposed;
      if (finding.status) item.status = finding.status;
      if (finding.page) item.responseSource = finding.page;
    } else if (finding.field === "status") {
      item.status = finding.proposed;
    } else return false;
    return true;
  }

  return { KINDS, flat, onPage, fromFilings, items, itemLabel, ruleChecks, filedPages, pagesFor, buildSchema, buildMessages, findingsFromReply, apply };
});
