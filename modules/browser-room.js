// Browser room (#1342): how much room this browser has for the case, whether the browser has agreed to keep it, and
// what to say when a save in the browser fails. Pure wording and sums; storage-room.js asks the browser and shows it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BrowserRoom = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MB = 1024 * 1024;
  // Nearly out of room: nine tenths used, or less than this left
  const LOW_SHARE = 0.9, LOW_LEFT = 50 * MB;

  /** "310 MB", "2.4 GB", "under 1 MB" */
  function size(bytes) {
    const n = Number(bytes) || 0;
    if (n < MB) return n > 0 ? "under 1 MB" : "0 MB";
    if (n < 1024 * MB) return `${Math.round(n / MB)} MB`;
    return `${(n / (1024 * MB)).toFixed(1).replace(/\.0$/, "")} GB`;
  }

  /** A save failed because the browser has no room left (and not for some other reason) */
  function isFull(error) {
    const e = error || {};
    return /quota/i.test(String(e.name || "")) || /quota|storage is full|no space|not enough (space|room)|disk.*full/i.test(String(e.message || e || ""));
  }

  /**
   * What the browser said about its storage, made safe to use: { known, used, room, left, share, low, kept }.
   * `estimate` is navigator.storage.estimate()'s answer (or null), `persisted` navigator.storage.persisted()'s.
   */
  function state(estimate, persisted) {
    const used = Math.max(0, Number(estimate && estimate.usage) || 0);
    const room = Math.max(0, Number(estimate && estimate.quota) || 0);
    const known = room > 0;
    const left = known ? Math.max(0, room - used) : 0;
    const share = known ? Math.min(1, used / room) : 0;
    return { known, used, room, left, share, low: known && (share >= LOW_SHARE || left < LOW_LEFT), kept: persisted === true, keptKnown: typeof persisted === "boolean" };
  }

  /** One or two plain sentences on the room this browser has */
  function roomLine(s) {
    if (!s || !s.known) return "This browser didn't say how much room it has.";
    return `This browser is holding ${size(s.used)} for SuperSuit and allows about ${size(s.room)}, so ${s.left < MB ? "almost none" : `about ${size(s.left)}`} is left.`;
  }

  /** Whether the browser may clear the case on its own */
  function keptLine(s) {
    if (!s || !s.keptKnown) return "";
    return s.kept
      ? "The browser has agreed not to clear this on its own."
      : "The browser hasn't agreed to keep this: if the computer runs low on disk space it may clear it. A full backup or a cloud copy protects against that.";
  }

  /** The ways out, in the order to offer them. `can`: { cloud, history: { versions, bytes } of the earlier versions kept } */
  function ways(can = {}) {
    return [
      { id: "backup", label: "Download full backup", why: "A file with the whole case and its original files, to keep anywhere." },
      ...(can.cloud ? [{ id: "cloud", label: "Save to cloud", why: "A copy on this SuperSuit server." }] : []),
      ...(can.history && can.history.versions > 0 ? [{ id: "history", label: "Clear earlier versions",
        why: `The ${can.history.versions === 1 ? "earlier version" : `${can.history.versions} earlier versions`} kept for Undo and History${can.history.bytes >= MB ? ` take${can.history.versions === 1 ? "s" : ""} ${size(can.history.bytes)}` : " take room"}. The case itself isn't changed.` }] : []),
      { id: "retry", label: "Try saving again", why: "After freeing room, or if it was a passing problem." }
    ];
  }

  /**
   * What to tell the person when a save in this browser failed: { title, lines, toast, full }.
   * The work is still in the open tab; what's lost if the tab closes is whatever changed since the last save.
   */
  function failure(error, s, { lastSaved = "" } = {}) {
    const full = isFull(error) || !!(s && s.known && s.left < MB);
    const reason = String((error && error.message) || error || "").trim();
    const lines = [
      full
        ? "This browser has run out of the room it allows SuperSuit, so the latest changes to this case are not saved in it."
        : `This browser couldn't save the latest changes to this case${reason ? ` (${reason.slice(0, 160)})` : ""}.`,
      `Your work is still here in this tab. ${lastSaved ? `The copy in this browser is from ${lastSaved}; changes` : "Changes"} since the last save would be lost if this tab closes or reloads.`,
      ...(s && s.known ? [roomLine(s)] : []),
      full
        ? "Keep a copy now, then free up room: clear the earlier versions kept for Undo, clear other sites' stored data in the browser's settings, or free disk space on this computer."
        : "Keep a copy now, then try saving again."
    ];
    return {
      full,
      title: full ? "This browser is out of room for the case" : "The case isn't being saved in this browser",
      lines,
      toast: full
        ? "Not saved: this browser is out of room for the case. Press \"Not saved in this browser\" at the top for what to do."
        : "Not saved in this browser. Press \"Not saved in this browser\" at the top for what to do."
    };
  }

  /** Said once, ahead of time, when room is nearly gone; "" when there's nothing to say */
  function lowWarning(s) {
    if (!s || !s.low) return "";
    return `This browser is nearly out of room for the case (about ${size(s.left)} left of ${size(s.room)}). Download a full backup or save to the cloud, so nothing is lost if it fills up.`;
  }

  /** The chip's hover text when all is well */
  function chipTitle(s) {
    return ["Where this case is saved. Press for details.", s && s.known ? roomLine(s) : ""].filter(Boolean).join(" ");
  }

  return { MB, size, isFull, state, roomLine, keptLine, ways, failure, lowWarning, chipTitle };
});
