// Shared logic: My statements and Case memory (issue #451). Everything the person tells SuperSuit about what
// happened is their account, so it is kept word for word, dated and linked to where they said it, and the agent
// reads it before asking again. Statements come from three places:
//   - the chat: a message that reads as an account of what happened ("my landlord told me on May 3…"), not a
//     request ("draft a motion"), is saved when it is sent;
//   - the case interview: its answers, with the question each answered, read from caseData.interview (not copied);
//   - Tell your story: the whole story as written, before it is split into facts;
//   - typed in by hand on the My statements panel.
// Case memory is short notes ("Exhibit 10's texts are from the second phone"). The agent proposes one with the
// remember tool; it waits in the chat with Keep and Dismiss and is never kept on its own. The person can add,
// edit and remove notes too. Kept notes and the statements that fit the current question go in every request,
// under a size cap so a small model isn't flooded. No DOM code: the panel is open-testimony.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Testimony = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const newId = p => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const MAX_STATEMENT = 20000;
  const MAX_NOTE = 400;
  const MAX_ITEMS = 2000;
  const SOURCES = { chat: "Chat", interview: "Case interview", story: "Tell your story", typed: "Typed in", testify: "Testify" };
  const STOP = new Set("a an and are as at be been but by can could did do does for from had has have he her his i if in into is it its me my of on or our she so that the their them then there they this to was we were what when where which who will with would you your".split(" "));

  const REQUEST_START = /^(please\s+)?(draft|write|make|create|generate|find|search|look|show|list|run|open|add|remove|delete|explain|summari[sz]e|check|review|compare|translate|format|fix|update|change|help|tell me|give me|can you|could you|would you|will you|how (do|can|should|would)|what (is|are|does|should)|is there|are there|should i|do i)\b/i;
  const FIRST_PERSON = /\b(i|i'm|i've|i'd|me|my|mine|we|our|us)\b/i;
  const ACCOUNT_WORDS = /\b(was|were|did|told|said|saw|heard|happened|went|came|called|texted|emailed|paid|signed|moved|left|started|stopped|asked|refused|promised|agreed|threatened|sent|received|got|gave|took|lost|broke|hit|yelled|showed up|never|always|before|after|ago|yesterday|last (week|month|year))\b/i;
  const DATE_OR_MONEY = /\b(\d{1,2}\/\d{1,2}(\/\d{2,4})?|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}|\d{4}-\d{2}-\d{2}|\$\s?\d)/i;

  /** Whether a chat message reads as the person's account of what happened rather than a request to the AI */
  function looksLikeTestimony(text) {
    const t = str(text).trim();
    if (t.length < 25) return false;
    const firstPerson = FIRST_PERSON.test(t);
    const account = ACCOUNT_WORDS.test(t) || DATE_OR_MONEY.test(t);
    // A request can still carry facts: "my landlord changed the locks on May 3, can I sue?" is kept
    if (REQUEST_START.test(t) && !(firstPerson && account && t.length >= 60)) return false;
    // A short question about the case ("what did I say about the roof?") asks; it doesn't tell
    if (/\?\s*$/.test(t) && t.length < 120 && !DATE_OR_MONEY.test(t)) return false;
    return firstPerson && account;
  }

  // Reading never adds empty lists to the case (that would count as a change in History)
  const peek = caseData => ({ statements: Array.isArray(caseData && caseData.testimony) ? caseData.testimony : [], memory: Array.isArray(caseData && caseData.caseMemory) ? caseData.caseMemory : [] });

  function lists(caseData) {
    if (!Array.isArray(caseData.testimony)) caseData.testimony = [];
    if (!Array.isArray(caseData.caseMemory)) caseData.caseMemory = [];
    return { statements: caseData.testimony, memory: caseData.caseMemory };
  }

  /** Saves what the person said, once: { source: "chat"|"typed", at, ref } → the entry, or null when skipped */
  function record(caseData, text, { source = "chat", at = Date.now(), ref = "", force = false } = {}) {
    const t = str(text).trim().slice(0, MAX_STATEMENT);
    if (!t) return null;
    if (!force && source === "chat" && !looksLikeTestimony(t)) return null;
    const { statements } = lists(caseData);
    const key = norm(t);
    if (statements.some(s => norm(s.text) === key)) return null;
    const entry = { id: newId("st"), text: t, source: SOURCES[source] ? source : "typed", at: Number(at) || Date.now(), ...(ref ? { ref: clip(ref, 120) } : {}) };
    statements.push(entry);
    if (statements.length > MAX_ITEMS) statements.splice(0, statements.length - MAX_ITEMS);
    return entry;
  }

  /** The interview's answers, each with the question it answered (read live, so edits there show here) */
  function interviewStatements(caseData) {
    const turns = caseData && caseData.interview && Array.isArray(caseData.interview.turns) ? caseData.interview.turns : [];
    const out = [];
    let question = "";
    turns.forEach((t, i) => {
      if (!t) return;
      if (t.role === "q") { question = str(t.text); return; }
      if (t.role !== "a") return;
      const text = str(t.text).trim();
      if (!text || /^\(Skipped\./.test(text)) return;
      out.push({ id: `iv-${i}`, text, source: "interview", at: Number(t.at) || 0, question, turn: i });
    });
    return out;
  }

  /**
   * Testify notes as statements (#1428): what the person jotted down is what they've said. Read live, so an edit in
   * Testify shows here. Archived notes, notes with no words, and a note already sent to the sheet are left out.
   */
  function testifyStatements(caseData) {
    const notes = caseData && Array.isArray(caseData.testify) ? caseData.testify : [];
    const sent = new Set(peek(caseData).statements.map(s => str(s.ref)).filter(r => /^Testify /.test(r)).map(r => r.slice(8)));
    return notes.filter(n => n && !n.archived && str(n.text).trim() && !sent.has(n.id)).map(n => {
      const extra = [str(n.where).trim() ? `Where: ${str(n.where).trim()}` : "", Array.isArray(n.who) && n.who.length ? `Who was there: ${n.who.join(", ")}` : ""].filter(Boolean);
      return { id: `tf-${n.id}`, text: `${str(n.text).trim()}${extra.length ? `\n(${extra.join(". ")})` : ""}`, source: SOURCES[n.said] && n.said !== "testify" ? n.said : "testify", at: Date.parse(n.at || n.createdAt) || 0, note: n.id, ...(str(n.ref).trim() ? { ref: str(n.ref).trim() } : {}) };
    });
  }

  /** Every statement, oldest first: { id, text, source, at, question?, ref?, turn?, note? } */
  function all(caseData) {
    const { statements } = peek(caseData);
    return [...statements.map(s => ({ ...s })), ...interviewStatements(caseData), ...testifyStatements(caseData)].sort((a, b) => (a.at || 0) - (b.at || 0));
  }

  function edit(caseData, id, text) {
    const s = lists(caseData).statements.find(x => x.id === id);
    if (!s) return { error: /^tf-/.test(str(id)) ? "That is a Testify note: change it in Testify, where its earlier wording is kept." : "That statement isn't on the sheet (an interview answer is edited in the interview)." };
    const t = str(text).trim();
    if (!t) return { error: "A statement can't be empty. Remove it instead." };
    s.text = t.slice(0, MAX_STATEMENT);
    s.edited = Date.now();
    return { ok: true };
  }

  function remove(caseData, id) {
    const list = lists(caseData).statements;
    const i = list.findIndex(x => x.id === id);
    if (i < 0) return { error: /^tf-/.test(str(id)) ? "That is a Testify note: remove or archive it in Testify." : "That statement isn't on the sheet." };
    list.splice(i, 1);
    return { ok: true };
  }

  // --- Case memory ---

  /** A note proposed by the agent (pending) or added by the person (kept) */
  function addNote(caseData, text, { source = "", by = "person", at = Date.now() } = {}) {
    const t = clip(text, MAX_NOTE);
    if (t.length < 3) return { error: "Write the note first." };
    const { memory } = lists(caseData);
    const same = memory.find(n => norm(n.text) === norm(t) && n.status !== "dismissed");
    if (same) return { note: same, duplicate: true };
    const note = { id: newId("mem"), text: t, status: by === "agent" ? "pending" : "kept", by, at: Number(at) || Date.now(), ...(source ? { source: clip(source, 160) } : {}) };
    memory.push(note);
    if (memory.length > MAX_ITEMS) memory.splice(0, memory.length - MAX_ITEMS);
    return { note };
  }

  function setNote(caseData, id, { status, text } = {}) {
    const n = lists(caseData).memory.find(x => x.id === id);
    if (!n) return { error: "That note isn't in Case memory." };
    if (status === "kept" || status === "dismissed") n.status = status;
    if (text != null) {
      const t = clip(text, MAX_NOTE);
      if (!t) return { error: "A note can't be empty. Remove it instead." };
      n.text = t;
    }
    return { ok: true, note: n };
  }

  function removeNote(caseData, id) {
    const list = lists(caseData).memory;
    const i = list.findIndex(x => x.id === id);
    if (i < 0) return { error: "That note isn't in Case memory." };
    list.splice(i, 1);
    return { ok: true };
  }

  const kept = caseData => peek(caseData).memory.filter(n => n.status === "kept");
  const pending = caseData => peek(caseData).memory.filter(n => n.status === "pending");

  // --- Reading it back ---

  const words = s => norm(s).split(" ").filter(w => w.length > 2 && !STOP.has(w));

  /** Items with the most words in common with the query first; ties keep the newest first */
  function rank(items, query, textOf) {
    const q = new Set(words(query));
    return items
      .map((it, i) => {
        const w = new Set(words(textOf(it)));
        let hit = 0;
        q.forEach(x => { if (w.has(x)) hit += 1; });
        return { it, hit, i };
      })
      .sort((a, b) => b.hit - a.hit || b.i - a.i)
      .map(x => ({ ...x.it, _hits: x.hit }));
  }

  /** Statements and notes with these words: { statements, notes } (all of them, newest first, without a query) */
  function search(caseData, query = "", { max = 20 } = {}) {
    const q = str(query).trim();
    const st = all(caseData);
    const notes = kept(caseData);
    if (!q) return { statements: st.slice(-max).reverse(), notes: notes.slice(-max).reverse() };
    const need = words(q).length ? 1 : 0;
    return {
      statements: rank(st, q, s => `${s.question || ""} ${s.text}`).filter(s => s._hits >= need).slice(0, max).map(({ _hits, ...s }) => s),
      notes: rank(notes, q, n => n.text).filter(n => n._hits >= need).slice(0, max).map(({ _hits, ...n }) => n)
    };
  }

  const day = at => { if (!at) return ""; const d = new Date(at); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };   // the local day it was said
  const line = s => `- ${day(s.at) ? `(${day(s.at)}, ${SOURCES[s.source] || s.source}) ` : ""}${s.question ? `Asked "${clip(s.question, 120)}": ` : ""}${str(s.text).replace(/\s+/g, " ").trim()}`;

  /**
   * The block for a request's context: kept notes, then the statements that fit `query` best, within `budget`
   * characters. `skipInterview` leaves out the interview's answers (the interview has its own transcript).
   */
  function contextBlock(caseData, { query = "", budget = 4000, skipInterview = false } = {}) {
    const notes = kept(caseData);
    let st = all(caseData);
    if (skipInterview) st = st.filter(s => s.source !== "interview");
    if (!notes.length && !st.length) return "";
    const parts = [];
    let used = 0;
    const room = n => used + n <= budget;
    if (notes.length) {
      const ordered = query ? rank(notes, query, n => n.text) : [...notes].reverse();
      const lines = [];
      for (const n of ordered) { const l = `- ${n.text}`; if (!room(l.length + 1)) break; lines.push(l); used += l.length + 1; }
      if (lines.length) parts.push(`CASE MEMORY (notes the user kept${lines.length < notes.length ? `; ${notes.length - lines.length} more not shown` : ""}):\n${lines.join("\n")}`);
    }
    if (st.length) {
      const ordered = query ? rank(st, query, s => `${s.question || ""} ${s.text}`) : [...st].reverse();
      const lines = [];
      for (const s of ordered) {
        let l = line(s);
        if (l.length > 1200) l = `${l.slice(0, 1199)}…`;
        if (!room(l.length + 1)) { if (lines.length) break; l = `${l.slice(0, Math.max(0, budget - used - 2))}…`; }
        lines.push(l); used += l.length + 1;
        if (used >= budget) break;
      }
      const more = st.length - lines.length;
      if (lines.length) parts.push(`WHAT THE USER HAS ALREADY TOLD YOU (their own words; don't ask again for what's here${more > 0 ? `; ${more} more statements, read them with read_my_statements` : ""}):\n${lines.join("\n")}`);
    }
    return parts.join("\n\n");
  }

  /** The whole sheet as plain text, oldest first, for copying or printing */
  function sheetText(caseData, { title = "My statements" } = {}) {
    const st = all(caseData);
    const notes = kept(caseData);
    const out = [title, ""];
    st.forEach((s, i) => {
      out.push(`${i + 1}. ${day(s.at) || "(no date)"} · ${SOURCES[s.source] || s.source}${s.edited ? " · edited" : ""}`);
      if (s.question) out.push(`   Question: ${s.question}`);
      out.push(...str(s.text).split("\n").map(l => `   ${l}`), "");
    });
    if (!st.length) out.push("(Nothing yet.)", "");
    if (notes.length) out.push("Case memory", "", ...notes.map(n => `- ${n.text}`), "");
    return out.join("\n");
  }

  function counts(caseData) {
    return { statements: all(caseData).length, notes: kept(caseData).length, pending: pending(caseData).length };
  }

  return { dayOf: day, SOURCES, MAX_NOTE, looksLikeTestimony, record, interviewStatements, testifyStatements, all, edit, remove, addNote, setNote, removeNote, kept, pending, search, contextBlock, sheetText, counts };
});
