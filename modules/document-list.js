// Shared module: DocumentList
// What the left sidebar's document list shows (issue #82): which documents, in what order. The documents and their
// tags come from CaseDocs (case-documents.js); render-document-list.js draws the cards. No DOM code.
//
// A filter is "all", a standard kind ("exhibit", "answer", "discovery") or a custom tag ("tag:Medical").
// A sort is "category" (saved order within Evidence, Answer, Discovery), "name", "pages" (most first) or "tag"
// (grouped by first custom tag A–Z, untagged last).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocumentList = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const caseDocs = () => (typeof module === "object" && module.exports ? require("./case-documents") : self.CaseDocs);

  /** Categories (the standard tags) in their default order. kind matches data-ref-kind on the cards. */
  const CATEGORIES = [
    { kind: "exhibit", tag: "evidence", label: "Evidence", short: "Evidence" },
    { kind: "answer", tag: "answer", label: "The other side's answer", short: "Answer" },
    { kind: "discovery", tag: "discovery", label: "Discovery", short: "Discovery" },
    { kind: "complaint", tag: "complaint", label: "The complaint", short: "Complaint" }
  ];
  const KINDS = CATEGORIES.map(c => c.kind);
  const SORTS = [
    { value: "category", label: "Category" },
    { value: "name", label: "Name" },
    { value: "pages", label: "Most pages" },
    { value: "tag", label: "Tag" }
  ];
  const TAG_PREFIX = "tag:";
  // How the list is drawn: full cards, one line each, a tile per document, or a tile per page
  const LAYOUTS = [
    { value: "cards", label: "Cards", hint: "Everything about each document" },
    { value: "list", label: "List", hint: "One line for each document" },
    { value: "grid", label: "Grid", hint: "A tile with the first page of each document" },
    { value: "pages", label: "Pages", hint: "Every page as a tile" }
  ];
  const SIZES = [{ value: "s", label: "Small" }, { value: "m", label: "Medium" }, { value: "l", label: "Large" }];
  const keyOf = item => (item ? `${item.kind}:${item.index}` : "");

  const pageCount = doc => (doc && Array.isArray(doc.pages) ? doc.pages.length : 0);
  const byText = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

  /** Every document: { kind, index (within its kind), label, pages, tags (custom), order (place in the list) }. */
  function items(caseData) {
    const docs = caseDocs();
    const counters = { exhibit: 0, answer: 0, discovery: 0 };
    return docs.entries(caseData)
      .filter(({ doc, kind }) => (kind !== "answer" && kind !== "complaint") || pageCount(doc) > 0)
      .map(({ doc, kind }, order) => {
        const index = counters[kind]++;
        const fallback = kind === "exhibit" ? `Exhibit ${index + 1}` : kind === "answer" ? "Answer" : kind === "complaint" ? "Complaint" : `Discovery ${index + 1}`;
        return { kind, index, label: String(doc.id || fallback), pages: pageCount(doc), tags: docs.customTags(doc), order };
      });
  }

  const tagFilter = name => TAG_PREFIX + name;
  const filterTag = filter => (String(filter).startsWith(TAG_PREFIX) ? String(filter).slice(TAG_PREFIX.length) : "");

  function matches(item, filter) {
    if (filter === "all") return true;
    if (KINDS.includes(filter)) return item.kind === filter;
    const tag = filterTag(filter).toLowerCase();
    return Boolean(tag) && item.tags.some(t => t.toLowerCase() === tag);
  }

  /** How many documents each category filter shows: { all, exhibit, answer, discovery }. */
  function counts(list) {
    const out = { all: list.length };
    KINDS.forEach(kind => { out[kind] = list.filter(item => item.kind === kind).length; });
    return out;
  }

  const rank = kind => KINDS.indexOf(kind);

  /** The documents to show, in order. Ties keep category order and then saved order, so the list never jumps. */
  function arrange(list, { filter = "all", sort = "category" } = {}) {
    const shown = list.filter(item => matches(item, filter));
    const stable = (a, b) => rank(a.kind) - rank(b.kind) || a.index - b.index;
    const firstTag = item => (item.tags.length ? item.tags.slice().sort(byText)[0] : null);
    const compare = sort === "name" ? (a, b) => byText(a.label, b.label) || stable(a, b)
      : sort === "pages" ? (a, b) => b.pages - a.pages || stable(a, b)
      : sort === "tag" ? (a, b) => {
        const ta = firstTag(a);
        const tb = firstTag(b);
        if (ta === null || tb === null) return (ta === null) - (tb === null) || stable(a, b);
        return byText(ta, tb) || stable(a, b);
      }
      : stable;
    return shown.sort(compare);
  }

  /**
   * A saved view with anything unknown replaced by the default. A tag filter for a tag the case no longer has
   * (renamed or deleted) goes back to "all" when knownTags is given.
   */
  function normalizeView(view, knownTags) {
    const v = view && typeof view === "object" ? view : {};
    let filter = typeof v.filter === "string" ? v.filter : "all";
    if (filter !== "all" && !KINDS.includes(filter)) {
      const tag = filterTag(filter);
      const known = Array.isArray(knownTags) ? knownTags.find(t => t.toLowerCase() === tag.toLowerCase()) : tag;
      filter = tag && known ? tagFilter(known) : "all";
    }
    return {
      filter,
      sort: SORTS.some(s => s.value === v.sort) ? v.sort : "category",
      layout: LAYOUTS.some(l => l.value === v.layout) ? v.layout : "cards",
      size: SIZES.some(s => s.value === v.size) ? v.size : "m",
      wide: v.wide === true,
      open: typeof v.open === "string" && /^(exhibit|answer|complaint|discovery):\d+$/.test(v.open) ? v.open : ""
    };
  }

  return { CATEGORIES, KINDS, SORTS, LAYOUTS, SIZES, keyOf, TAG_PREFIX, items, counts, arrange, matches, normalizeView, tagFilter, filterTag };
});
