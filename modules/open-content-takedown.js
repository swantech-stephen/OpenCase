// Function Module: Content takedown (#847). Each item to get removed, its route, capture and report dates, and the
// drafts. Logic in content-takedown.js.
window.tkdEsc = function tkdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a DMCA notice ("dmca"), an impersonation report ("impersonation"), an intimate image removal request ("intimate") or a follow-up ("followup") */
window.draftTakedownDoc = function draftTakedownDoc(which = "followup", iid = "") {
  const C = ContentTakedown;
  if (!C.read(caseData).items.length) return { error: "Add the item first: its link and what it is." };
  const [title, html] = which === "dmca" ? ["DMCA takedown notice", C.dmcaHtml(caseData, { iid })]
    : which === "impersonation" ? ["Impersonation report", C.impersonationHtml(caseData, { iid })]
    : which === "intimate" ? ["Intimate image removal request", C.intimateHtml(caseData, { iid })]
    : which === "followup" ? ["Takedown follow-up", C.followUpHtml(caseData, { iid })] : [];
  if (!title) return { error: "Document is dmca, impersonation, intimate or followup." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderContentTakedown = function renderContentTakedown(wrap) {
  const C = ContentTakedown, e = tkdEsc, t = C.read(caseData), tot = C.totals(caseData);
  const STATUS = { found: "Found", captured: "Captured", reported: "Reported", overdue: "Still up: follow up", removed: "Removed" };
  const DOC = { copyright: ["dmca", "Draft DMCA notice"], impersonation: ["impersonation", "Draft report"], intimate: ["intimate", "Draft removal request"] };
  const date = (i, k, label) => `<label class="tkd-mini">${label} <input type="date" class="field-input" data-tkd-item="${e(i.id)}" data-field="${k}" value="${e(i[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Capture first, then report. A screenshot showing the link and the date, or <button type="button" class="btn-link" data-tkd-open="capture">Capture a web page</button>, and a line in the <button type="button" class="btn-link" data-tkd-open="journal">Incident journal</button>.</p>
    <div class="tkd-grid">
      <label>Your name <input class="field-input" data-tkd="name" value="${e(t.name)}"></label>
      <label>Email for replies <input class="field-input" data-tkd="email" value="${e(t.email)}"></label>
      <label>Phone <input class="field-input" data-tkd="phone" value="${e(t.phone)}"></label>
      <label>Mailing address <input class="field-input" data-tkd="address" value="${e(t.address)}"></label></div>
    <h4>Items</h4>
    <ul class="tkd-list">${t.items.map(i => { const st = C.status(i), doc = DOC[i.kind]; return `<li class="tkd-${st}">
      <span><strong>${e(i.platform || "Link")}</strong> · ${e(C.KINDS[i.kind].label)} · <em>${e(STATUS[st])}</em>${i.url ? `<br><span class="tkd-url">${e(i.url)}</span>` : ""}${i.description ? `<br>${e(i.description)}` : ""}</span>
      <span class="field-hint">${e(C.KINDS[i.kind].route)}</span>
      <span class="tkd-row-actions">${date(i, "capturedOn", "Captured")}${date(i, "reportedOn", "Reported")}
        <label class="tkd-mini">Report # <input class="field-input" data-tkd-item="${e(i.id)}" data-field="reportRef" value="${e(i.reportRef)}"></label>${date(i, "removedOn", "Removed")}</span>
      <span class="tkd-row-actions">${doc ? `<button type="button" class="btn btn-sm" data-tkd-doc="${doc[0]}" data-item="${e(i.id)}">${doc[1]}</button>` : ""}${i.reportedOn && !i.removedOn ? `<button type="button" class="btn btn-sm" data-tkd-doc="followup" data-item="${e(i.id)}">Draft follow-up</button>` : ""}<button type="button" class="btn btn-sm" data-tkd-remove="${e(i.id)}" aria-label="Remove ${e(i.url || i.platform)}">Remove</button></span></li>`; }).join("") || '<li class="field-hint">No items yet.</li>'}</ul>
    <div class="tkd-add">
      <input class="field-input tkd-span" data-new="url" placeholder="Link (https://…)" aria-label="Link">
      <input class="field-input" data-new="platform" placeholder="Site or app" aria-label="Site or app">
      <select class="field-input" data-new="kind" aria-label="What it is"><option value="">What is it?</option>${Object.entries(C.KINDS).map(([k, x]) => `<option value="${k}">${e(x.label)}</option>`).join("")}</select>
      <input type="date" class="field-input" data-new="foundOn" aria-label="Found on">
      <input class="field-input tkd-span" data-new="description" placeholder="What it is (don't paste the image)" aria-label="Description">
      <label class="tkd-check"><input type="checkbox" data-new="minor" value="yes"> The person shown was under 18</label>
      <button type="button" class="btn" data-tkd-add>Add item</button></div>
    ${tot.count ? `<p class="tkd-total">${tot.count} item${tot.count === 1 ? "" : "s"} · removed ${tot.removed}${tot.overdue ? ` · <strong>${tot.overdue} to follow up</strong>` : ""}</p>` : ""}
    <div class="tkd-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openContentTakedown = async function openContentTakedown() {
  const C = ContentTakedown, wrap = document.createElement("div");
  wrap.className = "content-takedown";
  const draw = () => renderContentTakedown(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.tkd) done(C.set(caseData, { [x.dataset.tkd]: x.value }));
    else if (x.dataset.tkdItem) done(C.updateItem(caseData, x.dataset.tkdItem, { [x.dataset.field]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.tkdAdd !== undefined) { const f = {}; wrap.querySelectorAll(".tkd-add [data-new]").forEach(i => { f[i.dataset.new] = i.type === "checkbox" ? i.checked : i.value; }); done(C.addItem(caseData, f)); }
    else if (b.dataset.tkdRemove) done(C.removeItem(caseData, b.dataset.tkdRemove));
    else if (b.dataset.tkdOpen) { wrap.closest("dialog")?.close(); (b.dataset.tkdOpen === "capture" ? openWebCapture : openIncidentJournal)?.(); }
    else if (b.dataset.tkdDoc) { const r = draftTakedownDoc(b.dataset.tkdDoc, b.dataset.item || ""); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Get something taken down", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
