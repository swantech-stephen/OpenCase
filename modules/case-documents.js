// Shared module: CaseDocs
// Every uploaded document in a case lives in one list, caseData.documents, and its tags say what it is (issue #82).
//
//   document: { id, tags: ["evidence" | "answer" | "discovery", ...custom tags], pages: [...], name, userDescription,
//               attorneyDescription, description, relevance, batesStart, batesEnd, ... }
//
// Standard tags: every document has exactly one of "evidence" (an exhibit), "answer" (the other side's answer),
// "discovery" (a served discovery document) or "complaint" (the complaint that started the case), always first in its tags. It decides how the rest of the app treats
// the document (Bates numbers, "Read the answer", "Ingest", ...). There is at most one answer; more answer pages are
// added to it. Custom tags are free text the user adds ("Medical", "Key"); caseData.documentTags keeps their colors.
//
// Cases saved before this existed kept three lists (caseData.exhibits, caseData.answer, caseData.discoveryFiles);
// migrate() turns them into documents, and every reader here also accepts that older shape, so server code and
// tests can pass either. The rest of the app reaches documents through these functions instead of touching the
// lists itself. Document objects are shared, not copied, so editing a field of one returned here edits the case.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseDocs = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STANDARD = [
    { tag: "evidence", kind: "exhibit", label: "Evidence" },
    { tag: "answer", kind: "answer", label: "Answer" },
    { tag: "discovery", kind: "discovery", label: "Discovery" },
    { tag: "complaint", kind: "complaint", label: "Complaint" }
  ];
  // Kinds a case holds at most one of: more pages of that kind join the one it has
  const SINGLE = ["answer", "complaint"];
  const KINDS = STANDARD.map(s => s.kind);
  const TAG_OF_KIND = Object.fromEntries(STANDARD.map(s => [s.kind, s.tag]));
  const KIND_OF_TAG = Object.fromEntries(STANDARD.map(s => [s.tag, s.kind]));

  // The names the UI used for the three old lists (editItem('exhibits', 2), searches, ...), by kind
  const CATEGORY_KIND = { exhibits: "exhibit", answer: "answer", discoveryFiles: "discovery" };

  const TAG_COLORS = ["blue", "green", "amber", "red", "purple", "teal", "pink", "gray"];
  const MAX_TAG_LENGTH = 40;

  const isObj = v => v && typeof v === "object" && !Array.isArray(v);

  // --- Tag names ---------------------------------------------------------------------------------

  /** A tag as stored: trimmed, single spaces, no # or brackets, at most 40 characters. "" if nothing is left. */
  // Tag names repeat across every document and every render, so each distinct name is cleaned once
  const cleanCache = new Map();
  function cleanTag(name) {
    const raw = String(name ?? "");
    let clean = cleanCache.get(raw);
    if (clean === undefined) {
      clean = raw.replace(/[#\[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_TAG_LENGTH).trim();
      if (cleanCache.size > 5000) cleanCache.clear();
      cleanCache.set(raw, clean);
    }
    return clean;
  }
  const tagKey = name => cleanTag(name).toLowerCase();

  /** The standard tag ("evidence", "answer", "discovery") this name means, or "". Also takes "exhibit" and labels. */
  const standardCache = new Map();
  function standardTag(name) {
    const raw = String(name ?? "");
    let std = standardCache.get(raw);
    if (std === undefined) {
      const key = tagKey(raw);
      std = KIND_OF_TAG[key] ? key : (key === "exhibit" || key === "exhibits") ? "evidence" : "";
      if (standardCache.size > 5000) standardCache.clear();
      standardCache.set(raw, std);
    }
    return std;
  }
  const isStandardTag = name => Boolean(standardTag(name));

  // --- One document ------------------------------------------------------------------------------

  /** "exhibit", "answer" or "discovery". A document with no standard tag counts as evidence. */
  function kindOf(doc) {
    const tags = isObj(doc) && Array.isArray(doc.tags) ? doc.tags : [];
    for (const t of tags) {
      const std = standardTag(t);
      if (std) return KIND_OF_TAG[std];
    }
    return "exhibit";
  }

  /** The document's custom tags, in the order they were added. */
  function customTags(doc) {
    const tags = isObj(doc) && Array.isArray(doc.tags) ? doc.tags : [];
    return tags.map(cleanTag).filter(t => t && !isStandardTag(t));
  }

  function hasTag(doc, name) {
    const std = standardTag(name);
    if (std) return kindOf(doc) === KIND_OF_TAG[std];
    const key = tagKey(name);
    return Boolean(key) && customTags(doc).some(t => t.toLowerCase() === key);
  }

  /** Puts a document's tags in order: one standard tag first (kind, or the one it has, or evidence), then its
   *  custom tags without repeats. Returns the document. */
  function normalizeDocTags(doc, kind) {
    if (!isObj(doc)) return doc;
    const std = TAG_OF_KIND[kind] || TAG_OF_KIND[kindOf(doc)];
    const seen = new Set();
    const custom = customTags(doc).filter(t => {
      const key = t.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    doc.tags = [std, ...custom];
    if (!Array.isArray(doc.pages)) doc.pages = [];
    return doc;
  }

  // --- The list ----------------------------------------------------------------------------------

  /** Every document in the case, in saved order. For a case in the older shape: exhibits, answer, discovery. */
  function all(data) {
    if (!isObj(data)) return [];
    if (Array.isArray(data.documents)) return data.documents.filter(isObj);
    return [...legacy(data, "exhibit"), ...legacy(data, "answer"), ...legacy(data, "discovery")];
  }

  /** [{ doc, kind }] for every document in saved order; works on both shapes (an older case has no tags). */
  function entries(data) {
    if (!isObj(data)) return [];
    if (Array.isArray(data.documents)) return data.documents.filter(isObj).map(doc => ({ doc, kind: kindOf(doc) }));
    return KINDS.flatMap(kind => legacy(data, kind).map(doc => ({ doc, kind })));
  }

  function legacy(data, kind) {
    if (kind === "exhibit") return (Array.isArray(data.exhibits) ? data.exhibits : []).filter(isObj);
    if (kind === "answer") return isObj(data.answer) ? [data.answer] : [];
    if (kind !== "discovery") return []; // the complaint only exists in the documents shape
    return (Array.isArray(data.discoveryFiles) ? data.discoveryFiles : []).filter(isObj);
  }

  /** The documents of one kind, in saved order. Index i here is "exhibit i" / "discovery document i" elsewhere. */
  function ofKind(data, kind) {
    if (!isObj(data)) return [];
    if (!Array.isArray(data.documents)) return legacy(data, kind);
    return data.documents.filter(d => isObj(d) && kindOf(d) === kind);
  }

  const exhibits = data => ofKind(data, "exhibit");
  const discovery = data => ofKind(data, "discovery");
  /** The answer, or null. Only one with pages counts; see migrate(). */
  const answer = data => ofKind(data, "answer")[0] || null;
  /** The complaint, or null. Like the answer, a case has at most one. */
  const complaint = data => ofKind(data, "complaint")[0] || null;

  /** { kind, index } of a document (index within its kind), or null. */
  function locate(data, doc) {
    if (!isObj(doc)) return null;
    const kind = kindOf(doc);
    const index = ofKind(data, kind).indexOf(doc);
    return index === -1 ? null : { kind, index };
  }

  function docsArray(data) {
    if (!Array.isArray(data.documents)) migrate(data);
    return data.documents;
  }

  // --- Changing the list -------------------------------------------------------------------------

  /** Adds a document of a kind at the end of the list, or adds its pages to the answer when kind is "answer" and
   *  the case already has one. Renumbers. Returns the document that now holds the pages. */
  function add(data, doc, kind = "exhibit") {
    const docs = docsArray(data);
    if (SINGLE.includes(kind)) {
      const existing = ofKind(data, kind)[0];
      if (existing && existing !== doc) {
        existing.pages.push(...(Array.isArray(doc.pages) ? doc.pages : []));
        reindex(data);
        return existing;
      }
    }
    normalizeDocTags(doc, kind);
    if (!docs.includes(doc)) docs.push(doc);
    reindex(data);
    return doc;
  }

  /** Takes a document out of the case and renumbers. True if it was there. */
  function remove(data, doc) {
    const docs = docsArray(data);
    const at = docs.indexOf(doc);
    if (at === -1) return false;
    docs.splice(at, 1);
    reindex(data);
    return true;
  }

  /** Swaps the index-th document of a kind with its neighbour (direction -1 or 1) of the same kind. */
  function move(data, kind, index, direction) {
    const docs = docsArray(data);
    const list = ofKind(data, kind);
    const a = list[index];
    const b = list[index + direction];
    if (!a || !b) return false;
    const ia = docs.indexOf(a);
    const ib = docs.indexOf(b);
    docs[ia] = b;
    docs[ib] = a;
    reindex(data);
    return true;
  }

  /**
   * Moves a document to another kind, at the end of the list. It keeps its pages, original files, notes and custom tags; Bates numbers,
   * which only exhibits carry, are dropped (the exhibit list numbers it again if it comes back). A document made
   * the answer when the case has one adds its pages to that answer instead. Returns the document that holds it now.
   */
  function setKind(data, doc, kind) {
    if (!KINDS.includes(kind) || !isObj(doc)) return doc;
    const docs = docsArray(data);
    if (!docs.includes(doc) || kindOf(doc) === kind) return doc;

    delete doc.batesStart;
    delete doc.batesEnd;
    (doc.pages || []).forEach(page => { if (isObj(page)) delete page.batesNumber; });

    if (SINGLE.includes(kind)) {
      const existing = ofKind(data, kind)[0];
      if (existing) {
        existing.pages.push(...doc.pages);
        const custom = customTags(doc);
        existing.tags = [...existing.tags, ...custom];
        normalizeDocTags(existing);
        docs.splice(docs.indexOf(doc), 1);
        reindex(data);
        return existing;
      }
      delete doc.readAt;
    }
    if (kind === "discovery") doc.id = nextDiscoveryId(data);
    normalizeDocTags(doc, kind);
    // Like a new upload of that kind, it goes to the end of the list ("Exhibit N" for the next N)
    docs.splice(docs.indexOf(doc), 1);
    docs.push(doc);
    reindex(data);
    return doc;
  }

  function nextDiscoveryId(data) {
    const taken = new Set(discovery(data).map(d => d.id));
    let n = discovery(data).length + 1;
    while (taken.has(`Discovery ${n}`)) n++;
    return `Discovery ${n}`;
  }

  /**
   * Names every document from its place in the list: exhibits are "Exhibit 1", "Exhibit 2", ...; the answer is
   * "Answer"; a discovery document keeps its own name unless it has none or an exhibit-style one, which becomes
   * "Discovery N" (as the tag dropdown already called it). Page labels follow ("Exhibit 2, Pg 3").
   */
  function reindex(data) {
    const label = (doc, id) => {
      doc.id = id;
      (doc.pages || []).forEach((page, i) => { if (isObj(page)) page.pageLabel = `${id}, Pg ${i + 1}`; });
    };
    exhibits(data).forEach((doc, i) => label(doc, `Exhibit ${i + 1}`));
    ofKind(data, "answer").forEach(doc => label(doc, "Answer"));
    ofKind(data, "complaint").forEach(doc => label(doc, "Complaint"));
    const used = new Set();
    discovery(data).forEach((doc, i) => {
      let id = cleanTag(doc.id);
      if (!id || /^exhibit\b/i.test(id) || used.has(id.toLowerCase())) {
        let n = i + 1;
        while (used.has(`discovery ${n}`)) n++;
        id = `Discovery ${n}`;
      }
      used.add(id.toLowerCase());
      label(doc, id);
    });
  }

  // --- Older cases -------------------------------------------------------------------------------

  /**
   * Brings a case to the documents shape, in place, and returns it. Cases in the older shape have their exhibits,
   * answer and discovery files moved into caseData.documents (in that order) and the old fields removed. Safe to
   * run on any case, any number of times: tags are put in order, a second answer's pages join the first, and the
   * custom-tag colors are filled in for every tag in use.
   */
  function migrate(data) {
    if (!isObj(data)) return data;
    const docs = Array.isArray(data.documents) ? data.documents.filter(isObj) : [];
    const take = (list, kind) => list.forEach(doc => { if (!docs.includes(doc)) docs.push(normalizeDocTags(doc, kind)); });
    take(legacy(data, "exhibit"), "exhibit");
    // An answer left with no pages (the old app could save one) is dropped, as it was never shown
    take(legacy(data, "answer").filter(a => Array.isArray(a.pages) && a.pages.length), "answer");
    take(legacy(data, "discovery"), "discovery");
    delete data.exhibits;
    delete data.answer;
    delete data.discoveryFiles;

    docs.forEach(doc => normalizeDocTags(doc));
    SINGLE.forEach(kind => {
      const ones = docs.filter(d => kindOf(d) === kind);
      ones.slice(1).forEach(extra => {
        ones[0].pages.push(...extra.pages);
        docs.splice(docs.indexOf(extra), 1);
      });
    });

    data.documents = docs;
    data.documentTags = normalizeTagDefs(data.documentTags, docs);
    reindex(data);
    return data;
  }

  /** True for anything that looks like a saved SuperSuit case, in either shape. */
  function looksLikeCase(data) {
    return isObj(data) && (Array.isArray(data.documents) || Array.isArray(data.exhibits));
  }

  // --- Custom tags -------------------------------------------------------------------------------

  /** { name, color } for every custom tag in use or saved, each once, colors from the palette. */
  function normalizeTagDefs(defs, docs) {
    const out = [];
    const seen = new Map();
    const addDef = (name, color) => {
      const clean = cleanTag(name);
      const key = clean.toLowerCase();
      if (!clean || isStandardTag(clean)) return;
      if (seen.has(key)) {
        if (color && TAG_COLORS.includes(color)) seen.get(key).color = seen.get(key).color || color;
        return;
      }
      const def = { name: clean, color: TAG_COLORS.includes(color) ? color : "" };
      seen.set(key, def);
      out.push(def);
    };
    (Array.isArray(defs) ? defs : []).forEach(d => isObj(d) && addDef(d.name, d.color));
    (docs || []).forEach(doc => customTags(doc).forEach(t => addDef(t)));
    out.forEach((def, i) => { if (!def.color) def.color = TAG_COLORS[i % TAG_COLORS.length]; });
    return out;
  }

  function tagDefs(data) {
    if (!isObj(data)) return [];
    const defs = normalizeTagDefs(data.documentTags, all(data));
    if (Array.isArray(data.documents)) data.documentTags = defs;
    return defs;
  }

  /** Every tag for menus and filters: the three standard ones, then custom tags by name, each with a count. */
  function tagSummary(data) {
    const docs = all(data);
    const standard = STANDARD.map(s => ({ name: s.tag, label: s.label, kind: s.kind, standard: true, count: ofKind(data, s.kind).length }));
    const custom = tagDefs(data)
      .map(def => ({ name: def.name, label: def.name, color: def.color, standard: false, count: docs.filter(d => hasTag(d, def.name)).length }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    return [...standard, ...custom];
  }

  /** Adds a custom tag to a document. Standard tags can't be added this way (use setKind). Returns
   *  { ok: true, name } or { ok: false, reason }. */
  function addTag(data, doc, name) {
    const clean = cleanTag(name);
    if (!clean) return { ok: false, reason: "empty" };
    if (isStandardTag(clean)) return { ok: false, reason: "standard" };
    // Use the case's spelling of a tag it already has
    const existing = tagDefs(data).find(d => d.name.toLowerCase() === clean.toLowerCase());
    const finalName = existing ? existing.name : clean;
    if (hasTag(doc, finalName)) return { ok: false, reason: "duplicate" };
    doc.tags = [...(doc.tags || []), finalName];
    normalizeDocTags(doc);
    tagDefs(data);
    return { ok: true, name: finalName };
  }

  /** Removes a custom tag from one document. Standard tags stay. True if it was there. */
  function removeTag(data, doc, name) {
    const key = tagKey(name);
    if (!key || isStandardTag(key) || !hasTag(doc, key)) return false;
    doc.tags = doc.tags.filter(t => cleanTag(t).toLowerCase() !== key);
    normalizeDocTags(doc);
    return true;
  }

  /** Renames a custom tag on every document; renaming onto another custom tag merges them. Returns
   *  { ok: true, name } or { ok: false, reason }. */
  function renameTag(data, from, to) {
    const fromKey = tagKey(from);
    const clean = cleanTag(to);
    if (!fromKey || isStandardTag(fromKey)) return { ok: false, reason: "standard" };
    if (!clean) return { ok: false, reason: "empty" };
    if (isStandardTag(clean)) return { ok: false, reason: "standard" };
    const defs = tagDefs(data);
    const def = defs.find(d => d.name.toLowerCase() === fromKey);
    if (!def) return { ok: false, reason: "missing" };
    const target = defs.find(d => d.name.toLowerCase() === clean.toLowerCase() && d !== def);
    const finalName = target ? target.name : clean;
    all(data).forEach(doc => {
      if (!hasTag(doc, fromKey)) return;
      doc.tags = doc.tags.map(t => (cleanTag(t).toLowerCase() === fromKey ? finalName : t));
      normalizeDocTags(doc);
    });
    if (target) data.documentTags = defs.filter(d => d !== def);
    else def.name = finalName;
    tagDefs(data);
    return { ok: true, name: finalName };
  }

  /** Removes a custom tag from every document and the tag list. True if it existed. */
  function deleteTag(data, name) {
    const key = tagKey(name);
    if (!key || isStandardTag(key)) return false;
    const defs = tagDefs(data);
    const def = defs.find(d => d.name.toLowerCase() === key);
    all(data).forEach(doc => removeTag(data, doc, key));
    if (Array.isArray(data.documents)) data.documentTags = defs.filter(d => d !== def);
    return Boolean(def);
  }

  function setTagColor(data, name, color) {
    if (!TAG_COLORS.includes(color)) return false;
    const def = tagDefs(data).find(d => d.name.toLowerCase() === tagKey(name));
    if (!def) return false;
    def.color = color;
    return true;
  }

  function tagColor(data, name) {
    const def = tagDefs(data).find(d => d.name.toLowerCase() === tagKey(name));
    return def ? def.color : "gray";
  }

  return {
    STANDARD, KINDS, TAG_OF_KIND, KIND_OF_TAG, CATEGORY_KIND, TAG_COLORS, MAX_TAG_LENGTH,
    cleanTag, standardTag, isStandardTag, kindOf, customTags, hasTag, normalizeDocTags,
    SINGLE, all, entries, ofKind, exhibits, discovery, answer, complaint, locate,
    add, remove, move, setKind, reindex, migrate, looksLikeCase,
    tagDefs, tagSummary, addTag, removeTag, renameTag, deleteTag, setTagColor, tagColor
  };
});
