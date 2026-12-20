// Desktop updates (issue #321): the decisions behind auto-update, kept free of Electron so they can be tested.
// main.js asks electron-updater whether a newer release is on GitHub Releases, then uses these to decide whether
// to offer it and what to show. Nothing downloads until the person says yes.

// Release notes arrive as HTML (from GitHub) or as a list of { version, note }; the dialog shows plain text.
function notesText(info, max = 1500) {
  let notes = info && info.releaseNotes;
  if (Array.isArray(notes)) notes = notes.map(n => (n.version ? `${n.version}\n` : "") + (n.note || "")).join("\n\n");
  const text = String(notes || "")
    .replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/(p|li|h\d|div)>/gi, "\n").replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) return "No release notes were published for this version.";
  return text.length > max ? `${text.slice(0, max).trimEnd()}…\n\n(See the full notes on the release page.)` : text;
}

// Whether to offer a found update: not if the person turned automatic checks off (unless they asked), and not a
// version they chose to skip (unless they asked).
function shouldOffer(info, settings = {}, { manual = false } = {}) {
  if (!info || !info.version) return false;
  if (manual) return true;
  if (settings.updates === "off") return false;
  return settings.skipVersion !== info.version;
}

// Checking runs once a day at most on its own.
function dueForCheck(settings = {}, now = Date.now()) {
  if (settings.updates === "off") return false;
  const last = Number(settings.lastUpdateCheck) || 0;
  return now - last >= 24 * 60 * 60 * 1000;
}

function offerMessage(info, current) {
  return {
    message: `SuperSuit ${info.version} is available. You have ${current}.`,
    detail: `${notesText(info)}\n\nYour cases stay where they are. The update downloads in the background, then asks before restarting.`,
    buttons: ["Download and install", "Later", "Skip this version"]
  };
}

module.exports = { notesText, shouldOffer, dueForCheck, offerMessage };
