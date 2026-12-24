// Function Module: My statements (issue #451). Case → My statements lists everything the person has told
// SuperSuit about what happened, word for word and dated: chat messages that tell what happened, case interview
// answers with their questions, Tell your story text, and anything typed here. Below it is Case memory: short
// notes the person keeps (the agent proposes them with remember; they are never kept on their own). The AI reads
// both before it asks anything. Logic is in testimony.js; the agent tools are agent-tool-testimony.js.

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tsDay = at => (at ? new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

var testimonyUI = { box: null, query: "", editing: null, editingNote: null };

window.renderTestimonyPanel = function renderTestimonyPanel({ first = false } = {}) {
  const wrap = testimonyUI.box;
  if (!wrap || (!first && !wrap.isConnected)) return;
  const q = testimonyUI.query;
  const found = Testimony.search(caseData, q, { max: 100000 });
  const statements = q ? found.statements : Testimony.all(caseData).reverse();
  const memory = (caseData.caseMemory || []).filter(n => n.status !== "dismissed");
  const notes = q ? memory.filter(n => n.status === "pending" || found.notes.some(f => f.id === n.id)) : memory;
  const total = Testimony.counts(caseData);
  const focused = document.activeElement && wrap.contains(document.activeElement) && document.activeElement.classList.contains("ts-search");

  wrap.innerHTML = `
    <p class="field-hint">Everything you've told SuperSuit about what happened, in your own words and dated, so you never have to say it twice or lose track of it: what you told the chat and the interview, and every Testify note. The AI reads this before it asks you anything.</p>
    <div class="ts-bar">
      <input type="search" class="field-input ts-search" placeholder="Find a name, date or event" aria-label="Find in my statements" value="${esc(q)}">
      <button type="button" class="btn ts-copy">Copy all</button>
      <button type="button" class="btn ts-download">Download</button>
    </div>
    <details class="ts-new"${total.statements ? "" : " open"}>
      <summary class="btn">Add a statement</summary>
      <label class="ts-label">What happened, in your words
        <textarea class="field-input ts-new-text" rows="4" placeholder="For example: On May 3 the landlord changed the locks while I was at work."></textarea></label>
      <button type="button" class="btn btn-primary ts-add">Save statement</button>
    </details>
    <h3 class="ts-heading">Statements <span class="ts-count">${q ? `${statements.length} of ${total.statements}` : total.statements}</span></h3>
    <ol class="ts-list">${statements.map(s => testimonyUI.editing === s.id ? `
      <li class="ts-item" data-id="${esc(s.id)}">
        <textarea class="field-input ts-edit-text" rows="5" aria-label="Edit statement">${esc(s.text)}</textarea>
        <div class="ts-actions"><button type="button" class="btn btn-sm btn-primary ts-save">Save</button><button type="button" class="btn btn-sm ts-cancel">Cancel</button></div>
      </li>` : `
      <li class="ts-item" data-id="${esc(s.id)}">
        <div class="ts-meta"><span>${esc(tsDay(s.at))}</span><span class="ts-source ts-source-${esc(s.source)}">${esc(Testimony.SOURCES[s.source] || s.source)}</span>${s.edited ? `<span>edited</span>` : ""}</div>
        ${s.question ? `<p class="ts-question">Asked: ${esc(s.question)}</p>` : ""}
        <p class="ts-text">${esc(s.text).replace(/\n/g, "<br>")}</p>
        <div class="ts-actions">${s.source === "interview"
          ? `<button type="button" class="btn btn-sm ts-interview">Open the interview</button>`
          : s.note ? `<button type="button" class="btn btn-sm ts-testify">Open in Testify (${esc(s.note)})</button>`
          : `<button type="button" class="btn btn-sm ts-edit">Edit</button><button type="button" class="btn btn-sm ts-remove">Remove</button>`}</div>
      </li>`).join("") || `<li class="ts-empty">${q ? "Nothing here mentions that." : "Nothing yet. Tell the chat or the case interview what happened, or add a statement above."}</li>`}</ol>
    <h3 class="ts-heading">Case memory <span class="ts-count">${total.notes}</span></h3>
    <p class="field-hint">Short notes the AI keeps in mind in every chat. It can suggest one; you decide.</p>
    <ul class="ts-notes">${notes.map(n => testimonyUI.editingNote === n.id ? `
      <li class="ts-note" data-note="${esc(n.id)}"><input class="field-input ts-note-edit" maxlength="${Testimony.MAX_NOTE}" value="${esc(n.text)}" aria-label="Edit note">
        <button type="button" class="btn btn-sm btn-primary ts-note-save">Save</button><button type="button" class="btn btn-sm ts-note-cancel">Cancel</button></li>` : `
      <li class="ts-note${n.status === "pending" ? " is-pending" : ""}" data-note="${esc(n.id)}">
        <span class="ts-note-text">${esc(n.text)}${n.source ? ` <span class="ts-note-source">(${esc(n.source)})</span>` : ""}</span>
        ${n.status === "pending"
          ? `<span class="ts-note-ask">Suggested by the AI</span><button type="button" class="btn btn-sm btn-primary ts-note-keep">Keep</button><button type="button" class="btn btn-sm ts-note-dismiss">Dismiss</button>`
          : `<button type="button" class="btn btn-sm ts-note-change">Edit</button><button type="button" class="btn btn-sm ts-note-remove">Remove</button>`}
      </li>`).join("") || `<li class="ts-empty">No notes yet.</li>`}</ul>
    <div class="ts-bar"><input class="field-input ts-note-new" maxlength="${Testimony.MAX_NOTE}" placeholder="A fact to keep in mind, such as who someone is" aria-label="New Case memory note"><button type="button" class="btn ts-note-add">Add note</button></div>`;
  if (focused) { const s = wrap.querySelector(".ts-search"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
};

/**
 * Keeps what the person said as a Testify note (#1428): a chat message that tells what happened, a story told to be
 * split into facts, an answer to one of the AI's questions. One list holds everything they have put down; My
 * statements shows it with where it was said. Returns the note, or null when it was a request, empty or already kept.
 */
window.keepStatement = function keepStatement(text, { source = "chat", ref = "", force = false } = {}) {
  const t = String(text || "").trim();
  if (!t || !window.Testimony || !window.Testify) return null;
  if (!force && source === "chat" && !Testimony.looksLikeTestimony(t)) return null;
  const norm = x => String(x).replace(/\s+/g, " ").trim().toLowerCase();
  if (Testimony.all(caseData).some(s => norm(s.text) === norm(t))) return null;
  const out = Testify.add(caseData, { text: t }, { source: source === "chat" ? "chat" : "computer", ref: ref || Testimony.SOURCES[source] || "" });
  if (!out.note) return null;
  out.note.said = Testimony.SOURCES[source] ? source : "typed";
  // The lists a kept memory note needs exist from here on, so the agent making them later isn't a change to undo
  if (!Array.isArray(caseData.testimony)) caseData.testimony = [];
  if (!Array.isArray(caseData.caseMemory)) caseData.caseMemory = [];
  // The fingerprint takes a moment; the note is already in the list. keepStatementDone settles when it is on.
  window.keepStatementDone = testifyHash(out.note).then(h => { out.note.sha256 = h || ""; saveCaseState(); }).catch(() => {});
  return out.note;
};

function testimonyChanged() {
  saveCaseState();
  renderTestimonyPanel();
  if (typeof renderCaseChat === "function") renderCaseChat();
}

window.openTestimony = async function openTestimony() {
  const wrap = document.createElement("div");
  wrap.className = "ts";
  testimonyUI = { box: wrap, query: "", editing: null, editingNote: null };
  wrap.addEventListener("input", ev => {
    if (!ev.target.classList.contains("ts-search")) return;
    testimonyUI.query = ev.target.value;
    renderTestimonyPanel();
  });
  wrap.addEventListener("keydown", ev => {
    if (ev.key === "Enter" && ev.target.classList.contains("ts-note-new")) { ev.preventDefault(); wrap.querySelector(".ts-note-add").click(); }
  });
  wrap.addEventListener("click", async ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const id = btn.closest(".ts-item")?.dataset.id;
    const noteId = btn.closest(".ts-note")?.dataset.note;
    const has = c => btn.classList.contains(c);
    if (has("ts-add")) {
      const text = wrap.querySelector(".ts-new-text").value;
      if (!text.trim()) return notify("Write what happened first.", "error");
      // What you type here is a Testify note (#1428): one place for everything you write down
      const norm = t => String(t).replace(/\s+/g, " ").trim().toLowerCase();
      if (Testimony.all(caseData).some(s => norm(s.text) === norm(text))) return notify("That statement is already on the sheet.", "info");
      const out = await addTestifyNote({ text }, { ref: "My statements" });
      if (out.error) return notify(out.error, "error");
      notify(`Saved as Testify note ${out.note.id}.`, "success");
      return testimonyChanged();
    }
    if (has("ts-copy") || has("ts-download")) {
      const text = Testimony.sheetText(caseData, { title: `My statements${caseData.caseInfo?.caseNumber ? ` (${caseData.caseInfo.caseNumber})` : ""}` });
      if (has("ts-copy")) {
        try { await navigator.clipboard.writeText(text); notify("Copied your statements.", "success"); } catch { notify("Couldn't copy. Use Download instead.", "error"); }
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      a.download = "my-statements.txt";
      document.body.append(a); a.click(); a.remove();
      return setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    if (has("ts-edit")) { testimonyUI.editing = id; return renderTestimonyPanel(); }
    if (has("ts-cancel")) { testimonyUI.editing = null; return renderTestimonyPanel(); }
    if (has("ts-save")) {
      const out = Testimony.edit(caseData, id, btn.closest(".ts-item").querySelector(".ts-edit-text").value);
      if (out.error) return notify(out.error, "error");
      testimonyUI.editing = null;
      return testimonyChanged();
    }
    if (has("ts-remove")) {
      const ok = await confirmDialog({ title: "Remove this statement?", message: "It is taken off My statements. The chat message it came from stays in the chat.", confirmLabel: "Remove" });
      if (!ok) return;
      Testimony.remove(caseData, id);
      return testimonyChanged();
    }
    if (has("ts-testify")) { wrap.closest("dialog")?.close(); return openTestify(); }
    if (has("ts-interview")) { wrap.closest("dialog")?.close(); return openCaseInterview(); }
    if (has("ts-note-add")) {
      const input = wrap.querySelector(".ts-note-new");
      const out = Testimony.addNote(caseData, input.value);
      if (out.error) return notify(out.error, "error");
      if (out.duplicate) return notify("That note is already in Case memory.", "info");
      return testimonyChanged();
    }
    if (has("ts-note-keep") || has("ts-note-dismiss")) { Testimony.setNote(caseData, noteId, { status: has("ts-note-keep") ? "kept" : "dismissed" }); return testimonyChanged(); }
    if (has("ts-note-change")) { testimonyUI.editingNote = noteId; return renderTestimonyPanel(); }
    if (has("ts-note-cancel")) { testimonyUI.editingNote = null; return renderTestimonyPanel(); }
    if (has("ts-note-save")) {
      const out = Testimony.setNote(caseData, noteId, { text: btn.closest(".ts-note").querySelector(".ts-note-edit").value });
      if (out.error) return notify(out.error, "error");
      testimonyUI.editingNote = null;
      return testimonyChanged();
    }
    if (has("ts-note-remove")) { Testimony.removeNote(caseData, noteId); return testimonyChanged(); }
  });
  renderTestimonyPanel({ first: true });
  await openDialog({ title: "My statements", content: wrap, actions: [{ label: "Close", value: "close" }] });
  testimonyUI.box = null;
};
