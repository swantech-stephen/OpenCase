// Shared module: ProductionExport
// Builds a document production: one PDF per exhibit, each page Bates-stamped, plus an index of what was produced.
// The app keeps page images (JPEG) and page text, not the uploaded files, so each exhibit's PDF is rebuilt from
// them: a page with an image becomes that image, a text-only page (Word or text files) is set as text.
// Pure logic with no DOM: the browser decodes images and zips the result (export-evidence-zip.js); tests use require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProductionExport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const bates = () => (isNode ? require("./bates-numbering") : self.BatesNumbering);
  const responses = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);

  const LETTER = [612, 792];
  const MARGIN = 36;
  const STAMP_SIZE = 9;
  const TEXT_SIZE = 10;
  const LEADING = 13;
  const WRAP = 92;          // characters per line of a text page at 10pt Helvetica (roughly)

  const str = v => (v == null ? "" : String(v));
  // The file an exhibit came from: kept on the exhibit by older cases, on each page by newer ones ("lease.pdf (Pg 2)")
  const sourceOf = ex => str(ex.sourceFile || (Array.isArray(ex.pages) && ex.pages[0] && ex.pages[0].sourceFile)).replace(/\s*\(Pg \d+\)\s*$/i, "");

  // --- Choosing what to produce ------------------------------------------------------------------

  /**
   * The evidence to produce, in exhibit order:
   * [{ ex, index, label, pages, batesStart, batesEnd, pageBates, fileName, originals }], where fileName is the name of
   * its rebuilt PDF and originals the uploaded files stored for its pages ({ id, name, type, size, sha256 }).
   * `ids` limits it to those exhibit ids; omitted, every exhibit. Bates numbers are the case's own, so the export
   * matches the binder and the document list.
   */
  function plan(caseData, ids) {
    const B = bates();
    const numbers = B.calculateExhibitBates(caseData).exhibits;
    const wanted = Array.isArray(ids) ? new Set(ids) : null;
    return docs().exhibits(caseData).map((ex, index) => {
      const label = ex.id || `Exhibit ${index + 1}`;
      const n = numbers[index] || {};
      const pages = Array.isArray(ex.pages) && ex.pages.length ? ex.pages : [{ rawText: ex.rawText || "" }];
      const pageBates = pages.map((_, p) => (n.pageBates && n.pageBates[p]) || (p === 0 ? n.batesStart || "" : ""));
      const originals = [];
      pages.forEach(page => {
        const o = page && page.original;
        if (o && o.id && !originals.some(x => x.id === o.id)) originals.push(o);
      });
      return { ex, index, label, pages, batesStart: n.batesStart || "", batesEnd: n.batesEnd || "", pageBates, fileName: fileNameFor(label, n, ex), originals };
    }).filter(entry => !wanted || wanted.has(entry.ex.id));
  }

  /** A name that sorts in Bates order and is safe on every system: "PLTF-000001-000003 Exhibit 1 - lease.pdf". */
  function fileNameFor(label, numbers, ex) {
    const source = sourceOf(ex).replace(/\.[a-z0-9]{1,5}$/i, "");
    const range = numbers.batesStart
      ? (numbers.batesEnd && numbers.batesEnd !== numbers.batesStart ? `${numbers.batesStart}-${numbers.batesEnd.replace(/^\D*/, "")}` : numbers.batesStart)
      : "";
    const level = confidentialityOf(ex);
    const name = [range, label, source && source !== label ? `- ${source}` : "", level ? `- ${CONFIDENTIALITY[level].suffix}` : ""].filter(Boolean).join(" ");
    return `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 150)}.pdf`;
  }

  /**
   * The name of an original in the production: the exhibit's Bates name with the original's own extension, and
   * "(2 of 3)" when the exhibit was made from several files. "PLTF-000001-000003 Exhibit 1 - lease.docx".
   */
  function originalNameFor(entry, original, i = 0) {
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(str(original && original.name)) || [])[1];
    const part = entry.originals.length > 1 ? ` (${i + 1} of ${entry.originals.length})` : "";
    const base = entry.fileName.replace(/\.pdf$/i, "");
    const own = str(original && original.name).replace(/\.[a-z0-9]{1,8}$/i, "");
    // Name it after the original when the exhibit's name came from a different file
    const named = entry.originals.length > 1 && own && !base.endsWith(own) ? `${base}${part} - ${own}` : `${base}${part}`;
    return `${named.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 180)}${ext ? `.${ext.toLowerCase()}` : ""}`;
  }

  // --- Producing for their requests for production ------------------------------------------------

  /** An exhibit's lasting key ("Exhibit 2" changes when exhibits are reordered), given to it the first time it's asked. */
  function keyOf(ex) {
    if (!ex.uid) ex.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return ex.uid;
  }

  /**
   * The other side's requests for production, numbered as served, each with the keys of the exhibits marked as
   * responsive to it: [{ number, index, text, response, exhibits }].
   */
  function requests(caseData) {
    const list = (caseData && caseData.documentRequests) || [];
    return responses().entries(caseData, "documentRequests").map(e => ({
      number: e.number,
      index: e.index,
      text: e.text,
      response: e.response,
      exhibits: linkedOf(list[e.index]),
      pages: pagesMapOf(list[e.index]),
      suggestions: suggestionsOf(list[e.index])
    }));
  }

  const linkedOf = item => (item && Array.isArray(item.producedExhibits) ? item.producedExhibits.slice() : []);

  // --- Producing part of an exhibit ----------------------------------------------------------------
  // A request can be answered by some pages of an exhibit (the texts that matter out of a long thread):
  // item.producedPages = { [exhibit key]: [1-based page numbers] }. A key with no entry is produced whole.

  /** Page numbers, sorted and unique, from [2, "4-6", "8"] or "2, 4-6"; [] when none. */
  function cleanPages(pages, max = Infinity) {
    const list = Array.isArray(pages) ? pages : str(pages).split(/[,;]/);
    const out = new Set();
    list.forEach(p => {
      const m = /^\s*(\d+)\s*(?:[-–—]\s*(\d+))?\s*$/.exec(str(p));
      if (!m) return;
      const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
      for (let n = Math.min(a, b); n <= Math.max(a, b) && n - Math.min(a, b) < 2000; n++) if (n >= 1 && n <= max) out.add(n);
    });
    return [...out].sort((x, y) => x - y);
  }

  /** "2–3, 6" for [2, 3, 6] */
  function pagesText(pages) {
    const runs = [];
    cleanPages(pages).forEach(n => {
      const last = runs[runs.length - 1];
      if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]);
    });
    return runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
  }

  const pagesMapOf = item => {
    const map = item && item.producedPages && typeof item.producedPages === "object" ? item.producedPages : {};
    const out = {};
    linkedOf(item).forEach(k => { const p = cleanPages(map[k]); if (p.length) out[k] = p; });
    return out;
  };

  /** Sets the pages of exhibit `key` produced for a request item; null or [] means the whole exhibit. */
  function setPages(item, key, pages) {
    if (!item || !key) return;
    const p = cleanPages(pages);
    const map = { ...(item.producedPages || {}) };
    if (p.length) map[key] = p; else delete map[key];
    if (Object.keys(map).length) item.producedPages = map; else delete item.producedPages;
  }

  /**
   * A plan entry cut down to some of its pages, for a request answered by only those: its own Bates numbers
   * and file name, labelled "Exhibit 2, Pg 3–4". An original can't be split, so it's produced as a PDF of those
   * pages (stamped like the rest). The whole entry when `pages` is empty or covers every page.
   */
  function partOf(entry, pages) {
    const wanted = cleanPages(pages, entry.pages.length);
    if (!wanted.length || wanted.length === entry.pages.length) return entry;
    const idx = wanted.map(n => n - 1);
    const pageBates = idx.map(i => entry.pageBates[i] || "");
    const text = pagesText(wanted);
    const runs = [];
    idx.forEach((i, j) => {
      const last = runs[runs.length - 1];
      if (last && i === idx[j - 1] + 1) last.end = entry.pageBates[i] || last.end;
      else runs.push({ start: entry.pageBates[i] || "", end: entry.pageBates[i] || "" });
    });
    const first = pageBates[0] || "", last = pageBates[pageBates.length - 1] || "";
    return {
      ...entry,
      label: `${entry.label}, Pg ${text}`,
      pages: idx.map(i => entry.pages[i]),
      pageBates,
      pageNumbers: wanted,
      batesStart: first,
      batesEnd: last,
      batesRuns: runs,
      originals: [],
      partial: true,
      fileName: fileNameFor(`${entry.label} Pg ${text.replace(/–/g, "-")}`, { batesStart: first, batesEnd: last }, entry.ex)
    };
  }

  /** The agent's suggested exhibits for a request item that aren't linked yet: [{ key, reason, pages? }]. */
  function suggestionsOf(item) {
    const linked = new Set(linkedOf(item));
    return (item && Array.isArray(item.suggestedExhibits) ? item.suggestedExhibits : [])
      .filter(x => x && x.key && !linked.has(x.key))
      .map(x => {
        const pages = cleanPages(x.pages);
        return pages.length ? { key: x.key, reason: str(x.reason), pages } : { key: x.key, reason: str(x.reason) };
      });
  }

  /**
   * Suggests exhibits for their request numbered `number`: picks [{ key, reason, pages? }], where pages are the
   * page numbers that answer it (omitted: the whole exhibit). They count only once the user
   * accepts them (the Produce dialog, or decideSuggestions). An exhibit already linked, or one the user rejected
   * for this request, is skipped; suggesting one again updates its reason. Returns { ok, request, added, skipped } or { error }.
   */
  function suggestExhibits(caseData, number, picks) {
    const request = requests(caseData).find(r => r.number === Number(number));
    if (!request) return { error: notFound(caseData, number) };
    const item = caseData.documentRequests[request.index];
    const rejected = new Set(Array.isArray(item.rejectedExhibits) ? item.rejectedExhibits : []);
    const list = suggestionsOf(item);
    const added = [], skipped = [];
    for (const p of picks || []) {
      if (!p || !p.key) continue;
      if (request.exhibits.includes(p.key)) { skipped.push({ key: p.key, why: "already linked" }); continue; }
      if (rejected.has(p.key)) { skipped.push({ key: p.key, why: "the user rejected it for this request" }); continue; }
      const reason = str(p.reason).trim().slice(0, 300);
      const pages = cleanPages(p.pages);
      const had = list.find(x => x.key === p.key);
      if (had) {
        had.reason = reason || had.reason;
        if (pages.length) had.pages = pages; else delete had.pages;
        skipped.push({ key: p.key, why: "already suggested (reason and pages updated)" });
        continue;
      }
      list.push(pages.length ? { key: p.key, reason, pages } : { key: p.key, reason });
      added.push(p.key);
    }
    if (list.length) item.suggestedExhibits = list;
    else delete item.suggestedExhibits;
    return { ok: true, request, added, skipped };
  }

  /**
   * The user's decision on suggestions for the request at `index`: `accept` keys become links, `reject` keys are
   * dropped and not suggested again. `accept: "all"` takes every suggestion. Returns { accepted, rejected }.
   */
  function decideSuggestions(caseData, index, { accept = [], reject = [] } = {}) {
    const item = caseData && Array.isArray(caseData.documentRequests) ? caseData.documentRequests[index] : null;
    if (!item) return { accepted: [], rejected: [] };
    const suggested = suggestionsOf(item);
    const pending = suggested.map(x => x.key);
    const take = accept === "all" ? pending : pending.filter(k => (accept || []).includes(k));
    const drop = pending.filter(k => (reject || []).includes(k) && !take.includes(k));
    if (take.length) setResponsive(caseData, index, [...linkedOf(item), ...take]);
    // An accepted suggestion keeps the pages it was made for
    take.forEach(k => setPages(item, k, (suggested.find(x => x.key === k) || {}).pages));
    if (drop.length) item.rejectedExhibits = [...new Set([...(item.rejectedExhibits || []), ...drop])];
    const rest = suggestionsOf(item).filter(x => !take.includes(x.key) && !drop.includes(x.key));
    if (rest.length) item.suggestedExhibits = rest;
    else delete item.suggestedExhibits;
    return { accepted: take, rejected: drop };
  }

  function notFound(caseData, number) {
    const count = requests(caseData).length;
    return count ? `RFP ${number} not found: their requests for production are numbered 1 to ${count}.` : "The case has none of their requests for production.";
  }

  /** Saves which exhibits (by key) answer the request at `index` in caseData.documentRequests. */
  function setResponsive(caseData, index, keys) {
    const item = caseData && Array.isArray(caseData.documentRequests) ? caseData.documentRequests[index] : null;
    if (!item || typeof item !== "object") return false;
    const unique = [...new Set((keys || []).filter(Boolean))];
    if (unique.length) item.producedExhibits = unique;
    else delete item.producedExhibits;
    // Pages of exhibits no longer linked go with them
    if (item.producedPages) Object.keys(item.producedPages).forEach(k => { if (!unique.includes(k)) setPages(item, k, null); });
    return true;
  }

  /**
   * Links exhibits (by key) to their request numbered `number`: added to its links, or in place of them with
   * `replace`; keys in `remove` are taken off. Returns { ok, request, exhibits } or { error }.
   */
  function linkExhibits(caseData, number, keys, { replace = false, remove = [], pages = {} } = {}) {
    const request = requests(caseData).find(r => r.number === Number(number));
    if (!request) return { error: notFound(caseData, number) };
    const drop = new Set(remove || []);
    const next = [...(replace ? [] : request.exhibits), ...(keys || [])].filter(k => !drop.has(k));
    setResponsive(caseData, request.index, next);
    // `pages` { key: [pages] } produces only those pages; a key given with [] goes back to the whole exhibit
    Object.keys(pages || {}).forEach(k => { if (next.includes(k)) setPages(caseData.documentRequests[request.index], k, pages[k]); });
    return { ok: true, request, exhibits: [...new Set(next)] };
  }

  /** The folder for a request: "RFP 03 - All invoices for landscaping", numbers padded so folders sort in order. */
  function folderFor(number, text, highest = number) {
    const digits = String(Math.max(highest, number)).length;
    const words = str(text).replace(/^(?:please\s+)?(?:produce|provide)\s+(?:any\s+and\s+)?(?:all\s+)?/i, "").replace(/\s+/g, " ").trim();
    let short = words.slice(0, 48);
    if (words.length > 48) short = short.replace(/\s+\S*$/, "");
    short = short.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/[\s.,;_-]+$/, "");
    const head = `RFP ${String(number).padStart(digits, "0")}`;
    return short ? `${head} - ${short.charAt(0).toUpperCase()}${short.slice(1)}` : head;
  }

  /** "PLTF-000001 through PLTF-000004 (Exhibit 1) and PLTF-000007 (Exhibit 3)" for a response, or "". */
  function rangesText(entries) {
    const parts = (entries || []).map(e => {
      if (e.batesRuns && e.batesRuns.length > 1) {
        const runs = e.batesRuns.map(r => (r.end && r.end !== r.start ? `${r.start} through ${r.end}` : r.start)).filter(Boolean);
        if (runs.length) return `${runs.join(", ")} (${e.label})`;
      }
      const range = e.batesStart ? (e.batesEnd && e.batesEnd !== e.batesStart ? `${e.batesStart} through ${e.batesEnd}` : e.batesStart) : "";
      return range ? `${range} (${e.label})` : e.label;
    });
    if (parts.length <= 1) return parts.join("");
    return `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? "," : ""} and ${parts[parts.length - 1]}`;
  }

  // --- Withholding privileged documents -----------------------------------------------------------

  const PRIVILEGE_BASES = ["Attorney-client privilege", "Work product", "Attorney-client privilege; work product", "Joint defense / common interest", "Personal identifiers (privacy rule)", "Other"];

  /**
   * An exhibit's privilege claim, or null when it is produced:
   * { basis, description, date, author, recipients, docType }. A withheld exhibit gets a slip sheet in the
   * production and a line in the privilege log instead of its files.
   */
  function privilegeOf(ex) {
    const p = ex && ex.privilege;
    return p && typeof p === "object" && p.withheld !== false ? p : null;
  }

  /** Marks an exhibit withheld (info) or produced again (null). Fields are trimmed and capped. */
  function setPrivilege(ex, info) {
    if (!ex) return null;
    if (!info) { delete ex.privilege; return null; }
    const clip1 = (v, n) => str(v).replace(/\s+/g, " ").trim().slice(0, n);
    const basis = clip1(info.basis, 120) || PRIVILEGE_BASES[0];
    ex.privilege = {
      basis,
      description: clip1(info.description, 600),
      date: clip1(info.date, 40),
      author: clip1(info.author, 200),
      recipients: clip1(info.recipients, 300),
      docType: clip1(info.docType, 80)
    };
    return ex.privilege;
  }

  /** Suggestions for a privilege entry from the file's own metadata: { date, author, docType }. */
  function privilegeDefaults(ex) {
    const records = Array.isArray(ex && ex.metadata) ? ex.metadata : [];
    const fields = Object.assign({}, ...records.map(r => (r && r.fields) || {}));
    const name = sourceOf(ex || {});
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(name) || [])[1] || "";
    const types = { pdf: "PDF document", doc: "Word document", docx: "Word document", txt: "Text file", eml: "Email", msg: "Email", jpg: "Photograph", jpeg: "Photograph", png: "Image", heic: "Photograph", xlsx: "Spreadsheet", csv: "Spreadsheet" };
    return {
      date: str(fields.created || fields.dateTaken || fields.modified).slice(0, 10),
      author: str(fields.author),
      recipients: str(fields.recipients),
      docType: types[ext.toLowerCase()] || ""
    };
  }

  // --- Redacting part of a document (#119) ---------------------------------------------------------

  /** A page's redaction boxes (page annotations of type "redact", 0–1 across the page image) */
  const redactionsOf = page => (Array.isArray(page && page.annotations) ? page.annotations : []).filter(a => a && a.type === "redact");
  /** Indexes of the pages with redactions */
  const redactedPages = ex => ((ex && ex.pages) || []).map((p, i) => (redactionsOf(p).length ? i : -1)).filter(i => i >= 0);
  /**
   * An exhibit's redaction claim, or null when nothing on it is redacted (or it is withheld whole):
   * { basis, description, pages: [page numbers] }. A redacted exhibit is produced as a PDF of its pages with the
   * boxes burned in; its original and the text of those pages never go out.
   */
  function redactionOf(ex) {
    const pages = redactedPages(ex);
    if (!pages.length || privilegeOf(ex)) return null;
    const r = ex.redaction && typeof ex.redaction === "object" ? ex.redaction : {};
    return { basis: str(r.basis) || PRIVILEGE_BASES[0], description: str(r.description), pages: pages.map(i => i + 1) };
  }
  function setRedaction(ex, info) {
    if (!ex) return null;
    const clip1 = (v, n) => str(v).replace(/\s+/g, " ").trim().slice(0, n);
    ex.redaction = { basis: clip1(info && info.basis, 120) || PRIVILEGE_BASES[0], description: clip1(info && info.description, 600) };
    return ex.redaction;
  }
  /** The label burned into each box */
  const redactionLabel = ex => `REDACTED - ${(redactionOf(ex) || {}).basis || PRIVILEGE_BASES[0]}`;
  /** Bates numbers of the redacted pages: "PLTF-000003, PLTF-000004" */
  const redactedBates = e => (redactionOf(e.ex) || { pages: [] }).pages.map(n => (e.pageBates || [])[n - 1]).filter(Boolean).join(", ");

  /** The text of a withheld exhibit's slip sheet, line by line. */
  function slipSheetText(entry, logNumber) {
    const p = privilegeOf(entry.ex) || {};
    const range = entry.batesStart ? (entry.batesEnd && entry.batesEnd !== entry.batesStart ? `${entry.batesStart} through ${entry.batesEnd}` : entry.batesStart) : "";
    return [
      "DOCUMENT WITHHELD",
      "",
      `${entry.label}${range ? `, ${range}` : ""} (${entry.pages.length} page${entry.pages.length === 1 ? "" : "s"})`,
      `Withheld on the basis of: ${p.basis || PRIVILEGE_BASES[0]}`,
      `See privilege log entry ${logNumber}.`
    ].join("\n");
  }

  /**
   * "Privilege log.csv": one numbered entry per withheld exhibit, then one per redacted exhibit (with the redacted
   * pages' Bates numbers). Describes each without revealing its contents.
   */
  function privilegeLogCsv(entries) {
    const rows = [["Entry", "Bates range", "Date", "Document type", "Author", "Recipients", "Description", "Privilege asserted", "Responsive to", "Withheld or redacted"]];
    const range = e => (e.batesEnd && e.batesEnd !== e.batesStart ? `${e.batesStart} - ${e.batesEnd}` : e.batesStart);
    const rfps = e => (e.requests || []).map(n => `RFP ${n}`).join("; ");
    entries.filter(e => privilegeOf(e.ex)).forEach(e => {
      const p = privilegeOf(e.ex);
      rows.push([rows.length, range(e), p.date, p.docType, p.author, p.recipients, p.description, p.basis, rfps(e), "Withheld"]);
    });
    entries.filter(e => redactionOf(e.ex)).forEach(e => {
      const r = redactionOf(e.ex), d = privilegeDefaults(e.ex);
      rows.push([rows.length, redactedBates(e) || range(e), d.date, d.docType, d.author, "", r.description, r.basis, rfps(e),
        `Redacted (page${r.pages.length === 1 ? "" : "s"} ${r.pages.join(", ")} of ${range(e)})`]);
    });
    return toCsv(rows);
  }
  /** Whether a production needs a privilege log */
  const needsPrivilegeLog = entries => (entries || []).some(e => privilegeOf(e.ex) || redactionOf(e.ex));

  /** The response sentence for a request answered with these exhibits. */
  function responseFor(entries) {
    const produced = (entries || []).filter(e => !privilegeOf(e.ex));
    const withheld = (entries || []).filter(e => privilegeOf(e.ex));
    const parts = [];
    if (produced.length) parts.push(`Responsive documents are produced as ${rangesText(produced)}.`);
    const redacted = produced.filter(e => redactionOf(e.ex));
    if (redacted.length) parts.push(`${redacted.map(e => e.label).join(", ")} ${redacted.length === 1 ? "is" : "are"} produced with redactions for privilege, described in the accompanying privilege log.`);
    if (withheld.length) {
      parts.push(`${produced.length ? "Other responsive documents" : "Responsive documents"}, ${rangesText(withheld)}, are withheld as privileged and described in the accompanying privilege log.`);
    }
    return parts.join(" ");
  }

  /**
   * "Responses by request.csv": each request, the documents produced for it and their Bates numbers, and where
   * they are in the zip: the files (each document is in the zip once), or the request's folder with `folders`.
   */
  function requestsCsv(reqs, entryOf, { folders = true } = {}) {
    const highest = Math.max(1, ...reqs.map(r => r.number));
    const rows = [["Request", "Text", folders ? "Folder in this production" : "Files in this production", "Documents produced", "Bates ranges"]];
    reqs.forEach(r => {
      const entries = r.exhibits.map(k => entryOf(k, r)).filter(Boolean);
      const where = !entries.length ? ""
        : folders ? folderFor(r.number, r.text, highest)
        : [...new Set(entries.flatMap(e => (e.produced || []).map(p => p.file)))].join("; ") || "produced before";
      rows.push([
        `RFP ${r.number}`, r.text, where,
        entries.length ? entries.map(e => `${e.label}${privilegeOf(e.ex) ? " (withheld, privileged)" : redactionOf(e.ex) ? " (redacted)" : ""}`).join("; ") : "None",
        rangesText(entries)
      ]);
    });
    return toCsv(rows);
  }

  function toCsv(rows) {
    const cell = v => {
      const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  /**
   * The production index as CSV: one row per exhibit. An entry's `produced` ([{ file, as: "original" | "PDF" }]) is
   * what went into the zip for it ("stamped original" for an original PDF with Bates numbers drawn on); without it,
   * its rebuilt PDF.
   */
  function indexCsv(entries) {
    const rows = [["Bates start", "Bates end", "Exhibit", "Confidentiality", "For requests", "Pages", "Produced as", "Files in this production", "Original file", "SHA-256 of the original", "Description", "Tags"]];
    entries.forEach(e => {
      const produced = Array.isArray(e.produced) ? e.produced : [{ file: e.fileName, as: "PDF" }];
      const kinds = [...new Set(produced.map(p => p.as))];
      rows.push([
        e.batesStart, e.batesEnd, e.label, confidentialityOf(e.ex) ? CONFIDENTIALITY[confidentialityOf(e.ex)].legend : "", Array.isArray(e.requests) && !e.requests.length ? "None (produced in addition)" : (e.requests || []).map(n => `RFP ${n}`).join("; "), e.pages.length,
        kinds.includes("withheld") ? `withheld (${privilegeOf(e.ex) ? privilegeOf(e.ex).basis : "privileged"}): slip sheet, see privilege log`
          : kinds.includes("redacted") ? `Bates-stamped PDF with redactions burned in (${redactedBates(e) || "see privilege log"}), see privilege log`
          : kinds.includes("stamped original") ? "original, Bates numbers stamped on its PDF pages (SHA-256 is of the original before stamping)"
          : kinds.includes("original") ? (kinds.length > 1 ? "original and Bates-stamped PDF" : "original") : "Bates-stamped PDF (rebuilt from pages)",
        produced.map(p => p.file).join("; "),
        (e.originals || []).map(o => o.name).join("; ") || sourceOf(e.ex),
        (e.originals || []).map(o => o.sha256 || "").filter(Boolean).join("; "),
        e.ex.userDescription || e.ex.description || "",
        docs().customTags(e.ex).join("; ")
      ]);
    });
    return toCsv(rows);
  }

  // --- A minimal PDF writer ----------------------------------------------------------------------

  /** Text PDF's standard fonts can show: Latin-1 with typographic quotes and dashes made plain. */
  function latin1(text) {
    return str(text)
      .replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...")
      .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "?");
  }
  const pdfString = text => `(${latin1(text).replace(/[\\()]/g, m => `\\${m}`).replace(/[\r\n\t]/g, " ")})`;

  /** Wraps text to lines of at most `width` characters, keeping its own line breaks. */
  function wrap(text, width = WRAP) {
    const lines = [];
    latin1(text).replace(/\r\n?/g, "\n").split("\n").forEach(para => {
      let line = "";
      para.split(/(\s+)/).forEach(word => {
        if (!word) return;
        while (word.length > width) {           // a word longer than a line is cut
          if (line.trim()) { lines.push(line.trimEnd()); line = ""; }
          lines.push(word.slice(0, width));
          word = word.slice(width);
        }
        if ((line + word).length > width) { lines.push(line.trimEnd()); line = /^\s+$/.test(word) ? "" : word; }
        else line += word;
      });
      lines.push(line.trimEnd());
    });
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines;
  }

  // --- Confidentiality under a protective order (#118) ----------------------------------------------

  const CONFIDENTIALITY = {
    confidential: { legend: "CONFIDENTIAL", suffix: "CONFIDENTIAL", label: "Confidential" },
    aeo: { legend: "CONFIDENTIAL - ATTORNEYS' EYES ONLY", suffix: "AEO", label: "Confidential – attorneys' eyes only" }
  };

  /** An exhibit's designation: "confidential", "aeo" or "" */
  function confidentialityOf(ex) {
    const level = ex && ex.production && ex.production.confidentiality;
    return CONFIDENTIALITY[level] ? level : "";
  }

  function setConfidentiality(ex, level) {
    if (!ex) return "";
    if (CONFIDENTIALITY[level]) ex.production = { ...(ex.production || {}), confidentiality: level };
    else if (ex.production) {
      delete ex.production.confidentiality;
      if (!Object.keys(ex.production).length) delete ex.production;
    }
    return confidentialityOf(ex);
  }

  /** The text stamped on a page: the legend, if any, then the Bates number */
  function stampFor(ex, bates) {
    const level = confidentialityOf(ex);
    return [level ? CONFIDENTIALITY[level].legend : "", str(bates)].filter(Boolean).join("   ");
  }

  /**
   * The stamps for an original PDF's pages (issue #113): index i is the stamp for its page i + 1, "" where none of
   * the exhibit's pages came from it. A page knows its place in the file from its source ("medical.pdf (Pg 3)");
   * failing that, the exhibit's pages from the file are taken in order.
   */
  function originalPageStamps(entry, original) {
    const stamps = [];
    let next = 0;
    (entry.pages || []).forEach((page, p) => {
      if (!page || !page.original || page.original.id !== original.id) return;
      const m = /\(Pg (\d+)\)\s*$/.exec(str(page.sourceFile));
      const at = m ? Number(m[1]) - 1 : next;
      next = at + 1;
      stamps[at] = stampFor(entry.ex, entry.pageBates[p]);
    });
    return Array.from(stamps, s => s || "");
  }

  /** The stamp drawn on a page: a white box with the Bates number, bottom right. */
  function stampOps(text, width) {
    if (!text) return "";
    const w = latin1(text).length * STAMP_SIZE * 0.6 + 8;
    const x = width - MARGIN / 2 - w;
    const y = 10;
    return `q 1 g ${x.toFixed(2)} ${y} ${w.toFixed(2)} ${STAMP_SIZE + 6} re f Q\n`
      + `BT /F1 ${STAMP_SIZE} Tf 0 g ${(x + 4).toFixed(2)} ${y + 4} Td ${pdfString(text)} Tj ET\n`;
  }

  /**
   * One PDF from pages. Each page is { jpeg: Uint8Array, width, height } (image pixels) or { text }, with an
   * optional `stamp` (its Bates number). An image is fitted to a Letter page turned to match it; text that runs
   * past one page continues on the next, stamped "<number> (cont.)". Returns a Uint8Array.
   */
  function buildPdf(pages) {
    const objects = [];             // index i is object i+1; each is an array of string / Uint8Array parts
    const add = parts => { objects.push(parts); return objects.length; };
    add([]);                        // 1: catalog, filled in last
    add([]);                        // 2: page tree, filled in last
    const font = add(["<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]);
    const kids = [];

    const addPage = (size, content, resources) => {
      const stream = add([`<< /Length ${content.length} >>\nstream\n`, content, "\nendstream"]);
      kids.push(add([`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size[0]} ${size[1]}] /Resources << /Font << /F1 ${font} 0 R >>${resources} >> /Contents ${stream} 0 R >>`]));
    };

    (pages || []).forEach(page => {
      if (page && page.jpeg && page.width > 0 && page.height > 0) {
        const size = page.width > page.height ? [LETTER[1], LETTER[0]] : LETTER;
        const image = add([`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /${page.components === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`, page.jpeg, "\nendstream"]);
        const boxW = size[0] - MARGIN;
        const boxH = size[1] - MARGIN - 14;     // room for the stamp below
        const scale = Math.min(boxW / page.width, boxH / page.height);
        const w = page.width * scale;
        const h = page.height * scale;
        const x = (size[0] - w) / 2;
        const y = 14 + (size[1] - 14 - h) / 2;
        addPage(size, `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q\n${stampOps(page.stamp, size[0])}`, ` /XObject << /Im0 ${image} 0 R >>`);
        return;
      }
      const lines = wrap(page && page.text);
      const perPage = Math.floor((LETTER[1] - 2 * MARGIN - 14) / LEADING);
      const chunks = [];
      for (let i = 0; i < lines.length; i += perPage) chunks.push(lines.slice(i, i + perPage));
      if (!chunks.length) chunks.push(["(This page has no text or image.)"]);
      chunks.forEach((chunk, i) => {
        const body = chunk.map((line, n) => `${n ? "T* " : ""}${pdfString(line)} Tj`).join("\n");
        const stamp = page && page.stamp ? `${page.stamp}${i ? " (cont.)" : ""}` : "";
        addPage(LETTER, `BT /F1 ${TEXT_SIZE} Tf ${LEADING} TL ${MARGIN} ${LETTER[1] - MARGIN - TEXT_SIZE} Td\n${body}\nET\n${stampOps(stamp, LETTER[0])}`, "");
      });
    });

    objects[0] = ["<< /Type /Catalog /Pages 2 0 R >>"];
    objects[1] = [`<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`];

    const chunks = [];
    let length = 0;
    const put = part => {
      const bytes = typeof part === "string" ? latin1Bytes(part) : part;
      chunks.push(bytes);
      length += bytes.length;
    };
    put("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    const offsets = objects.map((parts, i) => {
      const at = length;
      put(`${i + 1} 0 obj\n`);
      parts.forEach(put);
      put("\nendobj\n");
      return at;
    });
    const xref = length;
    put(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
    put(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    const out = new Uint8Array(length);
    let at = 0;
    chunks.forEach(c => { out.set(c, at); at += c.length; });
    return out;
  }

  function latin1Bytes(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    return bytes;
  }

  /** The pixel size of a baseline or progressive JPEG, from its SOF marker, or null. */
  function jpegSize(bytes) {
    if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8], components: bytes[i + 9] };
      }
      i += 2 + len;
    }
    return null;
  }

  return { redactionsOf, redactedPages, redactionOf, setRedaction, redactionLabel, redactedBates, needsPrivilegeLog, PRIVILEGE_BASES, privilegeOf, setPrivilege, privilegeDefaults, slipSheetText, privilegeLogCsv, sourceOf, plan, originalNameFor, keyOf, requests, setResponsive, linkExhibits, cleanPages, pagesText, setPages, partOf, suggestionsOf, suggestExhibits, decideSuggestions, folderFor, rangesText, responseFor, requestsCsv, fileNameFor, indexCsv, buildPdf, wrap, jpegSize, latin1 , CONFIDENTIALITY, confidentialityOf, setConfidentiality, stampFor, originalPageStamps, STAMP_SIZE, MARGIN};
});
