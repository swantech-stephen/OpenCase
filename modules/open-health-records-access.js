// Function Module: Your health records (#947). Requests under HIPAA's right of access, the answer dates, fees, the
// records that came back, and drafts. Logic in health-records-access.js.
window.hraEsc = function hraEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request ("request"), a follow-up ("followup") or an HHS OCR complaint summary ("ocr") for one request */
window.draftHealthRecordsDoc = function draftHealthRecordsDoc(id, which = "request") {
  const H = HealthRecordsAccess, r = H.find(caseData, id), name = getDocumentContext?.().activeParty?.name || "";
  if (!r) return { error: `No request ${id}.` };
  const [title, html] = which === "request" ? [`Request for my health records: ${r.holder}`, H.requestHtml(r, { name })]
    : which === "followup" ? [`Follow-up on my health records request: ${r.holder}`, H.followUpHtml(r, { name })]
    : which === "ocr" ? [`HHS OCR complaint: ${r.holder}`, H.ocrComplaintHtml(r, { name })] : [];
  if (!title) return { error: "Document is request, followup or ocr." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the records that came back as exhibits tagged with the request, with the request in their chain of custody */
window.addHealthRecordsFiles = async function addHealthRecordsFiles(id, files) {
  const H = HealthRecordsAccess, r = H.find(caseData, id);
  if (!r || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(x => journalExhibitUid(x)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(x => !before.has(journalExhibitUid(x)));
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, H.tagOf(r));
    ex.healthRecordsRequest = { id: r.id, holder: r.holder, sentOn: r.sentOn, law: "45 C.F.R. 164.524", at: new Date().toISOString() };
  }
  H.markReceived(caseData, id, added.map(x => journalExhibitUid(x)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderHealthRecordsAccess = function renderHealthRecordsAccess(wrap) {
  const H = HealthRecordsAccess, e = hraEsc, t = H.read(caseData);
  const opt = (map, v, blank = "") => (blank ? `<option value="">${e(blank)}</option>` : "") + Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const amt = c => (c ? (c / 100).toFixed(2) : "");
  const card = r => {
    const s = H.status(r), fee = H.feeIssue(r), f = k => `data-hra-id="${e(r.id)}" data-field="${k}"`;
    return `<li class="hra-entry hra-${s.kind}" data-id="${e(r.id)}">
      <div class="hra-head"><strong>${e(r.holder)}</strong> <span class="hra-badge">${e(s.text)}</span>${r.received.length ? ` <span class="hra-got">${r.received.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</span>` : ""}</div>
      <div class="hra-grid">
        <label>Records <input class="field-input" ${f("records")} value="${e(r.records)}" placeholder="Complete record, imaging, billing..."></label>
        <label>Dates of care <input class="field-input" ${f("dates")} value="${e(r.dates)}" placeholder="2025 to now"></label>
        <label>Format <select class="field-input" ${f("format")}>${opt(H.FORMATS, r.format, "Not sure")}</select></label>
        <label>Sent on <input type="date" class="field-input" ${f("sentOn")} value="${e(r.sentOn)}"></label>
        <label>Sent by <select class="field-input" ${f("sentHow")}>${opt(H.SENT_HOW, r.sentHow, "Not sure")}</select></label>
        <label>Extension notice on <input type="date" class="field-input" ${f("extensionOn")} value="${e(r.extensionOn)}"></label>
        <label>Fee quoted ($) <input class="field-input" inputmode="decimal" ${f("feeQuoted")} value="${amt(r.feeQuoted)}"></label>
        <label class="hra-check"><input type="checkbox" ${f("perPage")}${r.perPage ? " checked" : ""}> Charged per page</label>
        <label>Denied on <input type="date" class="field-input" ${f("deniedOn")} value="${e(r.deniedOn)}"></label>
        <label>Reason given <input class="field-input" ${f("deniedWhy")} value="${e(r.deniedWhy)}"></label>
        <label>Received on <input type="date" class="field-input" ${f("receivedOn")} value="${e(r.receivedOn)}"></label>
      </div>
      ${fee ? `<p class="hra-fee">${e(fee)}</p>` : ""}
      <div class="hra-actions">
        <button type="button" class="btn btn-sm btn-primary" data-hra-doc="request" aria-label="Draft request to ${e(r.holder)}">Draft: request</button>
        <button type="button" class="btn btn-sm" data-hra-doc="followup" aria-label="Draft follow-up to ${e(r.holder)}">Draft: follow-up</button>
        <button type="button" class="btn btn-sm" data-hra-doc="ocr" aria-label="Draft OCR complaint about ${e(r.holder)}">Draft: OCR complaint</button>
        <label class="btn btn-sm hra-upload">Add records received<input type="file" multiple hidden class="hra-files" aria-label="Add records received from ${e(r.holder)}"></label>
        <button type="button" class="btn btn-sm" data-hra-remove aria-label="Remove request to ${e(r.holder)}">Remove</button>
      </div></li>`;
  };
  wrap.innerHTML = `
    <p class="hra-intro">You have a right to copies of your own records from a doctor, hospital, pharmacy or health plan (45 C.F.R. 164.524). Add one request for each.</p>
    ${t.requests.length ? `<ul class="hra-list">${t.requests.map(card).join("")}</ul>` : ""}
    <div class="hra-add">
      <input class="field-input" data-new-hra="holder" placeholder="Doctor, hospital or plan" aria-label="Who has the records">
      <select class="field-input" data-new-hra="kind" aria-label="Kind">${opt(H.KINDS, "provider")}</select>
      <input class="field-input" data-new-hra="records" placeholder="Which records" aria-label="Which records">
      <select class="field-input" data-new-hra="format" aria-label="Format">${opt(H.FORMATS, "electronic")}</select>
      <button type="button" class="btn" data-hra-add>Add request</button>
    </div>
    <div class="hra-links"><button type="button" class="btn-link" data-hra-open="subpoenas">Subpoenas (records of others)</button><button type="button" class="btn-link" data-hra-open="bills">Medical bills</button><button type="button" class="btn-link" data-hra-open="deadlines">Deadlines</button></div>
    <div class="hra-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHealthRecordsAccess = async function openHealthRecordsAccess() {
  const H = HealthRecordsAccess, wrap = document.createElement("div");
  wrap.className = "health-records";
  const draw = () => renderHealthRecordsAccess(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".hra-files")) {
      const id = x.closest(".hra-entry").dataset.id, n = await addHealthRecordsFiles(id, x.files);
      notify(`Added ${n} record${n === 1 ? "" : "s"} tagged ${H.tagOf({ id })}.`, "info");
      draw(); return;
    }
    if (!x.dataset.hraId) return;
    const v = x.type === "checkbox" ? x.checked : x.value;
    if (x.dataset.field === "holder" && !String(v).trim()) return;
    done(H.update(caseData, x.dataset.hraId, { [x.dataset.field]: v }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const id = b.closest(".hra-entry")?.dataset.id;
    if ("hraAdd" in b.dataset) {
      const f = {}; wrap.querySelectorAll("[data-new-hra]").forEach(i => { f[i.dataset.newHra] = i.value; });
      done(H.add(caseData, f));
    } else if ("hraRemove" in b.dataset) done(H.remove(caseData, id));
    else if (b.dataset.hraDoc) { const r = draftHealthRecordsDoc(id, b.dataset.hraDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.hraOpen) { wrap.closest("dialog")?.close(); ({ subpoenas: () => openSubpoenas?.(), bills: () => openMedicalBills?.(), deadlines: () => openDeadlines?.() })[b.dataset.hraOpen]?.(); }
  });
  await openDialog({ title: "Your health records", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
