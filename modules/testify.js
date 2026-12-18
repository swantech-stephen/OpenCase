// Shared logic: Testify, quick notes for the case (like a self-hosted Memos, built in). Jot what happened, what
// someone said, an idea or a to-do, from the computer or the phone, with #tags and photos or files attached. Each
// note is time-stamped and fingerprinted (SHA-256 of its contents) when written; an edit keeps the earlier text and
// its fingerprint, so a note's history shows. A note can be sent on as a chronology fact, one of My statements, or
// an incident journal entry, and the agent searches and adds notes with the testify tool. Notes from a Memos server
// can be brought in (fromMemos). No DOM code: the panel is open-testify.js. The caller computes the SHA-256 of
// Testify.canonical(note).
//   caseData.testify = [{ id, text, createdAt, at?, pinned, archived, files: [uid], source, ref?, sha256,
//                         history: [{ editedAt, sha256, before: { text, files } }], sent: { fact?, statement?, journal? } }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Testify = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
  const MAX_TEXT = 20000, MAX_NOTES = 20000;
  const SOURCES = { computer: "Computer", phone: "Phone", memos: "Memos", agent: "Agent", chat: "Chat" };
  const list = caseData => (Array.isArray(caseData.testify) ? caseData.testify : (caseData.testify = []));
  const isoOf = v => { const d = new Date(v); return isNaN(d) ? "" : d.toISOString(); };
  // Ids are never reused, even after a delete, so a fact or statement that names T4 keeps meaning that note
  const nextId = caseData => {
    const n = list(caseData).reduce((m, x) => Math.max(m, Number(String(x.id).replace(/^T/, "")) || 0), Number(caseData.testifyLastId) || 0) + 1;
    caseData.testifyLastId = n;
    return `T${n}`;
  };

  /** The #tags in a note: letters, digits, - _ and / for nested tags (#landlord/repairs). Not "#1" or a URL's #part. */
  function tagsOf(text) {
    const out = [];
    for (const m of str(text).matchAll(/(^|[\s(\[,;])#([\p{L}_][\p{L}\p{N}_\-/]{0,60})/gu)) {
      const t = m[2].replace(/[/-]+$/, "").toLowerCase();
      if (t && !out.includes(t)) out.push(t);
    }
    return out;
  }

  /** What is fingerprinted: the note's text, files and when and where it was first written, in a fixed order */
  function canonical(note) {
    return JSON.stringify({ id: str(note.id), createdAt: str(note.createdAt), at: str(note.at || ""), source: str(note.source), text: str(note.text), files: (note.files || []).map(str) });
  }

  /** A new note (not yet fingerprinted: set note.sha256 from canonical(note)). fields: { text, files, at, pinned } */
  function add(caseData, fields = {}, { now = new Date(), source = "computer", ref = "" } = {}) {
    const text = str(fields.text).replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT);
    if (!text && !(fields.files || []).length) return { error: "Write something first." };
    const notes = list(caseData);
    if (notes.length >= MAX_NOTES) return { error: `A case can hold ${MAX_NOTES} notes.` };
    const note = {
      id: nextId(caseData), text, createdAt: isoOf(fields.createdAt) || now.toISOString(), ...(fields.at ? { at: str(fields.at).slice(0, 16) } : {}),
      pinned: !!fields.pinned, archived: !!fields.archived, files: [...new Set((fields.files || []).map(str).filter(Boolean))].slice(0, 40),
      source: SOURCES[source] ? source : "computer", ...(ref ? { ref: str(ref).slice(0, 200) } : {}), sha256: "", history: [], sent: {}
    };
    notes.push(note);
    return { note };
  }

  const find = (caseData, id) => list(caseData).find(n => n.id === id || n.id === `T${String(id).replace(/^T/i, "")}`) || null;

  /** Changes a note's text or files, keeping what it said before and that version's fingerprint */
  function edit(caseData, id, fields = {}, { now = new Date() } = {}) {
    const n = find(caseData, id);
    if (!n) return { error: `No note ${id}.` };
    const text = fields.text == null ? n.text : str(fields.text).replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT);
    const files = fields.files == null ? n.files : [...new Set(fields.files.map(str).filter(Boolean))].slice(0, 40);
    if (text === n.text && JSON.stringify(files) === JSON.stringify(n.files)) return { note: n, unchanged: true };
    if (!text && !files.length) return { error: "A note can't be empty. Delete it instead." };
    n.history = Array.isArray(n.history) ? n.history : [];
    n.history.push({ editedAt: now.toISOString(), sha256: n.sha256 || "", before: { text: n.text, files: [...(n.files || [])] } });
    n.text = text; n.files = files; n.sha256 = "";
    return { note: n };
  }

  function remove(caseData, id) {
    const notes = list(caseData), i = notes.findIndex(n => n === find(caseData, id));
    if (i < 0) return false;
    notes.splice(i, 1);
    return true;
  }

  function set(caseData, id, { pinned, archived } = {}) {
    const n = find(caseData, id);
    if (!n) return null;
    if (pinned != null) n.pinned = !!pinned;
    if (archived != null) n.archived = !!archived;
    return n;
  }

  const dayOf = n => str(n.at || "").slice(0, 10) || localDay(n.createdAt);
  function localDay(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  /** Notes, newest first with pinned ones on top. Filters: query (every word must appear), tag (and its
   *  sub-tags), day (YYYY-MM-DD), from/to, archived (false by default), has: "files" | "todo" */
  function filter(caseData, { query = "", tag = "", day = "", from = "", to = "", archived = false, has = "", pinnedFirst = true } = {}) {
    const words = norm(query).split(/[^\p{L}\p{N}#/_-]+/u).filter(Boolean);
    const t = str(tag).replace(/^#/, "").toLowerCase();
    const out = list(caseData).filter(n => {
      if (!!n.archived !== !!archived) return false;
      if (t && !tagsOf(n.text).some(x => x === t || x.startsWith(`${t}/`))) return false;
      const d = dayOf(n);
      if (day && d !== day) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (has === "files" && !(n.files || []).length) return false;
      if (has === "todo" && !/^\s*[-*] \[ \]/m.test(n.text)) return false;
      if (words.length) { const hay = norm(`${n.text} ${n.id}`); if (!words.every(w => hay.includes(w))) return false; }
      return true;
    });
    return out.sort((a, b) => (pinnedFirst ? (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) : 0) || str(b.createdAt).localeCompare(str(a.createdAt)));
  }

  /** Every tag with how many notes use it, most used first */
  function tags(caseData, { archived = false } = {}) {
    const counts = new Map();
    for (const n of list(caseData)) if (!!n.archived === !!archived) for (const t of tagsOf(n.text)) counts.set(t, (counts.get(t) || 0) + 1);
    return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }

  /** Notes per day for the last `days` days ending today, oldest first: [{ day, count }] */
  function heatmap(caseData, { days = 84, today = new Date() } = {}) {
    const counts = new Map();
    for (const n of list(caseData)) if (!n.archived) counts.set(dayOf(n), (counts.get(dayOf(n)) || 0) + 1);
    const end = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(end.getTime() - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
      return { day: d, count: counts.get(d) || 0 };
    });
  }

  /** The note as safe HTML: paragraphs, **bold**, *italic*, `code`, links, lists, - [ ] to-dos and #tags as buttons */
  function html(text) {
    const inline = s => esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
      .replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)'"]/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`)
      .replace(/(^|[\s(\[,;])#([\p{L}_][\p{L}\p{N}_\-/]{0,60})/gu, (m, pre, t) => `${pre}<button type="button" class="tf-tag" data-tag="${t.replace(/[/-]+$/, "").toLowerCase()}">#${t}</button>`);
    const out = [];
    let listOpen = false;
    str(text).split("\n").forEach((line, i) => {
      const todo = line.match(/^\s*[-*] \[( |x|X)\] (.*)$/);
      const item = !todo && line.match(/^\s*[-*] (.*)$/);
      if (todo || item) {
        if (!listOpen) { out.push("<ul>"); listOpen = true; }
        out.push(todo ? `<li class="tf-todo"><label><input type="checkbox" data-line="${i}"${todo[1] !== " " ? " checked" : ""}> ${inline(todo[2])}</label></li>` : `<li>${inline(item[1])}</li>`);
        return;
      }
      if (listOpen) { out.push("</ul>"); listOpen = false; }
      out.push(line.trim() ? `<p>${inline(line)}</p>` : "");
    });
    if (listOpen) out.push("</ul>");
    return out.join("");
  }

  /** Ticks or unticks the to-do on a line of the note's text */
  function toggleTodo(text, line) {
    const lines = str(text).split("\n");
    const l = lines[line];
    if (l == null || !/^\s*[-*] \[( |x|X)\] /.test(l)) return str(text);
    lines[line] = l.replace(/\[( |x|X)\]/, m => (m === "[ ]" ? "[x]" : "[ ]"));
    return lines.join("\n");
  }

  /** The note as a chronology fact: its day and its text without #tags or to-do marks */
  function toFact(note) {
    const event = str(note.text).replace(/(^|\s)#[\p{L}_][\p{L}\p{N}_\-/]*/gu, "$1").replace(/^\s*[-*] (\[[ xX]\] )?/gm, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
    return { date: dayOf(note), event };
  }

  /** Notes from a Memos server: its API's list ({ memos: [...] }), an array of memos, or an export. Skips ones
   *  already brought in (by the memo's name). Returns { notes: [fields], skipped } for add(…, { source: "memos" }). */
  function fromMemos(caseData, data) {
    const items = Array.isArray(data) ? data : Array.isArray(data && data.memos) ? data.memos : Array.isArray(data && data.data) ? data.data : [];
    const have = new Set(list(caseData).filter(n => n.source === "memos").map(n => n.ref));
    const notes = [];
    let skipped = 0;
    for (const m of items) {
      if (!m || typeof m !== "object") continue;
      const ref = str(m.name || m.uid || (m.id != null ? `memos/${m.id}` : ""));
      const text = str(m.content).trim();
      if (!text || (ref && have.has(ref))) { skipped++; continue; }
      const when = m.displayTime || m.createTime || (m.createdTs ? new Date(Number(m.createdTs) * 1000).toISOString() : "") || (m.createdAt || "");
      notes.push({ text, createdAt: isoOf(when), pinned: !!m.pinned, archived: m.state === "ARCHIVED" || m.rowStatus === "ARCHIVED", ref });
    }
    return { notes, skipped };
  }

  /** Notes for the agent: the ones that fit the question, short, newest first */
  function forAgent(caseData, { query = "", tag = "", max = 30 } = {}) {
    return filter(caseData, { query, tag }).slice(0, max).map(n => ({
      id: n.id, day: dayOf(n), text: n.text.length > 1500 ? `${n.text.slice(0, 1500)}…` : n.text, tags: tagsOf(n.text), pinned: !!n.pinned,
      files: (n.files || []).length, edited: (n.history || []).length, sent: Object.keys(n.sent || {})
    }));
  }

  /** All notes as Markdown, for a download */
  function markdown(caseData, { title = "Testify notes" } = {}) {
    const out = [`# ${title}`, ""];
    for (const n of filter(caseData, { pinnedFirst: false }).reverse()) {
      out.push(`## ${n.id} · ${dayOf(n)}${n.pinned ? " · pinned" : ""}`, "", n.text, "");
      if (n.sha256) out.push(`_SHA-256 ${n.sha256}_`, "");
    }
    return out.join("\n");
  }

  return { SOURCES, MAX_TEXT, tagsOf, canonical, add, find, edit, remove, set, dayOf, filter, tags, heatmap, html, toggleTodo, toFact, fromMemos, forAgent, markdown, list };
});
