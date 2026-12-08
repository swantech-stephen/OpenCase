// Shared module: DocumentList
// The left sidebar shows exhibits, the other side's answer and discovery documents as one list (issue #82). The
// case still stores them apart (caseData.exhibits, caseData.answer, caseData.discoveryFiles); this module only
// decides which of them to show and in what order. No DOM code: render-document-list.js draws the cards.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DocumentList = factory();
})(typeof self !== "undefined" ? self : this, function () {
  /** Categories in their default order. kind matches data-ref-kind on the cards (see exhibit-ref.js). */
  const CATEGORIES = [
    { kind: "exhibit", label: "Evidence", short: "Evidence" },
    { kind: "answer", label: "The other side's answer", short: "Answer" },
    { kind: "discovery", label: "Discovery", short: "Discovery" }
  ];
  const FILTERS = ["all", ...CATEGORIES.map(c => c.kind)];
  const SORTS = [
    { value: "category", label: "Category" },
    { value: "name", label: "Name" },
    { value: "pages", label: "Most pages" }
  ];

  const pageCount = doc => (doc && Array.isArray(doc.pages) ? doc.pages.length : 0);

  /** Every document in the case: { kind, index, label, pages }, in category order then saved order. */
  function items(caseData) {
    const data = caseData || {};
    const list = [];
    (Array.isArray(data.exhibits) ? data.exhibits : []).forEach((ex, index) => {
      if (ex) list.push({ kind: "exhibit", index, label: String(ex.id || `Exhibit ${index + 1}`), pages: pageCount(ex) });
    });
    if (data.answer && Array.isArray(data.answer.pages) && data.answer.pages.length) {
      list.push({ kind: "answer", index: 0, label: "Answer", pages: pageCount(data.answer) });
    }
    (Array.isArray(data.discoveryFiles) ? data.discoveryFiles : []).forEach((doc, index) => {
      if (doc) list.push({ kind: "discovery", index, label: String(doc.id || `Discovery ${index + 1}`), pages: pageCount(doc) });
    });
    return list;
  }

  /** How many documents each filter would show: { all, exhibit, answer, discovery }. */
  function counts(list) {
    const out = { all: list.length };
    CATEGORIES.forEach(c => { out[c.kind] = list.filter(item => item.kind === c.kind).length; });
    return out;
  }

  const rank = kind => CATEGORIES.findIndex(c => c.kind === kind);
  const byName = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" });

  /**
   * The documents to show, in order. filter is "all" or a category kind; sort is "category" (saved order inside
   * each category), "name" (natural order, so Exhibit 2 comes before Exhibit 10) or "pages" (most first).
   * Ties keep category order and then saved order, so the list never jumps around between renders.
   */
  function arrange(list, { filter = "all", sort = "category" } = {}) {
    const shown = filter === "all" || !FILTERS.includes(filter) ? list.slice() : list.filter(item => item.kind === filter);
    const stable = (a, b) => rank(a.kind) - rank(b.kind) || a.index - b.index;
    const compare = sort === "name" ? (a, b) => byName(a, b) || stable(a, b)
      : sort === "pages" ? (a, b) => b.pages - a.pages || stable(a, b)
      : stable;
    return shown.sort(compare);
  }

  /** A saved view with anything unknown replaced by the default. */
  function normalizeView(view) {
    const v = view && typeof view === "object" ? view : {};
    return {
      filter: FILTERS.includes(v.filter) ? v.filter : "all",
      sort: SORTS.some(s => s.value === v.sort) ? v.sort : "category"
    };
  }

  return { CATEGORIES, FILTERS, SORTS, items, counts, arrange, normalizeView };
});
