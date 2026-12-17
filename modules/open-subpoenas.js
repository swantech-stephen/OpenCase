// Subpoenas to people outside the case (issue #319): the window that drafts each subpoena from the record, records its
// service and the notice to the other parties, keeps objections, and files what comes back as tagged evidence.
// The logic is in subpoenas.js.
const spEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const spToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Adds or edits a subpoena */
window.saveSubpoena = function saveSubpoena(fields, id = null) {
  const out = id ? Subpoenas.edit(caseData, id, fields) : Subpoenas.add(caseData, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Records service of the subpoena in the service record and links it */
window.recordSubpoenaService = function recordSubpoenaService(id, { on, method = "personal", by = "", where = "" } = {}) {
  const s = Subpoenas.find(caseData, id);
  if (!s) return { error: `No subpoena ${id}.` };
  const out = recordService({ direction: "by-us", kind: "subpoena", paper: `Subpoena ${s.id} (${Subpoenas.KINDS[s.kind].toLowerCase()})`, party: s.recipient, method, on, by, where: where || s.address }, s.serviceId || null);
  if (out.error) return out;
  s.serviceId = out.entry.id;
  saveCaseState();
  return { subpoena: s, service: out.entry };
};

/** Logs the notice of the subpoena to the other parties in the correspondence log */
window.logSubpoenaNotice = function logSubpoenaNotice(id, { date = spToday(), with: to = "", method = "Email" } = {}) {
  const s = Subpoenas.find(caseData, id);
  if (!s) return { error: `No subpoena ${id}.` };
  const other = PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? caseData.caseInfo?.plaintiff : caseData.caseInfo?.defendant;
  const out = Correspondence.add(caseData, Subpoenas.noticeEntry(caseData, s, { date, with: to || other || "", method }));
  s.noticeId = out.id;
  saveCaseState();
  renderAll();
  return { subpoena: s };
};

/** Files records produced under a subpoena as exhibits tagged with it */
window.addSubpoenaProduction = async function addSubpoenaProduction(id, files) {
  const s = Subpoenas.find(caseData, id);
  if (!s || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(x => journalExhibitUid(x)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(x => !before.has(journalExhibitUid(x)));
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, Subpoenas.tagOf(s));
    s.produced = [...new Set([...(s.produced || []), journalExhibitUid(ex)])];
  }
  saveCaseState();
  renderAll();
  return added.length;
};

/** The draft subpoena in a new window, to copy onto the court's form */
window.printSubpoenaDraft = function printSubpoenaDraft(id) {
  const s = Subpoenas.find(caseData, id);
  if (!s) return notify(`No subpoena ${id}.`, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the draft subpoena.", "error");
  const requester = caseData.caseInfo?.counselName || (PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? caseData.caseInfo?.defendant : caseData.caseInfo?.plaintiff) || "";
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Subpoena ${spEsc(s.id)}</title><style>
    body { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.6; margin: 1in; color: #111; }
    h1 { text-align: center; font-size: 14pt; text-transform: uppercase; } .sp-caption { text-align: center; } .sp-sign { margin-top: 36pt; }
    .sp-note { font-family: system-ui, sans-serif; font-size: 9pt; color: #555; border-top: 1px solid #ccc; padding-top: 6pt; }
    @media print { .no-print, .sp-note { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${Subpoenas.draftHtml(caseData, s, { requester: String(requester).split(/;| a\/k\/a /i)[0].trim() })}</body></html>`);
  w.document.close();
};

window.openSubpoenas = async function openSubpoenas() {
  const wrap = document.createElement("div");
  wrap.className = "sp";
  let editing = null;
  const form = s => `<div class="sp-form" role="group" aria-label="${s ? `Edit ${spEsc(s.id)}` : "New subpoena"}">
      <div class="sp-row">
        <label>Who it's for <input class="field-input" name="recipient" value="${spEsc(s?.recipient || "")}" placeholder="Bank, phone company, employer, witness…"></label>
        <label>What it asks for <select class="field-input" name="kind">${Object.entries(Subpoenas.KINDS).map(([k, v]) => `<option value="${k}"${(s?.kind || "documents") === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      </div>
      <label>Their address <input class="field-input" name="address" value="${spEsc(s?.address || "")}"></label>
      <label>Documents to produce, one per line <textarea class="field-input" name="items" rows="4">${spEsc((s?.items || []).join("\n"))}</textarea></label>
      <div class="sp-row">
        <label>Respond by <input class="field-input" type="date" name="dueOn" value="${spEsc(s?.dueOn || "")}"></label>
        <label>Place <input class="field-input" name="place" value="${spEsc(s?.place || "")}"></label>
        <label>Issued on <input class="field-input" type="date" name="issuedOn" value="${spEsc(s?.issuedOn || "")}"></label>
      </div>
      ${s ? `<label>Objections or response <textarea class="field-input" name="objections" rows="2">${spEsc(s.objections || "")}</textarea></label>` : ""}
      <div class="sp-actions"><button type="button" class="btn btn-primary sp-save">${s ? "Save changes" : "Add subpoena"}</button>${s ? `<button type="button" class="btn sp-cancel">Cancel</button>` : ""}</div>
    </div>`;
  const draw = () => {
    const list = Subpoenas.list(caseData);
    wrap.innerHTML = `<p class="field-hint">Subpoenas for records or testimony from people outside the case: bank, phone and employer records, witnesses. Each one tracks service, notice to the other parties, objections and what was produced.</p>
      ${editing ? "" : `<details class="sp-new"${list.length ? "" : " open"}><summary class="btn">New subpoena</summary>${form(null)}</details>`}
      <ol class="sp-list">${list.map(s => {
        if (editing === s.id) return `<li class="sp-entry">${form(s)}</li>`;
        const st = Subpoenas.status(caseData, s, spToday());
        return `<li class="sp-entry" data-id="${spEsc(s.id)}">
          <div class="sp-head"><strong>${spEsc(s.id)}</strong> ${spEsc(s.recipient)} <span class="sp-badge sp-${st.state}">${spEsc(st.text)}</span></div>
          <p class="sp-meta">${spEsc(Subpoenas.KINDS[s.kind])}${s.items.length ? ` · ${s.items.length} item${s.items.length === 1 ? "" : "s"}` : ""}${s.dueOn ? ` · due ${spEsc(s.dueOn)}` : ""} · notice ${s.noticeId ? "logged" : "not logged"}${s.produced?.length ? ` · ${s.produced.map(u => spEsc(journalExhibitLabel(u) || "(removed)")).join(", ")}` : ""}</p>
          <div class="sp-actions">
            <button type="button" class="btn btn-sm sp-edit">Edit</button>
            <button type="button" class="btn btn-sm sp-draft">Draft</button>
            <button type="button" class="btn btn-sm sp-serve">${s.serviceId ? "Service recorded" : "Record service"}</button>
            <button type="button" class="btn btn-sm sp-notice"${s.noticeId ? " disabled" : ""}>Log notice to parties</button>
            <label class="btn btn-sm sp-upload">Add produced records<input type="file" multiple hidden class="sp-files"></label>
            ${OutOfStateSubpoena.review(caseData, s.id).outOfState ? `<button type="button" class="btn btn-sm sp-foreign">Another state</button>` : ""}
            ${["overdue", "objected", "produced"].includes(st.state) ? `<button type="button" class="btn btn-sm${st.state === "produced" ? "" : " btn-primary"} sp-follow">Follow up</button>` : ""}
            <button type="button" class="btn btn-sm sp-close">${s.closed ? "Reopen" : "Close"}</button>
          </div>
          ${medicalRecordsPanelHtml(s)}
          <div class="sp-serve-form" hidden role="group" aria-label="Service of ${spEsc(s.id)}">
            <label>Date served <input class="field-input" type="date" name="on" value="${spEsc(spToday())}"></label>
            <label>How <select class="field-input" name="method">${ServiceLog.METHODS.map(m => `<option value="${m.id}">${spEsc(m.label)}</option>`).join("")}</select></label>
            <label>Served by <input class="field-input" name="by"></label>
            <button type="button" class="btn btn-primary btn-sm sp-serve-save">Save service</button>
          </div>
        </li>`;
      }).join("") || `<li class="sp-empty">No subpoenas yet.</li>`}</ol>`;
  };
  wrap.addEventListener("change", async ev => {
    if (handleMedicalRecordsChange(ev)) return draw();
    if (!ev.target.matches(".sp-files")) return;
    const id = ev.target.closest(".sp-entry").dataset.id;
    const n = await addSubpoenaProduction(id, ev.target.files);
    notify(`Added ${n} record${n === 1 ? "" : "s"} tagged ${Subpoenas.tagOf({ id })}.`, "info");
    draw();
  });
  wrap.addEventListener("click", ev => {
    const li = ev.target.closest(".sp-entry");
    const id = li?.dataset.id;
    if (handleMedicalRecordsClick(ev)) return draw();
    if (ev.target.closest(".sp-save")) {
      const box = ev.target.closest(".sp-form");
      const fields = Object.fromEntries([...box.querySelectorAll("[name]")].map(el => [el.name, el.value]));
      const out = saveSubpoena(fields, editing);
      if (out.error) return notify(out.error, "error");
      editing = null;
      return draw();
    }
    if (ev.target.closest(".sp-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".sp-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".sp-draft")) return printSubpoenaDraft(id);
    if (ev.target.closest(".sp-follow")) return openSubpoenaFollowup(id);
    if (ev.target.closest(".sp-foreign")) return openOutOfStateSubpoena(id);
    if (ev.target.closest(".sp-serve")) { const f = li.querySelector(".sp-serve-form"); f.hidden = !f.hidden; return; }
    if (ev.target.closest(".sp-serve-save")) {
      const f = li.querySelector(".sp-serve-form");
      const out = recordSubpoenaService(id, Object.fromEntries([...f.querySelectorAll("[name]")].map(el => [el.name, el.value])));
      if (out.error) return notify(out.error, "error");
      return draw();
    }
    if (ev.target.closest(".sp-notice")) { const out = logSubpoenaNotice(id); if (out.error) notify(out.error, "error"); return draw(); }
    if (ev.target.closest(".sp-close")) { const s = Subpoenas.find(caseData, id); saveSubpoena({ closed: !s.closed }, id); return draw(); }
  });
  draw();
  await openDialog({ title: "Subpoenas", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
