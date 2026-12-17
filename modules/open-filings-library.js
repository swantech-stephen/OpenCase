// Function Module: My filings library (#620). Your own filed documents, kept on this computer for your account and
// never shared: save a draft to it, find one to start from in another case, export and import it as one file.
// Logic: filings-library.js.

/** The library's storage key: one per signed-in account on this computer */
const flKey = () => {
  const m = /^opencase:case:([^:]+)/.exec(String(window.caseStorageKey || ""));
  return `opencase:filings:${m ? m[1] : "local"}`;
};

window.loadFilingsLibrary = async function loadFilingsLibrary() {
  try {
    const v = typeof idbKeyval !== "undefined" ? await idbKeyval.get(flKey()) : JSON.parse(localStorage.getItem(flKey()) || "null");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
};

window.saveFilingsLibrary = async function saveFilingsLibrary(items) {
  if (typeof idbKeyval !== "undefined") await idbKeyval.set(flKey(), items);
  else localStorage.setItem(flKey(), JSON.stringify(items));
};

/** Saves a draft (by id) to the library. { entry } or { error } */
window.saveDraftToLibrary = async function saveDraftToLibrary(draftId, { tags = [], outcome = "", note = "" } = {}) {
  const draft = (caseData.drafts || []).find(d => d.id === draftId);
  if (!draft) return { error: "That draft isn't in this case." };
  const items = await loadFilingsLibrary();
  // Saving the same draft again replaces its entry
  const old = items.find(e => e.draftOf === `${caseStorageKey || "local"}|${draft.id}`);
  const entry = FilingsLibrary.entryFrom({ ...draft, html: FilingsLibrary.unmark(draft.html) }, caseData, { tags, outcome, note, id: old && old.id });
  if (!entry) return { error: "That draft is empty." };
  entry.draftOf = `${caseStorageKey || "local"}|${draft.id}`;
  await saveFilingsLibrary(FilingsLibrary.add(items, entry));
  return { entry };
};

/** Starts a new draft in this case from a library entry, with this case's names swapped in and marked */
window.startDraftFromLibrary = async function startDraftFromLibrary(entryId) {
  const entry = (await loadFilingsLibrary()).find(e => e.id === entryId);
  if (!entry) return { error: "That document isn't in your library." };
  const out = FilingsLibrary.adapt(entry, caseData);
  holdCaseHistory?.(`Start from my library: ${entry.title}`);
  createDraft(entry.type || "library", entry.title, out.html);
  const draft = caseData.drafts[0];
  draft.fromLibrary = { id: entry.id, origin: FilingsLibrary.origin(entry) };
  saveCaseState();
  return { draft, changes: out.changes, missing: out.missing, checks: out.checks, origin: FilingsLibrary.origin(entry) };
};

const flSummary = r => [
  r.changes.filter(c => c.to).length ? `${r.changes.filter(c => c.to).map(c => `${c.from} → ${c.to}`).join("; ")}.` : "",
  r.missing.length ? `This case has no ${r.missing.join(", ")} yet; those spots are marked [like this].` : "",
  r.checks ? `${r.checks} date${r.checks === 1 ? "" : "s"} or amount${r.checks === 1 ? "" : "s"} marked to check.` : ""
].filter(Boolean).join(" ");

/** Before printing or saving a PDF: library marks still in the document */
window.libraryMarksGate = async function libraryMarksGate(container) {
  const marks = container ? container.querySelectorAll("mark.fl-changed, mark.fl-check, mark.fl-missing") : [];
  if (!marks.length) return true;
  const missing = container.querySelectorAll("mark.fl-missing").length;
  const box = document.createElement("div");
  box.innerHTML = `<p>${marks.length} spot${marks.length === 1 ? " is" : "s are"} still marked from your library: names swapped in, and dates and amounts to check.${missing ? ` <strong>${missing} ${missing === 1 ? "has" : "have"} nothing filled in yet.</strong>` : ""}</p>`;
  const v = await openDialog({ title: "Check the marked spots first", content: box, actions: [
    { label: "Check them", value: "check", variant: "primary" },
    { label: "Remove the marks and continue", value: "go" }
  ] });
  if (v !== "go") return false;
  marks.forEach(m => m.replaceWith(...m.childNodes));
  window.flushActiveDraft?.();
  return true;
};

/** Asks for tags and how it went, then saves the draft */
window.openSaveToLibrary = async function openSaveToLibrary(draftId) {
  const draft = (caseData.drafts || []).find(d => d.id === draftId);
  if (!draft) return null;
  const box = document.createElement("div");
  box.className = "fl-save";
  box.id = "saveToLibraryBox";
  box.innerHTML = `
    <p class="field-hint">Keeps a copy of <strong>${esc(draft.title)}</strong> in your own library on this computer, to start from in later cases. It isn't shared with anyone.</p>
    <label class="field-label" for="flTags">Tags (comma separated)</label>
    <input id="flTags" class="field-input" placeholder="compel, discovery, state court">
    <label class="field-label" for="flOutcome">How did it go?</label>
    <select id="flOutcome" class="field-input">${FilingsLibrary.OUTCOMES.map(o => `<option value="${esc(o)}">${o ? esc(o[0].toUpperCase() + o.slice(1)) : "Don't know yet"}</option>`).join("")}</select>
    <label class="field-label" for="flNote">Note to yourself (optional)</label>
    <input id="flNote" class="field-input" placeholder="What worked, what the judge said">`;
  const v = await openDialog({ title: "Save to my library", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Save", value: "save", variant: "primary" }] });
  if (v !== "save") return null;
  const r = await saveDraftToLibrary(draftId, { tags: box.querySelector("#flTags").value, outcome: box.querySelector("#flOutcome").value, note: box.querySelector("#flNote").value });
  if (r.error) notify(r.error, "error"); else notify(`Saved "${r.entry.title}" to your library.`);
  return r;
};

/** The library window. `query` and `type` start a search (the motion builder passes its motion). */
window.openFilingsLibrary = async function openFilingsLibrary({ query = "", type = "" } = {}) {
  const box = document.createElement("div");
  box.className = "fl-box";
  box.id = "filingsLibraryBox";
  box.innerHTML = `
    <p class="field-hint">Documents you saved from your drafts, in this case or earlier ones. Kept on this computer for your account only. Starting from one swaps in this case's names and number and marks dates and amounts to check.</p>
    <div class="fl-row"><input type="search" id="flQuery" class="field-input" placeholder="Search: motion to compel, limine, letter…" value="${esc(query)}" aria-label="Search your library">
      <button type="button" class="btn-action" data-fl-export>Export</button>
      <label class="btn-action">Import<input type="file" id="flImport" accept=".json,application/json" hidden></label></div>
    <p class="field-hint" id="flStatus" role="status"></p>
    <ul class="fl-list" id="flList"></ul>`;
  let items = await loadFilingsLibrary();
  const status = t => { box.querySelector("#flStatus").textContent = t; };
  const draw = () => {
    const q = box.querySelector("#flQuery").value.trim();
    const rows = q || type ? FilingsLibrary.search(items, q, { type, limit: 100 }) : items.map(entry => ({ entry, why: "" }));
    box.querySelector("#flList").innerHTML = rows.length ? rows.map(({ entry, why }) => `
      <li class="fl-item" data-fl="${esc(entry.id)}">
        <div class="fl-head"><strong>${esc(entry.title)}</strong>${entry.outcome ? ` <span class="fl-outcome">${esc(entry.outcome)}</span>` : ""}</div>
        <div class="field-hint">${esc(FilingsLibrary.origin({ ...entry, outcome: "" }) || "No case details")}${why ? ` · ${esc(why)}` : ""}</div>
        ${entry.tags.length ? `<div class="fl-tags">${entry.tags.map(t => `<span class="fl-tag">${esc(t)}</span>`).join("")}</div>` : ""}
        ${entry.note ? `<p class="fl-note">${esc(entry.note)}</p>` : ""}
        <div class="fl-row"><button type="button" class="btn-action btn-primary" data-fl-do="start">Start a draft from this</button><button type="button" class="btn-action btn-danger" data-fl-do="delete">Remove</button></div>
      </li>`).join("") : `<li class="muted">${items.length ? "Nothing in your library matches." : "Your library is empty. Use Save to my library on a draft to add one."}</li>`;
  };
  box.querySelector("#flQuery").addEventListener("input", () => { type = ""; draw(); });
  box.querySelector("[data-fl-export]").addEventListener("click", () => {
    const blob = new Blob([FilingsLibrary.exportFile(items)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "my-filings-library.json" });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status(`Exported ${items.length} document${items.length === 1 ? "" : "s"}.`);
  });
  box.querySelector("#flImport").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = FilingsLibrary.importFile(await f.text(), items);
    if (r.error) return status(r.error);
    items = r.items; await saveFilingsLibrary(items); draw();
    status(`Added ${r.added}, updated ${r.updated}.`);
  });
  box.addEventListener("click", async e => {
    const btn = e.target.closest("[data-fl-do]");
    if (!btn) return;
    const id = btn.closest("[data-fl]").dataset.fl;
    if (btn.dataset.flDo === "delete") {
      items = items.filter(x => x.id !== id); await saveFilingsLibrary(items); draw(); return;
    }
    const r = await startDraftFromLibrary(id);
    if (r.error) return status(r.error);
    status(`"${r.draft.title}" is in your drafts. ${flSummary(r)}`);
  });
  draw();
  return openDialog({ title: "My filings library", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
