// Testify: the window for notes and the journal (like Memos, built in). Write a note, say when and where it
// happened and who was there if that matters, #tag it, attach photos or files, pin, search, see busy days, print
// the log, and send a note on as a chronology fact or one of My statements. The logic is in testify.js; this file
// fingerprints notes (SHA-256 in the browser) and draws the window.

const tfEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tfDocs = () => { try { return (CaseDocs.entries(caseData) || []).map(e => e.doc); } catch { return []; } };
const tfUid = doc => doc.uid || (doc.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

/** SHA-256 of a note's contents (null where the browser can't hash) */
window.testifyHash = async function testifyHash(note) {
  if (!window.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(Testify.canonical(note)));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
};

/** A file's current label ("Exhibit 4") from the uid a note keeps */
window.testifyFileLabel = function testifyFileLabel(uid) {
  const d = tfDocs().find(x => x.uid === uid);
  return d ? d.id || d.title || d.name || "Document" : "";
};

/** Fingerprints the notes that came over from the incident journal (Testify.takeJournal leaves that to the browser) */
window.testifyHashMoved = async function testifyHashMoved() {
  const waiting = (caseData.testify || []).filter(n => n && n.moved && !n.sha256);
  if (!waiting.length) return 0;
  for (const n of waiting) n.sha256 = (await testifyHash(n)) || "";
  if (waiting.some(n => n.sha256)) saveCaseState();
  return waiting.length;
};

/** The printable log of the notes shown (when, what, where, who, fingerprints and edits), in a new window */
window.printTestifyLog = function printTestifyLog(filters = {}) {
  const notes = Testify.filter(caseData, { ...filters, pinnedFirst: false });
  const w = window.open("", "_blank");
  if (!w) { notify(tr("Allow pop-ups to print the log."), "error"); return; }
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Testify</title><style>
    body { font-family: Georgia, serif; margin: 0.6in; color: #111; } h1 { font-size: 20px; margin: 0 0 4px; }
    table { border-collapse: collapse; width: 100%; font-size: 12px; } th, td { border: 1px solid #999; padding: 6px; vertical-align: top; text-align: left; }
    .journal-hash { font-family: monospace; font-size: 10px; word-break: break-all; } @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${exportDocText(Testify.logHtml(caseData, notes, { ...filters, labelOf: testifyFileLabel }))}</body></html>`);
  w.document.close();
};

/** Adds a note and fingerprints it. fields: { text, files: [uid], at, where, who, pinned }. Returns { note } or { error }. */
window.addTestifyNote = async function addTestifyNote(fields, opts = {}) {
  const out = Testify.add(caseData, fields, opts);
  if (out.note) { out.note.sha256 = (await testifyHash(out.note)) || ""; saveCaseState(); }
  return out;
};

/** Edits a note, keeping what it said before, and fingerprints it again */
window.editTestifyNote = async function editTestifyNote(id, fields) {
  const out = Testify.edit(caseData, id, fields);
  if (out.note && !out.unchanged) { out.note.sha256 = (await testifyHash(out.note)) || ""; saveCaseState(); }
  return out;
};

/** Uploads files into the case as evidence (tagged Testify) and returns their uids */
window.testifyAttachFiles = async function testifyAttachFiles(files) {
  if (!files || !files.length) return [];
  const before = new Set(tfDocs().map(tfUid));
  await handleFiles([...files], "exhibits");
  const added = tfDocs().filter(d => !before.has(tfUid(d)));
  for (const d of added) try { CaseDocs.addTag(caseData, d, "Testify"); } catch { /* older documents */ }
  saveCaseState();
  return added.map(tfUid);
};

/** Sends a note on: "fact" (chronology) or "statement" (My statements). Once each. */
window.testifySend = async function testifySend(id, to) {
  const n = Testify.find(caseData, id);
  if (!n) return { error: `No note ${id}.` };
  n.sent = n.sent || {};
  if (n.sent[to]) return { error: `${n.id} was already sent there.` };
  if (to === "fact") {
    const f = Testify.toFact(n);
    if (!f.event) return { error: "The note has no words to make a fact of." };
    const cites = (n.files || []).map(testifyFileLabel).filter(Boolean);
    caseData.timeline = caseData.timeline || [];
    caseData.timeline.push({ date: f.date, event: cites.length ? `${f.event} (${cites.join(", ")})` : f.event, status: "Pending", response: "", testify: n.id,
      servedBy: PartySide.normalizeSide("", PartySide.defaultSide("timeline", caseData.partyRole, "manual")) });
    n.sent.fact = caseData.timeline.length;
  } else if (to === "statement") {
    if (!window.Testimony) return { error: "My statements isn't available." };
    Testimony.record(caseData, Testify.toFact(n).event || n.text, { source: "typed", force: true, ref: `Testify ${n.id}` });
    n.sent.statement = true;
  } else return { error: "Send it to fact or statement." };
  saveCaseState();
  if (to === "fact") renderAll();
  return { note: n };
};

window.openTestify = async function openTestify(opts = {}) {
  const wrap = document.createElement("div");
  wrap.className = "tf";
  const f = { query: "", tag: opts.tag || "", day: "", from: "", to: "", archived: false };
  let editing = null, pending = [], moreOpen = false;
  // When it happened, where and who was there: for a note that is a record of something (the journal's fields)
  const details = n => `<div class="tf-details">
      <label>${tr("When it happened")} <input class="field-input" type="datetime-local" name="at" value="${tfEsc(n && n.at && n.at.length === 10 ? `${n.at}T00:00` : (n && n.at) || "")}"></label>
      <label>${tr("Where")} <input class="field-input" name="where" value="${tfEsc(n && n.where)}"></label>
      <label>${tr("Who was there")} <input class="field-input" name="who" value="${tfEsc(((n && n.who) || []).join(", "))}" placeholder="${tr("Names, separated by commas")}"></label>
    </div>`;
  const detailsOf = box => Object.fromEntries(["at", "where", "who"].map(k => [k, box.querySelector(`[name=${k}]`)?.value || ""]));
  const fileChips = uids => uids.map(u => `<span class="tf-file">${tfEsc(testifyFileLabel(u) || "(removed)")}</span>`).join("");
  const draw = async () => {
    const notes = Testify.filter(caseData, f);
    const tags = Testify.tags(caseData);
    const heat = Testify.heatmap(caseData, { days: 91 });
    const max = Math.max(1, ...heat.map(h => h.count));
    const checks = await Promise.all(notes.map(async n => { if (!n.sha256) return "none"; const h = await testifyHash(n); return !h ? "none" : h === n.sha256 ? "ok" : "changed"; }));
    const card = (n, i) => editing === n.id
      ? `<article class="tf-note editing" data-id="${n.id}"><textarea class="field-input tf-edit" rows="5" aria-label="Edit ${n.id}">${tfEsc(n.text)}</textarea>
          ${details(n)}
          <div class="tf-actions"><button type="button" class="btn btn-primary tf-save-edit">Save</button><button type="button" class="btn tf-cancel">Cancel</button></div></article>`
      : `<article class="tf-note${n.pinned ? " pinned" : ""}" data-id="${n.id}">
          <header><span class="tf-when" title="${tfEsc(n.createdAt)}">${tfEsc(Testify.dayOf({ createdAt: n.createdAt }))} ${tfEsc(new Date(n.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</span>
            <span class="tf-id">${n.id}</span>${n.journal ? `<span class="tf-id" title="${tr("Its number in the incident journal, before the journal became part of Testify")}">${tfEsc(n.journal)}</span>` : ""}${n.pinned ? `<span class="tf-pin-mark">${tr("Pinned")}</span>` : ""}${n.source !== "computer" ? `<span class="tf-src">${tfEsc(tr(Testify.SOURCES[n.source] || n.source))}</span>` : ""}
            ${(n.history || []).length ? `<span class="tf-edited" title="${tfEsc(n.history.map(h => `${h.editedAt}: ${h.before.text}`).join("\n\n").slice(0, 2000))}">${tr("Edited")}</span>` : ""}
            ${checks[i] === "ok" ? `<span class="tf-hash ok" title="SHA-256 ${n.sha256}">${tr("Fingerprint matches")}</span>` : checks[i] === "changed" ? `<span class="tf-hash bad">${tr("Changed since fingerprinted")}</span>` : ""}</header>
          <div class="tf-body">${Testify.html(n.text)}</div>
          ${n.at || n.where || (n.who || []).length ? `<p class="tf-meta">${[n.at && `${tr("Happened")} ${tfEsc(n.at.replace("T", " "))}`, n.where && `${tr("Where")}: ${tfEsc(n.where)}`, (n.who || []).length && `${tr("Who was there")}: ${tfEsc(n.who.join(", "))}`].filter(Boolean).join(" · ")}</p>` : ""}
          ${(n.files || []).length ? `<div class="tf-files">${fileChips(n.files)}</div>` : ""}
          <div class="tf-actions">
            <button type="button" class="btn btn-small tf-act" data-act="pin">${n.pinned ? tr("Unpin") : tr("Pin")}</button>
            <button type="button" class="btn btn-small tf-act" data-act="edit">${tr("Edit")}</button>
            <button type="button" class="btn btn-small tf-act" data-act="fact"${n.sent?.fact ? " disabled" : ""}>${n.sent?.fact ? tr("In the chronology") : tr("Make it a fact")}</button>
            <button type="button" class="btn btn-small tf-act" data-act="statement"${n.sent?.statement ? " disabled" : ""}>${n.sent?.statement ? tr("In My statements") : tr("Add to My statements")}</button>
            <button type="button" class="btn btn-small tf-act" data-act="archive">${n.archived ? tr("Restore") : tr("Archive")}</button>
            ${n.archived ? `<button type="button" class="btn btn-small btn-danger tf-act" data-act="delete">${tr("Delete")}</button>` : ""}
          </div></article>`;
    wrap.innerHTML = `
      <p class="field-hint">${tr("Quick notes for the case: what happened, what someone said, an idea, a to-do. Use #tags. Each note is time-stamped and fingerprinted when you write it.")} ${tr("For a record of something that happened, add when, where and who was there.")}</p>
      <div class="tf-layout">
        <div class="tf-main">
          <div class="tf-compose">
            <textarea class="field-input tf-input" rows="3" placeholder="${tr("What's on your mind? #tag it")}" aria-label="${tr("New note")}"></textarea>
            <details class="tf-more"${moreOpen ? " open" : ""}><summary>${tr("When, where, who was there")}</summary>${details(null)}</details>
            <div class="tf-compose-row">
              <label class="btn btn-small tf-attach">${tr("Attach photos or files")}<input type="file" multiple hidden class="tf-file-input"></label>
              <span class="tf-pending">${pending.length ? fileChips(pending) : ""}</span>
              <span class="tf-hint">${tr("Ctrl+Enter to save")}</span>
              <button type="button" class="btn btn-primary tf-add">${tr("Save note")}</button>
            </div>
          </div>
          <div class="tf-filter">
            <input class="field-input tf-search" type="search" placeholder="${tr("Search notes")}" value="${tfEsc(f.query)}" aria-label="${tr("Search notes")}">
            ${f.tag ? `<button type="button" class="btn btn-small tf-clear" data-clear="tag">#${tfEsc(f.tag)} ×</button>` : ""}
            ${f.day ? `<button type="button" class="btn btn-small tf-clear" data-clear="day">${tfEsc(f.day)} ×</button>` : ""}
            <label class="tf-range">${tr("From")} <input class="field-input tf-from" type="date" value="${tfEsc(f.from)}"></label>
            <label class="tf-range">${tr("To")} <input class="field-input tf-to" type="date" value="${tfEsc(f.to)}"></label>
            <label class="tf-archived"><input type="checkbox" class="tf-show-archived"${f.archived ? " checked" : ""}> ${tr("Archived")}</label>
          </div>
          <div class="tf-stream">${notes.length ? notes.map(card).join("") : `<p class="tf-empty">${(caseData.testify || []).length ? tr("No notes match.") : tr("No notes yet. Write your first one above.")}</p>`}</div>
        </div>
        <aside class="tf-side">
          <div class="tf-heat" role="group" aria-label="${tr("Notes per day")}">${heat.map(h => `<button type="button" class="tf-day l${h.count ? Math.min(4, Math.ceil(h.count / max * 4)) : 0}${f.day === h.day ? " on" : ""}" data-day="${h.day}" title="${h.day}: ${h.count}" aria-label="${h.day}: ${h.count}"></button>`).join("")}</div>
          <p class="tf-count">${(caseData.testify || []).filter(n => !n.archived).length} ${tr("notes")}</p>
          <div class="tf-tags">${tags.map(t => `<button type="button" class="tf-tag${f.tag === t.tag ? " on" : ""}" data-tag="${tfEsc(t.tag)}">#${tfEsc(t.tag)} <span>${t.count}</span></button>`).join("") || `<p class="field-hint">${tr("Tags you use show here.")}</p>`}</div>
          <div class="tf-side-actions">
            <button type="button" class="btn btn-small tf-print">${tr("Print the log")}</button>
            <button type="button" class="btn btn-small tf-export">${tr("Download as Markdown")}</button>
            <button type="button" class="btn btn-small tf-phone">${tr("Phone link")}</button>
            <button type="button" class="btn btn-small tf-memos-server">${tr("Import from a Memos server")}</button>
            <label class="btn btn-small">${tr("Import a Memos file")}<input type="file" accept=".json,application/json" hidden class="tf-memos-input"></label>
          </div>
        </aside>
      </div>`;
    const input = wrap.querySelector(".tf-input");
    const save = async () => {
      const out = await addTestifyNote({ text: input.value, files: pending, ...detailsOf(wrap.querySelector(".tf-more")) });
      if (out.error) return notify(tr(out.error), "error");
      pending = []; moreOpen = false; await draw(); wrap.querySelector(".tf-input").focus();
    };
    wrap.querySelector(".tf-add").onclick = save;
    input.onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } };
    const keep = input.value;
    wrap.querySelector(".tf-file-input").onchange = async e => {
      const text = wrap.querySelector(".tf-input").value, d = detailsOf(wrap.querySelector(".tf-more"));
      moreOpen = wrap.querySelector(".tf-more").open;
      pending.push(...await testifyAttachFiles(e.target.files));
      await draw(); wrap.querySelector(".tf-input").value = text || keep;
      for (const k of Object.keys(d)) wrap.querySelector(`.tf-more [name=${k}]`).value = d[k];
    };
    let t;
    wrap.querySelector(".tf-search").oninput = e => { clearTimeout(t); t = setTimeout(async () => { f.query = e.target.value; await draw(); const s = wrap.querySelector(".tf-search"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 200); };
    wrap.querySelector(".tf-show-archived").onchange = e => { f.archived = e.target.checked; draw(); };
    wrap.querySelector(".tf-from").onchange = e => { f.from = e.target.value; draw(); };
    wrap.querySelector(".tf-to").onchange = e => { f.to = e.target.value; draw(); };
    wrap.querySelector(".tf-print").onclick = () => printTestifyLog({ query: f.query, tag: f.tag, day: f.day, from: f.from, to: f.to, archived: f.archived });
    wrap.querySelectorAll(".tf-clear").forEach(b => (b.onclick = () => { f[b.dataset.clear] = ""; draw(); }));
    wrap.querySelectorAll(".tf-tag").forEach(b => (b.onclick = () => { f.tag = f.tag === b.dataset.tag ? "" : b.dataset.tag; draw(); }));
    wrap.querySelectorAll(".tf-day").forEach(b => (b.onclick = () => { f.day = f.day === b.dataset.day ? "" : b.dataset.day; draw(); }));
    wrap.querySelectorAll(".tf-todo input").forEach(cb => (cb.onchange = async () => {
      const id = cb.closest(".tf-note").dataset.id, n = Testify.find(caseData, id);
      await editTestifyNote(id, { text: Testify.toggleTodo(n.text, Number(cb.dataset.line)) }); draw();
    }));
    wrap.querySelector(".tf-save-edit")?.addEventListener("click", async () => {
      const out = await editTestifyNote(editing, { text: wrap.querySelector(".tf-edit").value, ...detailsOf(wrap.querySelector(".tf-note.editing")) });
      if (out.error) return notify(tr(out.error), "error");
      editing = null; draw();
    });
    wrap.querySelector(".tf-cancel")?.addEventListener("click", () => { editing = null; draw(); });
    wrap.querySelectorAll(".tf-act").forEach(b => (b.onclick = async () => {
      const id = b.closest(".tf-note").dataset.id, n = Testify.find(caseData, id), act = b.dataset.act;
      if (act === "pin") Testify.set(caseData, id, { pinned: !n.pinned });
      else if (act === "archive") Testify.set(caseData, id, { archived: !n.archived });
      else if (act === "edit") editing = id;
      else if (act === "delete") { if (!confirm(tr("Delete this note for good?"))) return; Testify.remove(caseData, id); }
      else {
        const out = await testifySend(id, act);
        if (out.error) return notify(tr(out.error), "error");
        notify(tr(act === "fact" ? "Added to the chronology." : "Added to My statements."), "success");
      }
      saveCaseState(); draw();
    }));
    wrap.querySelector(".tf-export").onclick = () => {
      const blob = new Blob([Testify.markdown(caseData)], { type: "text/markdown" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "testify-notes.md" });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    wrap.querySelector(".tf-phone").onclick = async () => { await openTestifyPhoneLink(); draw(); };
    wrap.querySelector(".tf-memos-server").onclick = async () => { if (await openTestifyMemosServer()) draw(); };
    wrap.querySelector(".tf-memos-input").onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      let data;
      try { data = JSON.parse(await file.text()); } catch { return notify(tr("That file isn't JSON from Memos."), "error"); }
      const n = await importTestifyMemos(data);
      notify(`${tr("Notes brought in from Memos")}: ${n.added}${n.skipped ? ` (${n.skipped} ${tr("skipped")})` : ""}`, "success");
      draw();
    };
  };
  await testifyHashMoved();
  await draw();
  // What the phone sent comes in now, and every 20 seconds while this window is open
  const collect = async () => { if (await collectTestifyPhone() && wrap.isConnected && !editing && !wrap.querySelector(".tf-input")?.value) draw(); };
  collect();
  const timer = setInterval(() => { if (!wrap.isConnected) clearInterval(timer); else collect(); }, 20000);
  openDialog({ title: tr("Testify"), content: wrap, actions: [{ label: tr("Close"), value: null }] });
  setTimeout(() => wrap.querySelector(".tf-input")?.focus(), 50);
};

/** Brings in notes from a Memos server's export or API list; skips ones already here */
window.importTestifyMemos = async function importTestifyMemos(data) {
  const { notes, skipped } = Testify.fromMemos(caseData, data);
  let added = 0;
  for (const fields of notes) { const out = await addTestifyNote(fields, { source: "memos", ref: fields.ref }); if (out.note) added++; }
  return { added, skipped };
};
