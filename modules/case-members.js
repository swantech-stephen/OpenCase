// Working together on a case (issue #131). Pure logic shared by server.js and the browser: the roles an invited
// account can have, and what a save changed ("added 2 documents, 1 chronology fact"), which the server uses to
// keep contributors from deleting and to record who changed what.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseMembers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ROLES = {
    editor: { label: "Editor", desc: "Can change and delete anything" },
    contributor: { label: "Contributor", desc: "Can add and edit, but not delete" },
    viewer: { label: "Viewer", desc: "Can look, not save" },
  };
  const isRole = r => Object.prototype.hasOwnProperty.call(ROLES, r);
  const canSave = role => role === "owner" || role === "editor" || role === "contributor";
  const canDelete = role => role === "owner" || role === "editor";

  // [singular, plural] for the case's lists; others use their key
  const NAMES = {
    documents: ["document", "documents"], exhibits: ["exhibit", "exhibits"], timeline: ["chronology fact", "chronology facts"],
    counts: ["claim", "claims"], relief: ["relief item", "relief items"], arguments: ["argument", "arguments"],
    drafts: ["draft", "drafts"], interrogatories: ["interrogatory", "interrogatories"],
    documentRequests: ["request for production", "requests for production"], admissions: ["request for admission", "requests for admission"],
    people: ["person", "people"], damages: ["damages line", "damages lines"], correspondence: ["letter or conference", "letters and conferences"],
    timeEntries: ["time entry", "time entries"], costs: ["cost", "costs"], productions: ["production", "productions"],
    comments: ["comment thread", "comment threads"],
  };
  const name = (key, n) => (NAMES[key] ? NAMES[key][n === 1 ? 0 : 1] : key);

  /** { listKey: length } for each top-level list in a case */
  function listCounts(data) {
    const out = {};
    if (!data || typeof data !== "object") return out;
    Object.keys(data).forEach(k => { if (Array.isArray(data[k])) out[k] = data[k].length; });
    return out;
  }

  /** [{ key, added, removed }] for the lists whose length changed */
  function changes(before, after) {
    const a = listCounts(before), b = listCounts(after);
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .map(key => ({ key, diff: (b[key] || 0) - (a[key] || 0) }))
      .filter(c => c.diff)
      .map(c => ({ key: c.key, added: Math.max(c.diff, 0), removed: Math.max(-c.diff, 0) }));
  }

  /** "added 2 documents, 1 chronology fact; removed 1 claim", or "edits" when no list changed length */
  function summarize(before, after) {
    const list = changes(before, after);
    const part = (verb, field) => {
      const items = list.filter(c => c[field]).map(c => `${c[field]} ${name(c.key, c[field])}`);
      return items.length ? `${verb} ${items.join(", ")}` : "";
    };
    return [part("added", "added"), part("removed", "removed")].filter(Boolean).join("; ") || "edits";
  }

  /** "1 document, 2 claims": what a save removed, for refusing a contributor's save */
  const removals = (before, after) => changes(before, after).filter(c => c.removed).map(c => `${c.removed} ${name(c.key, c.removed)}`);

  return { ROLES, isRole, canSave, canDelete, listCounts, changes, summarize, removals };
});
