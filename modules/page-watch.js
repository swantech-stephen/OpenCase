// Watch a web page (issue #363): pages the person names are checked on a schedule while SuperSuit is open. Each check
// is recorded like a web capture (time, final address, the site's IP, HTTP status, SHA-256 of what the site sent),
// and a new version is kept only when the page's visible text changed, with what changed (doc-compare.js). A page
// that answers "not found" or "gone" is marked as taken down, with its last copy kept. Pure logic shared with the
// tests (no DOM); caseData.pageWatches holds the watches.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PageWatch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const webCapture = () => (isNode ? require("./web-capture") : self.WebCapture);
  const docCompare = () => (isNode ? require("./doc-compare") : self.DocCompare);
  const str = v => (v == null ? "" : String(v));
  const HOUR = 3600 * 1000;
  const EVERY = [1, 6, 24, 168];       // hours offered: hourly, 4× a day, daily, weekly
  const DEFAULT_EVERY = 24;
  const MAX_TEXT = 100000;             // characters of each version's text kept in the case
  const GONE = new Set([404, 410, 451]);

  function watchesOf(caseData) {
    if (!Array.isArray(caseData.pageWatches)) caseData.pageWatches = [];
    return caseData.pageWatches;
  }

  /** Adds a page to watch; returns { watch } or { error } */
  function add(caseData, { url, every = DEFAULT_EVERY, label = "" } = {}, now = new Date()) {
    const checked = webCapture().checkUrl(url);
    if (!checked.ok) return { error: checked.error };
    const list = watchesOf(caseData);
    const existing = list.find(w => w.url === checked.url);
    if (existing) return { watch: existing, existing: true };
    const hours = EVERY.includes(Number(every)) ? Number(every) : DEFAULT_EVERY;
    const watch = { id: `w${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, url: checked.url, label: str(label).trim(), every: hours, added: now.toISOString(), lastChecked: "", versions: [], checks: 0, gone: null, error: "", unseen: false };
    list.push(watch);
    return { watch };
  }

  function remove(caseData, id) {
    const list = watchesOf(caseData);
    const i = list.findIndex(w => w.id === id);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }

  const due = (w, now = new Date()) => !w.lastChecked || now.getTime() - Date.parse(w.lastChecked) >= (Number(w.every) || DEFAULT_EVERY) * HOUR - 60 * 1000;

  const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  // A bad character code (&#99999999;) becomes the replacement character instead of throwing
  const codePoint = n => (Number.isInteger(n) && n >= 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "\ufffd");

  /** The page's visible text: scripts, styles and tags dropped, entities decoded, blank lines squeezed */
  function textOf(html) {
    return str(html)
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<(li|p|div|h[1-6]|tr|blockquote)\b[^>]*>/gi, "\n$&")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header|\/footer|\/blockquote)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? codePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m))
      .split("\n").map(l => l.replace(/[ \t ]+/g, " ").trim()).filter(Boolean).join("\n");
  }

  // Compared without case or punctuation. Numbers count (a changed price or date matters), except on lines that are
  // counters or clocks ("1,204 views", "updated 3 minutes ago"), which change on every load.
  const NOISY = /\b(ago|views?|likes?|followers?|following|comments?|shares?|reactions?|retweets?|reposts?|seconds?|minutes?|hours?|online|visitors?|updated)\b/i;
  const comparable = t => str(t).split("\n").map(l => {
    const c = l.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, " ");
    return NOISY.test(l) ? c.replace(/\p{N}+/gu, "#") : c;
  }).join(" ").replace(/\s+/g, " ").trim();

  /** Records one check. result: { at, status, finalUrl, ip, sha256, title, text } or { at, error }.
   *  Returns what happened: { first, changed, gone, back, failed } */
  function record(w, result, now = new Date()) {
    const at = result.at || now.toISOString();
    w.lastChecked = at;
    w.checks = (w.checks || 0) + 1;
    if (result.error) { w.error = str(result.error); return { failed: true }; }
    w.error = "";
    if (GONE.has(Number(result.status))) {
      if (w.gone) return { gone: true, still: true };
      w.gone = { at, status: Number(result.status) };
      w.unseen = true;
      return { gone: true };
    }
    const back = Boolean(w.gone);
    w.gone = null;
    const last = w.versions[w.versions.length - 1];
    const text = str(result.text).slice(0, MAX_TEXT);
    if (last && comparable(last.text) === comparable(text)) {
      last.seen = at;            // still the same: when it was last seen like this
      if (back) w.unseen = true;
      return { changed: false, back };
    }
    w.versions.push({ at, seen: at, status: Number(result.status) || 0, finalUrl: str(result.finalUrl || w.url), ip: str(result.ip), sha256: str(result.sha256), title: str(result.title).slice(0, 300), text, originalId: str(result.originalId) });
    if (last) w.unseen = true;
    return { first: !last, changed: Boolean(last), back };
  }

  /** What changed between two versions (indexes into w.versions; default the last two) */
  function changes(w, from = w.versions.length - 2, to = w.versions.length - 1) {
    const a = w.versions[from], b = w.versions[to];
    if (!a || !b) return null;
    return docCompare().compare([{ page: 1, text: a.text }], [{ page: 1, text: b.text }], { ignoreCase: false });
  }

  /** The text of one version as an exhibit page: the record of where and when, then the page's text */
  function versionPage(w, i) {
    const v = w.versions[i];
    if (!v) return "";
    return [
      `Web page: ${v.finalUrl || w.url}${v.title ? `\nTitle: ${v.title}` : ""}`,
      `First seen like this: ${v.at.replace("T", " ").slice(0, 19)} UTC${v.seen && v.seen !== v.at ? `\nLast seen like this: ${v.seen.replace("T", " ").slice(0, 19)} UTC` : ""}`,
      `HTTP ${v.status || "?"} from server IP ${v.ip || "unknown"}\nSHA-256 of the page as sent: ${v.sha256 || "not recorded"}`,
      `Version ${i + 1} of ${w.versions.length} recorded by SuperSuit's page watch${w.gone ? `; the page was gone (HTTP ${w.gone.status}) when checked on ${w.gone.at.replace("T", " ").slice(0, 19)} UTC` : ""}.`,
      "", v.text
    ].join("\n");
  }

  const dueWatches = (caseData, now = new Date()) => watchesOf(caseData).filter(w => due(w, now));
  const everyText = h => ({ 1: "every hour", 6: "4 times a day", 24: "once a day", 168: "once a week" }[h] || `every ${h} hours`);

  return { EVERY, DEFAULT_EVERY, MAX_TEXT, watchesOf, add, remove, due, dueWatches, textOf, comparable, record, changes, versionPage, everyText };
});
