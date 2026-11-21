// Shared with Node (tests): which collapsible sections are open, remembered per case.
// Pure logic only. The DOM side lives in collapse-toggle.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CollapseState = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PREFIX = "opencase.collapse.";

  /** Storage key for a case. The app has no case id, so use the case number, then the parties, then a shared default. */
  function storageKey(caseData) {
    const info = (caseData && caseData.caseInfo) || {};
    const label = String(info.caseNumber || [info.plaintiff, info.defendant].filter(Boolean).join(" v ") || "default").trim().toLowerCase();
    return PREFIX + label;
  }

  /** Saved choices for a case: { sectionId: true (open) | false (collapsed) }. Never throws. */
  function load(storage, key) {
    try {
      const parsed = JSON.parse(storage.getItem(key) || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const clean = {};
      Object.keys(parsed).forEach(id => { if (typeof parsed[id] === "boolean") clean[id] = parsed[id]; });
      return clean;
    } catch (e) { return {}; }
  }

  function save(storage, key, state) {
    try { storage.setItem(key, JSON.stringify(state)); } catch (e) { /* storage full or blocked: keep working in memory */ }
  }

  /** A section the user never touched falls back to defaultOpen (true when not given). */
  function isOpen(state, id, defaultOpen) {
    return typeof state[id] === "boolean" ? state[id] : defaultOpen !== false;
  }

  return { PREFIX, storageKey, load, save, isOpen };
});
