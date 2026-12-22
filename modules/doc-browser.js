// Shared module: DocBrowser
// Lets the AI look through the case's documents the way a person does at a file cabinet, whatever their format:
// list the documents by title (like `ls`), outline one (its headings and numbered items, page by page), read the
// pages it picks, and search all of them for exact words (like `grep`). browse() runs that as a small tool loop
// until the model calls its answer tool, and keeps every page it read, so what it quotes can be checked against
// those pages. Used by Find response (find-item-response.js) and the chat agent's tools
// (agent-tool-doc-browser.js). Pure logic (no DOM): the browser reaches it as window.DocBrowser, tests via require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocBrowser = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const store = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const refs = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const finder = () => (isNode ? require("./response-finder") : self.ResponseFinder);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const kinds = () => (isNode ? require("./doc-kinds") : self.DocKinds || null);
  const modelJson = () => (isNode ? require("./model-json") : self.ModelJSON);
  // Page digests (#546): a short summary of each page written in the background, shown when there is one
  const digests = () => (isNode ? require("./page-digests") : self.PageDigests || null);
  const digestOf = (caseData, pg) => { const D = digests(); return D ? D.digestOf(caseData, pageText(pg)) : ""; };

  const MAX_READ_CHARS = 12000;   // page text returned in one read
  const MAX_OUTLINE_PAGES = 40;   // pages outlined in one call
  const MAX_HEADS = 8;            // headings listed per page
  const MAX_HITS = 30;            // search hits returned
  const MAX_STEPS = 10;           // tool calls before the model must answer

  const str = v => (v == null ? "" : String(v));
  const clip = (text, max) => { const t = str(text).replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));
  const lines = text => str(text).split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);

  // --- Documents ---------------------------------------------------------------------------------

  /** Every document with pages, in the order a person would look: complaint, answer, discovery, exhibits. */
  function documents(caseData) {
    const S = store();
    const out = [];
    // index: its place among its kind, as the page viewer takes it
    const add = (doc, ref, kind, index = 0) => { if (doc && Array.isArray(doc.pages) && doc.pages.length) out.push({ ref, kind, doc, index }); };
    add(S.complaint ? S.complaint(caseData) : null, "Complaint", "complaint");
    add(S.answer(caseData), "Answer", "answer");
    S.discovery(caseData).forEach((doc, i) => add(doc, refs().discoveryLabel(doc, i), "discovery", i));
    S.exhibits(caseData).forEach((doc, i) => add(doc, str(doc.id) || `Exhibit ${i + 1}`, "exhibit", i));
    return out;
  }

  const CAPTION = /^(?:in the\b|state of\b|county of\b|commonwealth\b|united states\b|civil action|case no|case number|file no|index no|docket|(?:plaintiffs?|defendants?|petitioners?|respondents?)[,.:;]?$|vs?\.?$|v\.$|[)(:§]+$|comes now|now comes)/i;
  const TITLE_WORDS = /\b(?:responses?|answers?|interrogator|requests?|complaint|petition|motion|affidavit|notice|order|objections?|admissions?|production|deposition|subpoena|letter|declaration|brief|memorandum|summons|judgment|transcript|invoice|contract|agreement|report)\b/i;

  /** A document's title as its first page states it ("DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST INTERROGATORIES"). */
  function titleOf(doc) {
    const top = lines(pageText(doc && doc.pages && doc.pages[0])).slice(0, 45);
    const caps = l => /[A-Z]/.test(l) && l === l.toUpperCase() && /[A-Z]{3}/.test(l);
    const ok = l => l.length >= 8 && l.length <= 160 && !CAPTION.test(l);
    const title = top.find(l => ok(l) && caps(l) && TITLE_WORDS.test(l))
      || top.find(l => ok(l) && TITLE_WORDS.test(l) && l.length <= 100)
      || top.find(l => ok(l) && caps(l));
    return clip(title || doc.userDesc || doc.description || "", 140);
  }

  // What kind of paper it looks like (#1199) and the tool that reads it, unless it was read or marked "not this"
  const looksLike = doc => { const K = kinds(), s = K && K.suggest(doc); return s ? { looksLike: `${s.label}; the ${s.tool} tool reads it into ${s.area}` } : {}; };
  /** The documents, like `ls`: [{ ref, kind, title, file, from, pages, opening }]. `kind` narrows the list. */
  // The list a page at a time (#1331): a case in the middle of discovery has hundreds of documents, more than one
  // answer holds. Fifty come at once, with how many there are and how to ask for the rest or narrow them.
  const LIST_PAGE = 50;
  function listPage(caseData, a = {}) {
    const all = list(caseData, { kind: a.kind });
    const want = String(a.query || "").toLowerCase().split(/\s+/).filter(Boolean);
    const matches = want.length ? all.filter(d => { const t = `${d.ref} ${d.title} ${d.file} ${d.description || ""} ${d.from || ""} ${d.looksLike || ""} ${d.firstPage || d.opening || ""}`.toLowerCase(); return want.every(w => t.includes(w)); }) : all;
    const start = Math.max(1, Math.floor(Number(a.from)) || 1);
    const asked = Math.floor(Number(a.limit));
    const size = Math.min(200, asked > 0 ? asked : LIST_PAGE);
    const documents = matches.slice(start - 1, start - 1 + size);
    const out = { total: all.length };
    if (want.length) out.matched = matches.length;
    if (documents.length < matches.length) {
      out.from = start;
      out.shown = documents.length;
      const next = start + documents.length;
      if (next <= matches.length) out.more = `${matches.length - next + 1} more documents: call list_documents again with from: ${next}${want.length ? " and the same query" : ", or narrow the list with a query or a kind"}. find_in_documents searches the words of all of them at once.`;
    }
    out.documents = documents;
    return out;
  }

  function list(caseData, { kind } = {}) {
    const F = finder();
    return documents(caseData).filter(d => !kind || d.kind === kind).map(d => {
      const from = F.docSide(d.doc, caseData);
      return {
        ref: d.ref,
        kind: d.kind,
        title: titleOf(d.doc),
        file: str(d.doc.sourceFile || d.doc.fileName || d.doc.name),
        ...(d.doc.userDesc || d.doc.description ? { description: clip(d.doc.userDesc || d.doc.description, 160) } : {}),
        ...(from.side ? { from: `${side().possessive(from.side)} ${from.kind === "requests" ? "requests" : "responses"}` } : {}),
        pages: d.doc.pages.length,
        ...looksLike(d.doc),
        ...(digestOf(caseData, d.doc.pages[0]) ? { firstPage: digestOf(caseData, d.doc.pages[0]) } : { opening: clip(pageText(d.doc.pages[0]), 140) })
      };
    });
  }

  /** The document a tool call names: its ref ("Discovery 2", "Answer", "Exhibit 3", "3"), id or file name. */
  function find(caseData, wanted) {
    // "Exhibit 3, Pg 2", "Ex. 3", "Exhibit #3", "Discovery No. 2" all name the same document
    const needle = str(wanted).trim().replace(/,?\s*(?:pgs?|pages?)\.?\s*\d+.*$/i, "").toLowerCase()
      .replace(/^ex(?:h|hibit)?\.?\s*(?=[#\d]|no\b)/, "exhibit ").replace(/^([a-z]+)\s*(?:#|no\.?)\s*(\d+)$/, "$1 $2").replace(/\s+/g, " ").trim();
    if (!needle) return null;
    const all = documents(caseData);
    const file = d => str(d.doc.sourceFile || d.doc.fileName || d.doc.name).toLowerCase();
    return all.find(d => d.ref.toLowerCase() === needle || str(d.doc.id).toLowerCase() === needle)
      || all.find(d => file(d) && file(d) === needle)
      || all.find(d => /^\d+$/.test(needle) && d.kind === "exhibit" && d.ref.toLowerCase() === `exhibit ${needle}`)
      || all.find(d => needle.length >= 3 && (file(d).includes(needle) || titleOf(d.doc).toLowerCase().includes(needle)))
      || null;
  }

  const notFound = (caseData, wanted) => ({ error: `No document "${str(wanted)}". Documents: ${documents(caseData).map(d => d.ref).join(", ") || "none"}.` });

  // --- Outline -----------------------------------------------------------------------------------

  const HEADS = [
    /^(?:(?:first|second|third|fourth|fifth|supplemental|amended)\s+)?(?:request(?:s)?(?:\s+for\s+(?:production|admission))?|interrogator(?:y|ies)|response|answer|objection|supplemental response)s?\b[^.]{0,40}?(?:no\.?|number|#)\s*\d+/i,
    /^(?:count|claim|defen[cs]e|affirmative defen[cs]e)\s+[\divxlc]+\b/i,
    /^\(?\d{1,3}[.)]\s+\S/,
    /^(?:admitted|denied|objection)\b/i
  ];
  const isHead = l => l.length <= 160 && (HEADS.some(re => re.test(l)) || (l.length >= 8 && l.length <= 90 && l === l.toUpperCase() && /[A-Z]{4}/.test(l) && !CAPTION.test(l)));

  /** What is on each page: its headings and numbered items, and how it starts. Like skimming a table of contents. */
  function outline(caseData, wanted, { from, to } = {}) {
    const d = find(caseData, wanted);
    if (!d) return notFound(caseData, wanted);
    const total = d.doc.pages.length;
    const first = Math.max(1, parseInt(from, 10) || 1);
    const last = Math.min(total, parseInt(to, 10) || total, first + MAX_OUTLINE_PAGES - 1);
    const pages = [];
    for (let n = first; n <= last; n++) {
      const ls = lines(pageText(d.doc.pages[n - 1]));
      const heads = ls.filter(isHead).slice(0, MAX_HEADS).map(l => clip(l, 90));
      const digest = digestOf(caseData, d.doc.pages[n - 1]);
      pages.push({ page: n, ...(digest ? { digest } : {}), ...(heads.length ? { headings: heads } : {}), starts: ls.length ? clip(ls.join(" "), digest ? 60 : 120) : "(no text: a scan not read yet)" });
    }
    const out = { ref: d.ref, title: titleOf(d.doc), pageCount: total, pages };
    if (last < total) out.more = `Outlined pages ${first}–${last}. Outline again from page ${last + 1} for the rest.`;
    return out;
  }

  // --- Reading -----------------------------------------------------------------------------------

  /** Page numbers from a list ([3, 4]), a string ("3-5, 8") or a from/to range. */
  function pageNumbers({ pages, from, to }, total) {
    const out = [];
    const add = n => { if (n >= 1 && n <= total && !out.includes(n)) out.push(n); };
    // "3", "3-5", "Pg 3", "pages 3 and 5", "3 through 5": every number or range named
    const parts = (Array.isArray(pages) ? pages : [pages]).map(p => str(p)).filter(p => p.trim());
    parts.forEach(p => {
      p = p.replace(/^.*?\b(?:pgs?|pages?)\.?\s*/i, ""); // "Discovery 2, Pg 3" → "3"
      const re = /(\d+)(?:\s*(?:-|–|—|to|through|thru)\s*(\d+))?/gi;
      let m;
      while ((m = re.exec(p))) {
        if (m[2]) for (let n = +m[1]; n <= Math.min(+m[2], +m[1] + 60); n++) add(n);
        else add(+m[1]);
      }
    });
    // Pages asked for that don't exist read nothing (never page 1 instead); from/to applies only when no pages were named
    if (!out.length && !parts.length) {
      const a = Math.max(1, parseInt(from, 10) || 1);
      const b = Math.min(total, parseInt(to, 10) || a);
      for (let n = a; n <= b; n++) add(n);
    }
    return out;
  }

  /**
   * The text of the pages asked for, each headed with the label a citation uses ("Discovery 2, Pg 3"). `read`
   * lists those pages as { label, text, from } so the caller can check a quote against what was actually read.
   */
  function read(caseData, wanted, args = {}) {
    const d = find(caseData, wanted);
    if (!d) return { ...notFound(caseData, wanted), read: [] };
    const from = finder().docSide(d.doc, caseData);
    const fromText = from.side ? `${side().possessive(from.side)} ${from.kind === "requests" ? "requests" : "responses"}` : "";
    const nums = pageNumbers(args, d.doc.pages.length);
    let text = "";
    const got = [];
    for (const n of nums) {
      const body = pageText(d.doc.pages[n - 1]).trim();
      const label = `${d.ref}, Pg ${n}`;
      const block = `=== ${label} ===${fromText ? ` (from: ${fromText})` : ""}\n${body || "(no text on this page: a scan not read yet)"}\n\n`;
      if (text && text.length + block.length > MAX_READ_CHARS) break;
      text += block.length > MAX_READ_CHARS ? `${block.slice(0, MAX_READ_CHARS)}…\n` : block;
      got.push({ label, text: body, from: fromText });
    }
    const out = { ref: d.ref, pageCount: d.doc.pages.length, text: text.trim(), read: got };
    if (got.length < nums.length) out.more = `Stopped after ${got.length} page${got.length === 1 ? "" : "s"} to keep this short. Read page ${nums[got.length]} next.`;
    if (!nums.length) out.error = `No such page. ${d.ref} has ${d.doc.pages.length} page${d.doc.pages.length === 1 ? "" : "s"}.`;
    return out;
  }

  // --- Searching ---------------------------------------------------------------------------------

  /** Lines that contain the words asked for, across every document (or one), with the page each is on. */
  function search(caseData, query, { ref, max = MAX_HITS } = {}) {
    const q = str(query).toLowerCase().replace(/[“”"]/g, "").trim();
    if (!q) return { error: "Give the words to look for." };
    // Every word counts, numbers too ("REQUEST NO. 4" must not match No. 1–40); a number matches as a whole number
    const terms = q.split(/\s+/).map(t => t.replace(/^[^\w#$]+|[^\w%]+$/g, "")).filter(t => t.length > 1 || /\d/.test(t));
    const has = (low, t) => (/^\d+$/.test(t) ? new RegExp(`(^|\\D)${t}(\\D|$)`).test(low) : low.includes(t));
    const exact = low => { let i = low.indexOf(q); while (i >= 0) { if (!/\d/.test(q.slice(-1)) || !/\d/.test(low[i + q.length] || "")) return true; i = low.indexOf(q, i + 1); } return false; };
    let docs = documents(caseData);
    if (ref) { const d = find(caseData, ref); if (!d) return notFound(caseData, ref); docs = [d]; }
    const hits = [];
    let total = 0;
    for (const d of docs) {
      d.doc.pages.forEach((pg, i) => {
        lines(pageText(pg)).forEach(l => {
          const low = l.toLowerCase();
          if (!(exact(low) || (terms.length > 1 && terms.every(t => has(low, t))))) return;
          total++;
          if (hits.length < max) hits.push({ page: `${d.ref}, Pg ${i + 1}`, line: clip(l, 200) });
        });
      });
    }
    const out = { query: str(query), hits, total, ...(total > hits.length ? { more: `${total - hits.length} more lines match. Search for more exact words, or in one document.` } : {}) };
    // A small model often searches with its own words, not the document's: when nothing matches exactly, the
    // pages that share the most of those words (word endings ignored) are offered instead
    if (!total) {
      const closest = closestPages(docs, q);
      if (closest.length) {
        out.closest = closest;
        out.note = "No line has those exact words. These pages share the most of them; read_pages to check, or search again with words from a page.";
      }
      const D = digests();
      const byDigest = D ? D.search(caseData, q, { max: 6, ref: ref ? docs[0].ref : "" }) : [];
      if (byDigest.length) {
        out.digests = byDigest.map(h => ({ page: `${h.ref}, Pg ${h.page}`, digest: h.digest }));
        if (!out.note) out.note = "No line has those exact words. These pages' digests mention them; read_pages to check.";
      }
    }
    return out;
  }

  const STOP = new Set("the a an and or of to in on at by for with from as is was were be been are it its that this these those their there his her he she they them we our you your i my me not no do does did has have had any all each which who whom what when where why how than then into upon about".split(" "));
  /** A word without its common endings, so "paid", "pays" and "paying" meet */
  const stem = w => w.replace(/(ings?|edly|ed|es|s|ly|ment|ments)$/, "").replace(/(.)\1$/, "$1") || w;
  const words = text => (str(text).toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 2 && !STOP.has(w)).map(stem);

  /** Pages ranked by how many of the query's words they share (rarer words count more), best line of each. */
  function closestPages(docs, query, max = 6) {
    const terms = [...new Set(words(query))];
    if (!terms.length) return [];
    const pages = [];
    docs.forEach(d => d.doc.pages.forEach((pg, i) => pages.push({ d, i, text: pageText(pg) })));
    if (!pages.length) return [];
    pages.forEach(p => { p.bag = new Set(words(p.text)); });
    const df = Object.fromEntries(terms.map(t => [t, pages.filter(p => p.bag.has(t)).length]));
    const weight = t => Math.log(1 + pages.length / (1 + df[t]));
    const scored = pages.map(p => {
      const matched = terms.filter(t => p.bag.has(t));
      return { p, matched, score: matched.reduce((n, t) => n + weight(t), 0) };
    }).filter(x => x.matched.length && (terms.length === 1 || x.matched.length >= Math.min(2, terms.length)));
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, max).map(({ p, matched }) => {
      const best = lines(p.text).map(l => ({ l, n: new Set(words(l).filter(w => matched.includes(w))).size })).sort((a, b) => b.n - a.n)[0];
      return { page: `${p.d.ref}, Pg ${p.i + 1}`, line: clip(best ? best.l : p.text, 200), shares: matched.length, of: terms.length };
    });
  }

  // --- Tools and the browsing loop ---------------------------------------------------------------

  const fn = (name, description, properties, required = []) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
  const TOOLS = [
    fn("list_documents", "Lists the case's documents, like `ls`: each one's ref, title from its first page, who it is from when its title says so, page count and opening words, and what kind of paper it looks like when a reader tool fits it (looksLike). Start here.",
      { kind: { type: "string", enum: ["complaint", "answer", "discovery", "exhibit"], description: "Only this kind of document." },
        query: { type: "string", description: "Only documents whose title, file name, description or opening words have all of these words." },
        from: { type: "integer", description: "A long list comes 50 at a time: start at this one for the next page." }, limit: { type: "integer" } }),
    fn("outline_document", "Skims one document: for each page, its headings and numbered items (\"REQUEST NO. 3\", \"12. Denied.\") and how it starts. Use it to find the pages worth reading.",
      { document: { type: "string", description: "The document's ref from list_documents, e.g. \"Discovery 2\" or \"Answer\"." }, fromPage: { type: "integer" }, toPage: { type: "integer" } }, ["document"]),
    fn("read_pages", "Reads the full text of pages of one document, each headed with its citation label (\"Discovery 2, Pg 3\").",
      { document: { type: "string" }, pages: { type: "array", items: { type: "integer" }, description: "Page numbers, e.g. [3, 4]." } }, ["document", "pages"]),
    fn("find_in_documents", "Searches every document (or one) for exact words, like `grep`: the lines that contain them and the page each is on. When no line has the exact words, it lists the pages that share the most of them.",
      { query: { type: "string", description: "Words that would appear on the page, e.g. \"REQUEST FOR ADMISSION NO. 4\" or a phrase from the request." }, document: { type: "string", description: "Only this document." } }, ["query"])
  ];

  // Offered only when search by meaning is on (an embedding model is set, meaning-search.js)
  const MEANING_TOOL = fn("search_meaning", "Finds the pages closest in MEANING to a question or description, even when they use other words (\"when did they first know about the leak\"). Returns the best pages with a line from each. Start here when you don't know the document's exact words, then read_pages.",
    { query: { type: "string", description: "What you're looking for, in plain words." }, document: { type: "string", description: "Only this document." } }, ["query"]);
  const MEANING_GUIDE = "search_meaning finds pages by what they mean, not their exact words: use it first when you're not sure how the document words it, then read_pages on the best hits.";

  const GUIDE = [
    "You can look through the case's documents like files on a disk. Documents come in many formats, so don't guess where things are: look.",
    "1. list_documents to see what there is. 2. outline_document on the likely ones to see what is on each page. 3. read_pages on the pages that look right, and the next page when a passage runs on. find_in_documents finds exact words in every document at once.",
    "A page's digest (when there is one) is a short summary to help you choose pages; it is not evidence. Read the page before you quote it. Only quote words from pages you have read."
  ].join("\n");

  /** Runs one browse tool. `seen` collects every page read, keyed by label. */
  function runTool(caseData, name, args, seen) {
    const a = args || {};
    if (name === "list_documents") return listPage(caseData, a);
    if (name === "outline_document") return outline(caseData, a.document, { from: a.fromPage, to: a.toPage });
    if (name === "find_in_documents") return search(caseData, a.query, { ref: a.document });
    if (name === "read_pages") {
      const r = read(caseData, a.document, { pages: a.pages, from: a.fromPage, to: a.toPage });
      (r.read || []).forEach(p => seen && seen.set(p.label, p));
      const { read: _pages, ...rest } = r;
      return rest;
    }
    return { error: `Unknown tool ${name}.` };
  }

  /** A short line for what a tool call is doing, for progress messages. */
  function describe(name, a = {}) {
    if (name === "list_documents") return "listing the documents";
    if (name === "outline_document") return `skimming ${str(a.document)}`;
    if (name === "read_pages") return `reading ${str(a.document)}, Pg ${(Array.isArray(a.pages) ? a.pages : [a.pages]).filter(x => x != null).join(", ")}`;
    if (name === "find_in_documents") return `searching for “${clip(a.query, 40)}”`;
    if (name === "search_meaning") return `searching by meaning for “${clip(a.query, 40)}”`;
    return name;
  }

  /** JSON in a text reply ("```json {…} ```" or bare), or null. */
  function jsonIn(text) {
    const t = str(text).replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "").replace(/^[\s\S]*<\/(?:think|thinking|reasoning)>/i, "").replace(/```(?:json)?/gi, "").trim();
    const start = t.indexOf("{");
    const end = t.lastIndexOf("}");
    if (start >= 0 && end > start) try { return JSON.parse(t.slice(start, end + 1)); } catch {}
    // A small model's slips (trailing comma, a line break in a string, curly quotes, cut off mid-list): repaired,
    // so a reply cut off inside its list keeps its finished items instead of one inner item looking like the reply
    const r = modelJson().read(text);
    if (r && r.value && typeof r.value === "object" && !Array.isArray(r.value)) return r.value;
    if (start < 0) return null;
    // More than one object, or prose after it: the first whole object
    for (let i = start; i >= 0 && i < t.length; i = t.indexOf("{", i + 1)) {
      let depth = 0, inStr = false, esc = false;
      for (let j = i; j < t.length; j++) {
        const ch = t[j];
        if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) { try { return JSON.parse(t.slice(i, j + 1)); } catch { break; } }
      }
    }
    return null;
  }

  const parseArgs = raw => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(str(raw) || "{}"); } catch { return {}; } };

  /**
   * Lets the model browse until it calls the answer tool. `call(messages, tools)` sends one chat request and
   * resolves with the assistant message ({ content, tool_calls }). Resolves with { answer, read, steps }: answer is
   * the answer tool's arguments (null when the model never gave one), read the pages it read ({ label, text, from }).
   * `seed` names likely pages so a weak model has somewhere to start; `stopped()` ends it early. With
   * `nativeTools: false` (a provider that can't take tools) the tools are described in the prompt and the model
   * replies with one JSON object per step, {"tool": …, "args": {…}}, instead of tool calls.
   */
  // extraTools: more tools in the same { type: "function", function } form, answered by runExtra(name, args);
  // describeExtra(name, args) gives their progress line.
  // documents: false offers only the extra tools (the mock trial's jury room can't see the case file).
  // meaning(query, { ref }) resolves with meaningSearch()'s { hits, missing, note }: when given, search_meaning is
  // offered beside the other document tools.
  async function browse({ caseData, call, system, user, answer, maxSteps = MAX_STEPS, seed, onStep, stopped, nativeTools = true, extraTools = [], runExtra = null, describeExtra = null, documents: withDocs = true, meaning = null }) {
    const seen = new Map();
    const answerTool = fn(answer.name, answer.description, answer.schema.properties, answer.schema.required || Object.keys(answer.schema.properties));
    const extraNames = new Set(extraTools.map(t => t.function.name));
    const byMeaning = withDocs && typeof meaning === "function";
    const tools = [...(withDocs ? TOOLS : []), ...(byMeaning ? [MEANING_TOOL] : []), ...extraTools, answerTool];
    const opening = withDocs ? [user, "", "Documents in the case:", JSON.stringify(list(caseData))] : [user];
    if (seed && seed.length) opening.push("", `Pages that mention it most (a start, not the only place to look): ${seed.join(", ")}`);
    const asJson = nativeTools ? "" : [
      "",
      "Each turn, reply with exactly one JSON object and nothing else: {\"tool\": \"<name>\", \"args\": {…}}. The tools:",
      ...tools.map(t => `- ${t.function.name}(${Object.keys(t.function.parameters.properties).join(", ")}): ${t.function.description}`),
      `The result of each comes back as the next message. Finish with {"tool": "${answer.name}", "args": {${Object.keys(answer.schema.properties).map(k => `"${k}": …`).join(", ")}}}.`
    ].join("\n");
    const messages = [
      { role: "system", content: `${system}\n\n${withDocs ? `${GUIDE}\n${byMeaning ? `${MEANING_GUIDE}\n` : ""}` : ""}When you are sure, call ${answer.name} with the result. If you have looked and it isn't there, call ${answer.name} saying so.${asJson}` },
      { role: "user", content: opening.join("\n") }
    ];
    let steps = 0;
    let nudged = false;
    for (let turn = 0; turn < maxSteps + 2; turn++) {
      if (stopped && stopped()) break;
      if (steps >= maxSteps) messages.push({ role: "user", content: `That's enough looking. Call ${answer.name} now with what you found.` });
      const msg = await call(messages, nativeTools ? (steps >= maxSteps ? [answerTool] : tools) : undefined);
      let calls = (msg && Array.isArray(msg.tool_calls)) ? msg.tool_calls : [];
      const json = calls.length ? null : jsonIn(msg && msg.content);
      if (json && typeof json.tool === "string") calls = [{ id: `json_${turn}`, function: { name: json.tool, arguments: json.args || {} }, viaText: true }];
      messages.push({ role: "assistant", content: (msg && msg.content) || null, ...(calls.length && !calls[0].viaText ? { tool_calls: calls } : {}) });
      if (!calls.length) {
        if (json) return { answer: json, read: [...seen.values()], steps };
        if (nudged) break;
        nudged = true;
        messages.push({ role: "user", content: nativeTools ? `Use the tools: ${tools.filter(t => t !== answerTool).map(t => t.function.name).join(", ")}, then ${answer.name}.` : `Reply with one JSON object: {"tool": "list_documents", "args": {}} or another tool.` });
        continue;
      }
      for (const c of calls) {
        const name = c.function && c.function.name;
        const args = parseArgs(c.function && c.function.arguments);
        if (name === answer.name) return { answer: args, read: [...seen.values()], steps };
        steps++;
        const extra = extraNames.has(name) && runExtra;
        if (onStep) onStep(extra && describeExtra ? describeExtra(name, args) : describe(name, args), name, args);
        let result;
        try {
          if (byMeaning && name === "search_meaning") result = await meaning(args.query, { ref: args.document });
          else result = extra ? await runExtra(name, args) : runTool(caseData, name, args, seen);
        }
        catch (err) { result = { error: err.message || String(err) }; }
        if (c.viaText) messages.push({ role: "user", content: `Result of ${name}:\n${JSON.stringify(result)}` });
        else messages.push({ role: "tool", tool_call_id: c.id || `call_${steps}`, content: JSON.stringify(result) });
      }
    }
    return { answer: null, read: [...seen.values()], steps };
  }

  return { MAX_READ_CHARS, MAX_STEPS, TOOLS, GUIDE, MEANING_TOOL, MEANING_GUIDE, documents, titleOf, list, find, outline, read, search, runTool, describe, browse, jsonIn };
});
