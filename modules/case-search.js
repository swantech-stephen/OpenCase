// Search over the case data for the Ctrl+F widget (issue #65): which text matches, with a short snippet around each match.
//
// Searches the saved case (exhibits and their page text, the answer, discovery documents, court filings, calendar,
// case details, chronology, counts, relief, interrogatories, requests for production, documents), not the page, so
// collapsed or not-yet-rendered items are found too. Each result carries a plain `target` that go-to-search-result.js
// turns into navigation. Pure logic with no DOM code, so the browser (window.CaseSearch) and the tests share it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseSearch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const caseDocs = () => (typeof module === "object" && module.exports ? require("./case-documents") : self.CaseDocs);
  const discoveryResponse = () => (typeof module === "object" && module.exports ? require("./discovery-response") : self.DiscoveryResponse);
  const MIN_QUERY = 2;
  const SNIPPET_RADIUS = 48;
  const MAX_PER_FIELD = 5;
  const MAX_COUNT_PER_FIELD = 200;
  const DEFAULT_LIMIT = 400;
  const DEFAULT_PER_GROUP = 12;

  /** Areas in the order they appear on screen: the left sidebar first, then the workspace */
  const AREAS = [
    { id: "exhibits", label: "Evidence", scope: "Sidebar" },
    { id: "answer", label: "The other side's answer", scope: "Sidebar" },
    { id: "complaint", label: "The complaint", scope: "Sidebar" },
    { id: "discoveryFiles", label: "Discovery documents", scope: "Sidebar" },
    { id: "clerkCalendar", label: "Clerk calendar", scope: "Workspace" },
    { id: "clerkDocs", label: "Court filings", scope: "Workspace" },
    { id: "drafts", label: "Documents", scope: "Workspace" },
    { id: "caseInfo", label: "Case details", scope: "Workspace" },
    { id: "timeline", label: "Chronology", scope: "Workspace" },
    { id: "counts", label: "Counts", scope: "Workspace" },
    { id: "relief", label: "Prayer for relief", scope: "Workspace" },
    { id: "interrogatories", label: "Interrogatories", scope: "Workspace" },
    { id: "documentRequests", label: "Requests for production", scope: "Workspace" },
    { id: "people", label: "People", scope: "Workspace" },
    { id: "damages", label: "Damages", scope: "Workspace" },
    { id: "board", label: "Case board notes", scope: "Workspace" }
  ];

  const CASE_INFO_LABELS = {
    courtType: "Court", county: "County", caseNumber: "Case number", judge: "Judge", plaintiff: "Plaintiff", defendant: "Defendant",
    counselName: "Attorney", counselBarNumber: "Bar number", counselFirm: "Firm", filerAddress: "Filer address",
    filerPhone: "Filer phone", filerEmail: "Filer email", serveOnName: "Serve on", serveOnAddress: "Service address"
  };

  const str = (v) => (typeof v === "string" ? v : v == null || typeof v === "object" ? "" : String(v));

  /** Plain text of an HTML string (drafts are stored as HTML) */
  function htmlToText(html) {
    return str(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|tr|h[1-6])>|<br\s*\/?>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");
  }

  /** Leaf strings and numbers of a small object, as "key: value" lines (exhibit metadata) */
  function flatten(value, depth = 0, key = "", out = []) {
    if (value == null || depth > 3) return out;
    if (typeof value === "object") {
      for (const k of Object.keys(value).slice(0, 60)) flatten(value[k], depth + 1, k, out);
    } else if (typeof value !== "boolean") {
      const text = str(value);
      if (text && text.length < 2000) out.push(key ? `${key}: ${text}` : text);
    }
    return out;
  }

  /** Every searchable field of the case as { area, label, field, text, target }, in on-screen order */
  function buildIndex(caseData) {
    const c = caseData || {};
    const entries = [];
    const add = (area, label, field, text, target) => {
      const t = str(text);
      if (t.trim()) entries.push({ area, label, field, text: t, target });
    };

    // An exhibit, the answer or a discovery document: notes on the group, then each page
    const addDocument = (area, doc, docIdx, fallbackLabel) => {
      if (!doc) return;
      const label = str(doc.id) || fallbackLabel;
      const group = { area, doc: docIdx };
      add(area, label, "Description", doc.userDescription, group);
      add(area, label, "Attorney notes", doc.attorneyDescription, group);
      add(area, label, "AI summary", doc.description, group);
      add(area, label, "Tags", caseDocs().customTags(doc).join(", "), group);
      const metaText = (Array.isArray(doc.metadata) ? doc.metadata : []).flatMap(m => flatten(m && m.fields)).join("\n");
      add(area, label, "Metadata", metaText, group);
      (Array.isArray(doc.pages) ? doc.pages : []).forEach((page, pageIdx) => {
        if (!page) return;
        const pageLabel = str(page.pageLabel) || `${label}, Pg ${pageIdx + 1}`;
        const target = { area, doc: docIdx, page: pageIdx };
        add(area, pageLabel, "Page text", page.rawText || page.textExtract || page.extractedText, target);
        add(area, pageLabel, "File name", page.sourceFile, target);
        add(area, pageLabel, "Bates number", page.batesNumber, target);
      });
    };

    // Uploaded documents, by what they are tagged (case-documents.js); either shape of saved case works
    const docs = caseDocs();
    docs.exhibits(c).forEach((ex, i) => addDocument("exhibits", ex, i, str(ex.id) || `Exhibit ${i + 1}`));
    const answerDoc = docs.answer(c);
    if (answerDoc) addDocument("answer", answerDoc, 0, "Answer");
    const complaintDoc = docs.complaint ? docs.complaint(c) : null;
    if (complaintDoc) addDocument("complaint", complaintDoc, 0, "Complaint");
    docs.discovery(c).forEach((d, i) => addDocument("discoveryFiles", d, i, str(d.id) || `Discovery ${i + 1}`));

    (c.clerkCalendarEvents || []).forEach((evt, i) => {
      if (!evt) return;
      const label = str(evt.title) || `Event ${i + 1}`;
      const target = { area: "clerkCalendar", index: i };
      add("clerkCalendar", label, "Title", evt.title, target);
      add("clerkCalendar", label, "Date", evt.date, target);
      add("clerkCalendar", label, "Type", evt.type, target);
      add("clerkCalendar", label, "Location", evt.location, target);
      add("clerkCalendar", label, "Notes", evt.notes, target);
    });

    (c.clerkDocs || []).forEach((doc, i) => {
      if (!doc) return;
      const label = str(doc.name) || str(doc.id) || `Filed document ${i + 1}`;
      add("clerkDocs", label, "Name", doc.name, { area: "clerkDocs", doc: i });
      add("clerkDocs", label, "Type", doc.docType, { area: "clerkDocs", doc: i });
      (Array.isArray(doc.pages) ? doc.pages : []).forEach((page, p) => {
        if (page) add("clerkDocs", `${label}, Pg ${p + 1}`, "Page text", page.rawText || page.textExtract || page.extractedText, { area: "clerkDocs", doc: i, page: p });
      });
    });

    (c.drafts || []).forEach((d, i) => {
      if (!d) return;
      const label = str(d.title) || `Document ${i + 1}`;
      const target = { area: "drafts", index: i, id: d.id };
      add("drafts", label, "Title", d.title, target);
      add("drafts", label, "Text", htmlToText(d.html), target);
    });

    const info = c.caseInfo || {};
    for (const key of Object.keys(CASE_INFO_LABELS)) add("caseInfo", CASE_INFO_LABELS[key], "Value", info[key], { area: "caseInfo", field: key });

    (c.timeline || []).forEach((t, i) => {
      if (!t) return;
      const label = str(t.date) || `Event ${i + 1}`;
      const target = { area: "timeline", index: i };
      add("timeline", label, "Event", t.event || t.text || t.description, target);
      add("timeline", label, "Date", t.date, target);
      add("timeline", label, "Response", t.response, target);
    });

    (c.counts || []).forEach((n, i) => {
      if (!n) return;
      const label = `Count ${i + 1}${n.title ? ` – ${str(n.title)}` : ""}`;
      const target = { area: "counts", index: i };
      add("counts", label, "Name", n.title, target);
      add("counts", label, "Description", n.description, target);
      add("counts", label, "Answer", n.answer, target);
    });

    add("relief", "Prayer for relief", "Text", Array.isArray(c.relief) ? c.relief.join("\n") : c.relief, { area: "relief" });

    for (const [kind, noun] of [["interrogatories", "Interrogatory"], ["documentRequests", "Request"]]) {
      // The number each was served with (#112), not its place in the list
      const numbers = discoveryResponse() ? discoveryResponse().servedNumbers(c[kind] || [], c.partyRole) : [];
      (c[kind] || []).forEach((item, i) => {
        if (!item) return;
        const label = `${noun} No. ${numbers[i] || i + 1}`;
        const target = { area: kind, index: i };
        add(kind, label, noun === "Request" ? "Documents requested" : "Question", item.text, target);
        add(kind, label, "Response", item.response, target);
      });
    }
    (Array.isArray(c.people) ? c.people : []).forEach((p, i) => {
      if (!p || p.proposed) return;
      const label = str(p.name) || `Person ${i + 1}`;
      const target = { area: "people", index: i };
      add("people", label, "Name", p.name, target);
      add("people", label, "Role", [p.role, p.organization].filter(Boolean).join(", "), target);
      add("people", label, "Also known as", (p.aliases || []).join(", "), target);
      add("people", label, "Contact", p.contact, target);
      add("people", label, "Notes", p.notes, target);
    });

    const damages = c.damages && Array.isArray(c.damages.lines) ? c.damages.lines : [];
    damages.forEach((line, i) => {
      if (!line || line.proposed) return;
      const label = str(line.description) || `Damages line ${i + 1}`;
      const target = { area: "damages", index: i };
      add("damages", label, "Item", line.description, target);
      add("damages", label, "Category", line.category, target);
      add("damages", label, "Supported by", line.cite, target);
    });

    // A note's card has the note's id as its key (case-board.js addNote)
    const board = c.board && typeof c.board === "object" ? c.board : {};
    const cards = Array.isArray(board.cards) ? board.cards : [];
    (Array.isArray(board.notes) ? board.notes : []).forEach(note => {
      if (!note) return;
      const card = cards.find(k => k && k.type === "note" && k.key === note.id);
      add("board", "Note", "Text", note.text, { area: "board", id: card ? card.id : null });
    });
    return entries;
  }

  /** Start indexes of every case-insensitive occurrence of `needle` in `text`, at most `max` of them */
  function findAll(text, needle, max) {
    const out = [];
    const hay = text.toLowerCase();
    let from = 0;
    while (out.length < max) {
      const at = hay.indexOf(needle, from);
      if (at < 0) break;
      out.push(at);
      from = at + needle.length;
    }
    return out;
  }

  /** A short piece of `text` around a match, with the match separated out so the page can highlight it */
  function makeSnippet(text, start, length, radius = SNIPPET_RADIUS) {
    let from = Math.max(0, start - radius);
    let to = Math.min(text.length, start + length + radius);
    // Begin and end on a word boundary where there is one nearby, so words aren't chopped
    if (from > 0) { const sp = text.indexOf(" ", from); if (sp >= 0 && sp < start) from = sp + 1; }
    if (to < text.length) { const sp = text.lastIndexOf(" ", to); if (sp > start + length) to = sp; }
    return {
      before: (from > 0 ? "…" : "") + text.slice(from, start),
      match: text.slice(start, start + length),
      after: text.slice(start + length, to) + (to < text.length ? "…" : "")
    };
  }

  /**
   * Searches the case. Returns { query, total, shown, hidden, groups: [{ id, label, scope, total, hidden, results }] }.
   * Each result is { area, label, field, snippet: { before, match, after }, target }. At most `limit` results in
   * all and `perGroup` per area (or `perGroupById[areaId]`) are built; the rest are counted in `hidden` so the widget can say "N more".
   */
  function search(caseData, query, options = {}) {
    const q = str(query).trim().toLowerCase().replace(/\s+/g, " ");
    const limit = options.limit || DEFAULT_LIMIT;
    const perGroup = options.perGroup || DEFAULT_PER_GROUP;
    const more = options.perGroupById || {};
    const out = { query: str(query).trim(), total: 0, shown: 0, hidden: 0, groups: [] };
    if (q.length < MIN_QUERY) return out;

    const groups = new Map(AREAS.map(a => [a.id, { id: a.id, label: a.label, scope: a.scope, total: 0, hidden: 0, results: [] }]));
    const index = buildIndex(caseData);
    collect(index, text => findAll(text, q, MAX_COUNT_PER_FIELD).map(at => [at, q.length]));
    // Nothing has the exact phrase: the places that have every word of it, in any order, word endings ignored
    const words = [...new Set(q.split(/[^a-z0-9#$.']+/).map(w => w.replace(/[.']+$/, "")).filter(w => w.length > 2 && !STOP.has(w)))].map(w => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w));
    if (!out.total && words.length > 1) {
      out.loose = true;
      out.words = words;
      collect(index, text => {
        const low = text.toLowerCase();
        const at = words.map(w => low.indexOf(w));
        if (at.some(i => i < 0)) return [];
        const first = Math.min(...at);
        return [[first, words[at.indexOf(first)].length]];
      });
    }
    out.groups = [...groups.values()].filter(g => g.total > 0);
    return out;

    function collect(entries, match) {
      for (const entry of entries) {
      // Runs of whitespace and line breaks count as one space, like in the query
      const text = entry.text.replace(/\s+/g, " ");
      const hits = match(text);
      const group = groups.get(entry.area);
      hits.forEach(([at, length], n) => {
        group.total++;
        out.total++;
        if ((n < MAX_PER_FIELD || more[entry.area]) && group.results.length < (more[entry.area] || perGroup) && out.shown < limit) {
          group.results.push({
            area: entry.area, label: entry.label, field: entry.field,
            snippet: makeSnippet(text, at, length), target: entry.target
          });
          out.shown++;
        } else {
          group.hidden++;
          out.hidden++;
        }
      });
      }
    }
  }

  /**
   * The same search over several matters (#1371): `cases` is [{ id, name, data }]. Returns { query, total, matters:
   * [{ id, name, total, loose, results: [{ group, label, snippet, result }] }] }, the matters with the phrase itself
   * first and then by how many places have it. A matter that can't be read is skipped, never an error.
   */
  function searchMany(cases, query, { perCase = 5 } = {}) {
    const out = { query: str(query).trim(), total: 0, matters: [] };
    if (out.query.length < MIN_QUERY) return out;
    for (const c of Array.isArray(cases) ? cases : []) {
      if (!c || !c.data || typeof c.data !== "object") continue;
      let found;
      try { found = search(c.data, query, { perGroup: 2, limit: perCase }); } catch { continue; }
      if (!found.total) continue;
      out.total += found.total;
      out.matters.push({
        id: c.id, name: str(c.name).trim() || "Untitled", total: found.total, loose: !!found.loose,
        ...(c.sharedBy ? { sharedBy: str(c.sharedBy) } : {}),
        results: found.groups.flatMap(g => g.results.map(r => ({ group: g.label, label: r.label, snippet: r.snippet, result: r })))
      });
    }
    out.matters.sort((a, b) => (a.loose - b.loose) || (b.total - a.total));
    return out;
  }

  const STOP = new Set("the and for with from that this these those their there they them was were are been has have had not any all each which who what when where why how than then into upon about you your our".split(" "));

  return { AREAS, MIN_QUERY, DEFAULT_LIMIT, buildIndex, search, searchMany, makeSnippet, htmlToText };
});
