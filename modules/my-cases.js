// Function Module: openMyCases — File → My cases (issue #200). An account can keep more than one case: open,
// create, rename, archive, restore or delete them. Each case has its own cloud copy, versions, sharing, original
// files and copy in this browser; switching reloads the page into the other case (openCaseFor, case-access.js).
window.openMyCases = async function openMyCases() {
  const box = document.createElement("div");
  box.className = "case-access my-cases";
  let cases = [];
  let current = null;
  let editing = null; // id of the case being renamed
  const load = async () => {
    const res = await fetch("/api/cases");
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    cases = out.cases || [];
    current = Number(out.current);
  };
  const call = async (url, method, body) => {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    return out;
  };
  const saved = c => (c.updatedAt ? `saved ${new Date(CloudVersions.timeOf(c.updatedAt)).toLocaleString(uiLocale())}` : "not saved to the cloud yet");
  const row = c => c.id === editing ? `<li data-id="${Number(c.id)}">
      <input type="text" class="field-input" name="rename" value="${esc(c.name)}" aria-label="Case name" placeholder="Blank uses the parties' names">
      <span class="my-cases-actions">
        <button type="button" class="btn btn-small btn-primary" data-act="save-name">Save</button>
        <button type="button" class="btn btn-small" data-act="cancel">Cancel</button>
      </span>
    </li>` : `<li data-id="${Number(c.id)}">
      <span><strong>${esc(c.name)}</strong> <span class="muted">· ${esc(saved(c))}</span></span>
      <span class="my-cases-actions">
        ${c.archived
          ? `<button type="button" class="btn btn-small" data-act="restore">Restore</button>
             <button type="button" class="btn btn-small btn-danger" data-act="delete">Delete</button>`
          : `${c.id === current ? `<span class="muted">Open now</span>` : `<button type="button" class="btn btn-small" data-act="open">Open</button>`}
             <button type="button" class="btn btn-small" data-act="rename">Rename</button>
             ${c.primary ? "" : `<button type="button" class="btn btn-small" data-act="archive">Archive</button>`}`}
      </span>
    </li>`;
  const render = () => {
    const active = cases.filter(c => !c.archived);
    const archived = cases.filter(c => c.archived);
    box.innerHTML = `
      <fieldset class="case-access-invite"><legend>New case</legend>
        <div class="case-access-fields">
          <input type="text" class="field-input" name="name" placeholder="Case name, e.g. Smith v. Jones" aria-label="New case name">
          <button type="button" class="btn btn-primary" data-act="create">Create and open</button>
        </div>
      </fieldset>
      <ul class="case-access-list">${active.map(row).join("")}</ul>
      ${archived.length ? `<h3 class="my-cases-heading">Archived</h3><ul class="case-access-list">${archived.map(row).join("")}</ul>` : ""}
      <p class="muted">Each case keeps its own cloud copy, versions, people with access and original files. Archived cases leave reminder emails and can be deleted for good.</p>`;
  };
  try { await load(); } catch (err) { notify(`Couldn't list your cases: ${err.message}`, "error"); return; }
  render();
  box.addEventListener("keydown", ev => {
    if (ev.key !== "Enter") return;
    const act = ev.target.name === "rename" ? "save-name" : ev.target.name === "name" ? "create" : null;
    if (!act) return;
    ev.preventDefault();
    box.querySelector(`[data-act="${act}"]`)?.click();
  });
  box.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    const id = Number(b.closest("[data-id]")?.dataset.id);
    const c = cases.find(x => x.id === id);
    try {
      if (b.dataset.act === "create") {
        const name = box.querySelector("[name=name]").value.trim();
        const out = await call("/api/cases", "POST", { name });
        box.closest("dialog")?.close("open");
        await openCaseFor(out.id);
        return;
      }
      if (b.dataset.act === "open") { box.closest("dialog")?.close("open"); await openCaseFor(c.primary ? null : id); return; }
      if (b.dataset.act === "rename") { editing = id; render(); box.querySelector("[name=rename]")?.select(); return; }
      if (b.dataset.act === "cancel") { editing = null; render(); return; }
      if (b.dataset.act === "save-name") {
        await call(`/api/cases/${id}`, "PATCH", { name: box.querySelector("[name=rename]").value });
        editing = null;
      }
      if (b.dataset.act === "archive") await call(`/api/cases/${id}`, "PATCH", { archived: true });
      if (b.dataset.act === "restore") await call(`/api/cases/${id}`, "PATCH", { archived: false });
      if (b.dataset.act === "delete") {
        const ok = await confirmDialog({ title: `Delete ${c.name}?`, message: "This deletes its cloud copy, saved versions, sharing and original files on the server for good. Download a full backup first if you might need it.", confirmLabel: "Delete for good", danger: true });
        if (!ok) return;
        await call(`/api/cases/${id}`, "DELETE");
      }
      const wasCurrent = id === current && b.dataset.act === "archive";
      await load();
      render();
      if (wasCurrent) { box.closest("dialog")?.close("open"); await openCaseFor(null); return; }
      loadCaseAccess();
    } catch (err) {
      notify(err.message, "error");
    }
  });
  await openDialog({ title: "My cases", content: box, actions: [{ label: "Close", value: "close" }] });
};
