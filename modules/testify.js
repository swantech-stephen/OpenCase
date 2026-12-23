// Shared logic: Testify, the one place for notes and the journal (like a self-hosted Memos, built in). Jot what
// happened, what someone said, an idea or a to-do, from the computer or the phone, with #tags and photos or files
// attached; say when it happened, where and who was there when that matters. Each note is time-stamped and
// fingerprinted (SHA-256 of its contents) when written; an edit keeps the earlier version and its fingerprint, so a
// note's history shows. A note can be sent on as a chronology fact or one of My statements, and the agent searches
// and adds notes. Notes from a Memos server can be brought in (fromMemos). The incident journal (#313) used to be
// its own list, caseData.journal; takeJournal() moves those entries here, keeping each one's old id and fingerprint.
// No DOM code: the panel is open-testify.js. The caller computes the SHA-256 of Testify.canonical(note).
//   caseData.testify = [{ id, text, createdAt, at?, where?, who?: [], pinned, archived, files: [uid], source, ref?, sha256,
//                         history: [{ editedAt, sha256, before: { text, files, at?, where?, who? } }], sent: { fact?, statement? },
//                         journal?: "J3", moved?: { from: "journal", id, sha256, recordedAt } }]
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
  const localStamp = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  /** When it happened, as local "YYYY-MM-DDTHH:MM" (or a plain day); "" when it can't be read */
  const cleanAt = v => { const s = str(v).trim(); if (!s) return ""; if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s) && !/(Z|[+-]\d{2}:?\d{2})$/.test(s)) return s.slice(0, 16).replace(" ", "T"); const d = new Date(s); return isNaN(d) ? "" : localStamp(d); };
  const people = v => (Array.isArray(v) ? v : str(v).split(/[,;\n]/)).map(s => str(s).trim()).filter(Boolean).slice(0, 30);
  const cleanWhere = v => str(v).trim().slice(0, 300);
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

  /** What is fingerprinted: the note's text, files and when it was first written, in a fixed order; where it happened
   *  and who was there too when the note says (a note without them keeps the fingerprint it always had) */
  function canonical(note) {
    const who = people(note.who);
    return JSON.stringify({ id: str(note.id), createdAt: str(note.createdAt), at: str(note.at || ""), source: str(note.source), text: str(note.text), files: (note.files || []).map(str),
      ...(note.where ? { where: str(note.where) } : {}), ...(who.length ? { who } : {}) });
  }

  /** A new note (not yet fingerprinted: set note.sha256 from canonical(note)). fields: { text, files, at, where, who, pinned } */
  function add(caseData, fields = {}, { now = new Date(), source = "computer", ref = "" } = {}) {
    const text = str(fields.text).replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT);
    if (!text && !(fields.files || []).length) return { error: "Write something first." };
    const notes = list(caseData);
    if (notes.length >= MAX_NOTES) return { error: `A case can hold ${MAX_NOTES} notes.` };
    const note = {
      id: nextId(caseData), text, createdAt: isoOf(fields.createdAt) || now.toISOString(), ...(cleanAt(fields.at) ? { at: cleanAt(fields.at) } : {}),
      ...(cleanWhere(fields.where) ? { where: cleanWhere(fields.where) } : {}), ...(people(fields.who).length ? { who: people(fields.who) } : {}),
      pinned: !!fields.pinned, archived: !!fields.archived, files: [...new Set((fields.files || []).map(str).filter(Boolean))].slice(0, 40),
      source: SOURCES[source] ? source : "computer", ...(ref ? { ref: str(ref).slice(0, 200) } : {}), sha256: "", history: [], sent: {}
    };
    notes.push(note);
    return { note };
  }

  /** A note by its id ("T4"), or by the id it had in the incident journal ("J3") */
  const find = (caseData, id) => { const k = str(id).trim(); return list(caseData).find(n => n.id === k || n.id === `T${k.replace(/^T/i, "")}` || (n.journal && str(n.journal).toLowerCase() === k.toLowerCase())) || null; };

  /** Changes a note's text, files, or when, where and who, keeping what it said before and that version's fingerprint */
  function edit(caseData, id, fields = {}, { now = new Date() } = {}) {
    const n = find(caseData, id);
    if (!n) return { error: `No note ${id}.` };
    const text = fields.text == null ? n.text : str(fields.text).replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT);
    const files = fields.files == null ? n.files : [...new Set(fields.files.map(str).filter(Boolean))].slice(0, 40);
    // A cleared or unreadable date keeps the one it had; where and who can be cleared
    const at = fields.at == null ? str(n.at || "") : cleanAt(fields.at) || str(n.at || "");
    const where = fields.where == null ? str(n.where || "") : cleanWhere(fields.where);
    const who = fields.who == null ? people(n.who) : people(fields.who);
    if (text === n.text && JSON.stringify(files) === JSON.stringify(n.files) && at === str(n.at || "") && where === str(n.where || "") && JSON.stringify(who) === JSON.stringify(people(n.who))) return { note: n, unchanged: true };
    if (!text && !files.length) return { error: "A note can't be empty. Delete it instead." };
    n.history = Array.isArray(n.history) ? n.history : [];
    n.history.push({ editedAt: now.toISOString(), sha256: n.sha256 || "", before: { text: n.text, files: [...(n.files || [])], ...(n.at ? { at: n.at } : {}), ...(n.where ? { where: n.where } : {}), ...(people(n.who).length ? { who: people(n.who) } : {}) } });
    n.text = text; n.files = files; n.sha256 = "";
    if (at) n.at = at; else delete n.at;
    if (where) n.where = where; else delete n.where;
    if (who.length) n.who = who; else delete n.who;
    return { note: n };
  }

  /**
   * Moves the incident journal's entries (caseData.journal, #313) into Testify, so there is one place for notes.
   * Each becomes a note with the same words, time, place, people and attachments; it keeps its old id (note.journal,
   * so "J3" still finds it and a chronology fact made from it still points at it) and the fingerprint it had
   * (note.moved.sha256). The note's own fingerprint is left empty for the caller to compute. Returns how many moved.
   */
  function takeJournal(caseData) {
    const old = Array.isArray(caseData && caseData.journal) ? caseData.journal : null;
    if (!old) return 0;
    const ids = new Map();
    let moved = 0;
    for (const e of old.slice().sort((a, b) => str(a && a.recordedAt).localeCompare(str(b && b.recordedAt)))) {
      if (!e || typeof e !== "object" || !(str(e.text).trim() || (e.exhibits || []).length)) continue;
      const jid = str(e.id);
      const have = jid && list(caseData).find(n => n.journal === jid);
      if (have) { ids.set(jid, have.id); continue; }
      const out = add(caseData, { text: e.text, at: e.at, where: e.where, who: e.who, files: e.exhibits, createdAt: e.recordedAt }, { source: e.source === "phone" ? "phone" : "computer" });
      if (!out.note) continue;
      const n = out.note;
      if (jid) n.journal = jid;
      n.moved = { from: "journal", id: jid, sha256: str(e.sha256), recordedAt: str(e.recordedAt) };
      n.history = (Array.isArray(e.history) ? e.history : []).filter(h => h && h.before).map(h => ({ editedAt: str(h.editedAt), sha256: str(h.sha256),
        before: { text: str(h.before.text), files: (h.before.exhibits || []).map(str), ...(h.before.at ? { at: str(h.before.at) } : {}), ...(h.before.where ? { where: str(h.before.where) } : {}), ...(people(h.before.who).length ? { who: people(h.before.who) } : {}) } }));
      if (e.companionSource) n.companionSource = e.companionSource;
      if ((caseData.timeline || []).some(f => f && f.journal === jid)) n.sent.fact = true;
      ids.set(jid, n.id);
      moved++;
    }
    delete caseData.journal;
    // What pointed at a journal entry points at the note now
    (Array.isArray(caseData.timeline) ? caseData.timeline : []).forEach(f => { if (f && f.journal && ids.has(f.journal) && !f.testify) f.testify = ids.get(f.journal); });
    const cp = caseData.civilProtection;
    if (cp && Array.isArray(cp.incidents)) cp.incidents = cp.incidents.map(id => ids.get(id) || id);
    return moved;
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

  /** Notes, newest first with pinned ones on top. Filters: query (every word must appear, in the text, the place or
   *  the people), tag (and its sub-tags), day (YYYY-MM-DD), from/to, person (a name or part of one), archived (false
   *  by default), has: "files" | "todo" */
  function filter(caseData, { query = "", tag = "", day = "", from = "", to = "", person = "", archived = false, has = "", pinnedFirst = true } = {}) {
    const words = norm(query).split(/[^\p{L}\p{N}#/_-]+/u).filter(Boolean);
    const p = norm(person).trim();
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
      if (p && !people(n.who).some(w => norm(w).includes(p)) && !norm(n.text).includes(p)) return false;
      if (words.length) { const hay = norm(`${n.text} ${n.id} ${n.journal || ""} ${n.where || ""} ${people(n.who).join(" ")}`); if (!words.every(w => hay.includes(w))) return false; }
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

  /** The note as a chronology fact: its day and its text without #tags or to-do marks, with where and who when it says */
  function toFact(note) {
    const text = str(note.text).replace(/(^|\s)#[\p{L}_][\p{L}\p{N}_\-/]*/gu, "$1").replace(/^\s*[-*] (\[[ xX]\] )?/gm, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
    const detail = [note.where ? `at ${note.where}` : "", people(note.who).length ? `present: ${people(note.who).join(", ")}` : ""].filter(Boolean).join("; ");
    return { date: dayOf(note), event: text && detail ? `${text} (${detail})` : text };
  }

  /** A note's state: "ok", "edited" or "changed" (it no longer matches its fingerprint), with a line that says so */
  function check(note, sha256Now) {
    if (note.sha256 && sha256Now && note.sha256 !== sha256Now) return { state: "changed", text: "Changed outside Testify: it no longer matches its fingerprint." };
    const n = (note.history || []).length;
    return n ? { state: "edited", text: `Edited ${n} time${n === 1 ? "" : "s"}, last on ${localDay(note.history[n - 1].editedAt)}. Earlier versions are kept.` } : { state: "ok", text: "Unchanged since it was written." };
  }

  /** The printable log: a table of notes, oldest first, with when each was written, its fingerprint and any edits */
  function logHtml(caseData, notes, { title = "Notes log", from = "", to = "", person = "", labelOf = id => id } = {}) {
    const info = (caseData && caseData.caseInfo) || {};
    const scope = [from || to ? `${from || "start"} to ${to || "today"}` : "all dates", person ? `involving ${person}` : ""].filter(Boolean).join(", ");
    const rows = notes.slice().sort((a, b) => str(a.at || localStamp(new Date(a.createdAt))).localeCompare(str(b.at || localStamp(new Date(b.createdAt))))).map(n => {
      const who = people(n.who), files = (n.files || []).map(labelOf).filter(Boolean), edits = (n.history || []).length;
      return `<tr><td>${esc(n.id)}${n.journal ? `<br>${esc(n.journal)}` : ""}</td><td>${esc(str(n.at || localStamp(new Date(n.createdAt))).replace("T", " "))}</td><td>${esc(n.text).replace(/\n/g, "<br>")}${n.where ? `<br><em>Where:</em> ${esc(n.where)}` : ""}${who.length ? `<br><em>Present:</em> ${esc(who.join(", "))}` : ""}${files.length ? `<br><em>Attached:</em> ${esc(files.join(", "))}` : ""}</td>` +
        `<td>${esc(str(n.createdAt).slice(0, 16).replace("T", " "))} UTC${n.source && n.source !== "computer" ? `<br>${esc(SOURCES[n.source] || n.source)}` : ""}${edits ? `<br>Edited ${edits} time${edits === 1 ? "" : "s"}` : ""}</td><td class="journal-hash">${esc(n.sha256 || "(none)")}${n.moved && n.moved.sha256 ? `<br>in the journal: ${esc(n.moved.sha256)}` : ""}</td></tr>`;
    }).join("");
    return `<h1>${esc(title)}</h1><p>${esc([info.plaintiff, info.defendant].filter(Boolean).join(" v. "))}${info.caseNumber ? `, ${esc(info.caseNumber)}` : ""}</p><p>${notes.length} note${notes.length === 1 ? "" : "s"}, ${esc(scope)}. Each note was time-stamped and fingerprinted (SHA-256) when written; edits are listed and the earlier versions are kept.</p>` +
      `<table class="journal-log"><thead><tr><th>#</th><th>When it happened</th><th>What happened</th><th>Written</th><th>Fingerprint</th></tr></thead><tbody>${rows}</tbody></table>`;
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
  function forAgent(caseData, { query = "", tag = "", from = "", to = "", person = "", max = 30 } = {}) {
    return filter(caseData, { query, tag, from, to, person }).slice(0, max).map(n => ({
      id: n.id, day: dayOf(n), ...(n.at ? { at: n.at } : {}), ...(n.where ? { where: n.where } : {}), ...(people(n.who).length ? { who: people(n.who) } : {}), text: n.text.length > 1500 ? `${n.text.slice(0, 1500)}…` : n.text, tags: tagsOf(n.text), pinned: !!n.pinned,
      files: (n.files || []).length, edited: (n.history || []).length, sent: Object.keys(n.sent || {})
    }));
  }

  /** All notes as Markdown, for a download */
  function markdown(caseData, { title = "Testify notes" } = {}) {
    const out = [`# ${title}`, ""];
    for (const n of filter(caseData, { pinnedFirst: false }).reverse()) {
      out.push(`## ${n.id} · ${dayOf(n)}${n.pinned ? " · pinned" : ""}`, "", n.text, "");
      if (n.where || people(n.who).length) out.push([n.where && `Where: ${n.where}`, people(n.who).length && `Present: ${people(n.who).join(", ")}`].filter(Boolean).join(" · "), "");
      if (n.sha256) out.push(`_SHA-256 ${n.sha256}_`, "");
    }
    return out.join("\n");
  }

  return { SOURCES, MAX_TEXT, tagsOf, canonical, add, find, edit, remove, set, dayOf, filter, tags, heatmap, html, toggleTodo, toFact, fromMemos, forAgent, markdown, list, takeJournal, check, logHtml, people };
});
