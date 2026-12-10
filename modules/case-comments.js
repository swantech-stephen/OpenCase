// Comments and @mentions (issue #202): notes for the people working on a case, on an exhibit (or one of its
// pages), a chronology fact, a claim or a discovery request. Threads live in caseData.comments and never go into
// exports, productions or court documents, which don't read them. Pure logic, shared with the server's digest.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseComments = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => String(v == null ? "" : v);
  const newId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const KINDS = ["exhibits", "timeline", "counts", "interrogatories", "documentRequests", "admissions"];

  /** A lasting id for an item, added the first time someone comments on it */
  function itemKey(kind, item) {
    if (!item || typeof item !== "object") return null;
    if (kind === "exhibits") {
      if (!item.uid) item.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      return item.uid;
    }
    if (item.id == null || item.id === "") item.id = `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    return String(item.id);
  }
  const keyOf = (kind, item) => (!item || typeof item !== "object" ? null : kind === "exhibits" ? item.uid || null : item.id != null && item.id !== "" ? String(item.id) : null);

  const threads = data => (Array.isArray(data && data.comments) ? data.comments : []);

  /** The threads on one item (all its pages, for an exhibit) */
  function threadsFor(data, kind, item) {
    const key = keyOf(kind, item);
    return key ? threads(data).filter(t => t.kind === kind && t.key === key) : [];
  }
  const openCount = (data, kind, item) => threadsFor(data, kind, item).filter(t => !t.resolved).length;

  /** The email addresses @mentioned in a comment */
  function mentionsOf(text) {
    const out = new Set();
    for (const m of str(text).matchAll(/@([^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[A-Za-z]{2,})/g)) out.add(m[1].replace(/[.]+$/, "").toLowerCase());
    return [...out];
  }

  /** Starts a thread: { kind, item, label, page, author, text, at } → the thread */
  function start(data, { kind, item, label = "", page = null, author = "", text, at = new Date().toISOString() }) {
    if (!str(text).trim()) throw new Error("Write a comment first.");
    if (!Array.isArray(data.comments)) data.comments = [];
    const thread = { id: newId(), kind, key: itemKey(kind, item), label: str(label), page: Number(page) > 0 ? Number(page) : null, resolved: false, messages: [] };
    data.comments.push(thread);
    reply(data, thread.id, { author, text, at });
    return thread;
  }

  function find(data, id) {
    const t = threads(data).find(x => x.id === id);
    if (!t) throw new Error("That comment thread no longer exists.");
    return t;
  }

  function reply(data, id, { author = "", text, at = new Date().toISOString() }) {
    if (!str(text).trim()) throw new Error("Write a comment first.");
    const t = find(data, id);
    const msg = { id: newId(), author: str(author), text: str(text).trim(), at, mentions: mentionsOf(text) };
    t.messages.push(msg);
    t.resolved = false;
    return msg;
  }

  function resolve(data, id, { by = "", resolved = true, at = new Date().toISOString() } = {}) {
    const t = find(data, id);
    t.resolved = Boolean(resolved);
    t.resolvedBy = resolved ? str(by) : undefined;
    t.resolvedAt = resolved ? at : undefined;
    return t;
  }

  function remove(data, id) {
    data.comments = threads(data).filter(t => t.id !== id);
  }

  /** Open threads where someone @mentioned this email: [{ thread, message }] newest first */
  function mentionsFor(data, email) {
    const me = str(email).toLowerCase();
    if (!me) return [];
    const out = [];
    for (const t of threads(data)) {
      if (t.resolved) continue;
      const hits = (t.messages || []).filter(m => (m.mentions || []).includes(me) && str(m.author).toLowerCase() !== me);
      if (hits.length) out.push({ thread: t, message: hits[hits.length - 1] });
    }
    return out.sort((a, b) => str(b.message.at).localeCompare(str(a.message.at)));
  }

  /** Where a thread is, for lists: "Exhibit 3, page 2" */
  const placeOf = t => `${t.label || t.kind}${t.page ? `, page ${t.page}` : ""}`;

  /** Finds the item a thread is on: { kind, index, item } or null */
  function locate(data, t, lists) {
    const list = lists && lists[t.kind];
    if (!Array.isArray(list)) return null;
    const index = list.findIndex(item => keyOf(t.kind, item) === t.key);
    return index < 0 ? null : { kind: t.kind, index, item: list[index] };
  }

  return { KINDS, itemKey, keyOf, threadsFor, openCount, mentionsOf, start, reply, resolve, remove, mentionsFor, placeOf, locate };
});
