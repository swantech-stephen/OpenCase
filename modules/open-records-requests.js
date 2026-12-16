// Public records requests (#459): the window that drafts each request from the case, tracks it, and files what
// comes back as evidence linked to it. The logic is in records-requests.js.
const prEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const prToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Adds or edits a records request */
window.saveRecordsRequest = function saveRecordsRequest(fields, id = null) {
  const out = id ? RecordsRequests.edit(caseData, id, fields) : RecordsRequests.add(caseData, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** The court whose law a new request defaults to: the case's state, or FOIA */
window.recordsRequestDefaultLaw = function recordsRequestDefaultLaw() {
  const id = (() => { try { return Jurisdictions.forCase(caseData).id; } catch { return ""; } })();
  return RecordsRequests.LAWS[id] && id !== "US" ? id : "US";
};

/** Files records an agency sent as exhibits tagged with the request, with the request in their chain of custody */
window.addRecordsRequestFiles = async function addRecordsRequestFiles(id, files) {
  const r = RecordsRequests.find(caseData, id);
  if (!r || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(x => journalExhibitUid(x)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(x => !before.has(journalExhibitUid(x)));
  const law = RecordsRequests.lawOf(r.law);
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, RecordsRequests.tagOf(r));
    ex.recordsRequest = { id: r.id, agency: r.agency, sentOn: r.sentOn, law: law.cite || law.name, at: new Date().toISOString() };
    r.received = [...new Set([...(r.received || []), journalExhibitUid(ex)])];
  }
  saveCaseState();
  renderAll();
  return added.length;
};

/** The request letter (or the appeal) in a new window, to print or copy */
window.printRecordsRequest = function printRecordsRequest(id, which = "letter") {
  const r = RecordsRequests.find(caseData, id);
  if (!r) return notify(`No records request ${id}.`, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the letter.", "error");
  const info = caseData.caseInfo || {};
  const requester = String(info.counselName || (PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? info.defendant : info.plaintiff) || "").split(/;| a\/k\/a /i)[0].trim();
  const body = which === "appeal" ? RecordsRequests.appealHtml(caseData, r, { requester, today: prToday() })
    : RecordsRequests.letterHtml(caseData, r, { requester, address: info.filerAddress || "", email: info.filerEmail || "", today: prToday() });
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Records request ${prEsc(r.id)}</title><style>
    body { font-family: Georgia, serif; font-size: 12pt; line-height: 1.5; margin: 1in; color: #111; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${body}</body></html>`);
  w.document.close();
};

window.openRecordsRequests = async function openRecordsRequests() {
  const wrap = document.createElement("div");
  wrap.className = "prq";
  let editing = null;
  let prefill = null;
  const lawOptions = (sel) => Object.entries(RecordsRequests.LAWS).map(([k, l]) => `<option value="${k}"${sel === k ? " selected" : ""}>${prEsc(l.name)} (${prEsc(l.for)})</option>`).join("") + `<option value="other"${sel === "other" ? " selected" : ""}>Another state's law</option>`;
  const form = (r) => {
    const v = r || prefill || {};
    return `<div class="prq-form" role="group" aria-label="${r ? `Edit ${prEsc(r.id)}` : "New records request"}">
      <div class="prq-row">
        <label>Law <select class="field-input" name="law">${lawOptions(v.law || recordsRequestDefaultLaw())}</select></label>
        <label>Agency <input class="field-input" name="agency" value="${prEsc(v.agency || "")}" placeholder="Police department, city, state agency…"></label>
      </div>
      <label>Where to send it (records office address or email) <input class="field-input" name="contact" value="${prEsc(v.contact || "")}"></label>
      <label>Records you want, one per line <textarea class="field-input" name="records" rows="4">${prEsc((v.records || []).join("\n"))}</textarea></label>
      <div class="prq-row">
        <label>From <input class="field-input" type="date" name="dateFrom" value="${prEsc(v.dateFrom || "")}"></label>
        <label>To <input class="field-input" type="date" name="dateTo" value="${prEsc(v.dateTo || "")}"></label>
        <label>Report or case numbers <input class="field-input" name="reportNumbers" value="${prEsc(v.reportNumbers || "")}"></label>
      </div>
      <div class="prq-row">
        <label>Places <input class="field-input" name="places" value="${prEsc(v.places || "")}"></label>
        <label>People <input class="field-input" name="people" value="${prEsc(v.people || "")}"></label>
      </div>
      <label class="prq-check"><input type="checkbox" name="feeWaiver"${v.feeWaiver ? " checked" : ""}> Ask for a fee waiver</label>
      ${r ? `<div class="prq-row">
        <label>Sent on <input class="field-input" type="date" name="sentOn" value="${prEsc(r.sentOn || "")}"></label>
        <label>Reply <select class="field-input" name="outcome">${Object.entries(RecordsRequests.OUTCOMES).map(([k, t]) => `<option value="${k}"${r.outcome === k ? " selected" : ""}>${prEsc(t)}</option>`).join("")}</select></label>
        <label>Reply on <input class="field-input" type="date" name="replyOn" value="${prEsc(r.replyOn || "")}"></label>
        <label>Appeal sent <input class="field-input" type="date" name="appealSentOn" value="${prEsc(r.appealSentOn || "")}"></label>
      </div>
      <label>What they said <textarea class="field-input" name="reply" rows="2">${prEsc(r.reply || "")}</textarea></label>` : ""}
      <div class="prq-actions"><button type="button" class="btn btn-primary prq-save">${r ? "Save changes" : "Add request"}</button>${r || prefill ? `<button type="button" class="btn prq-cancel">Cancel</button>` : ""}</div>
    </div>`;
  };
  const draw = () => {
    const list = RecordsRequests.list(caseData);
    const ideas = RecordsRequests.suggestions(caseData);
    const today = prToday();
    wrap.innerHTML = `<p class="field-hint">Ask police, agencies and cities for their records under the federal FOIA or your state's open-records law. Each request tracks when it was sent, when a reply is due, what came back and any appeal.</p>
      ${ideas.length && !editing && !prefill ? `<div class="prq-ideas"><strong>Suggested from the chronology</strong><ul>${ideas.map((s, i) => `<li><span>${prEsc(s.agency)}: ${prEsc(s.records.join("; "))} <span class="muted">(${prEsc(s.from.join(", "))})</span></span> <button type="button" class="btn btn-sm prq-use" data-idea="${i}">Use</button></li>`).join("")}</ul></div>` : ""}
      ${editing ? "" : `<details class="prq-new"${list.length && !prefill ? "" : " open"}><summary class="btn">New records request</summary>${form(null)}</details>`}
      <ol class="prq-list">${list.map(r => {
        if (editing === r.id) return `<li class="prq-entry">${form(r)}</li>`;
        const st = RecordsRequests.status(r, today);
        const due = RecordsRequests.responseDue(r);
        const ap = RecordsRequests.appealDue(r);
        const law = RecordsRequests.lawOf(r.law);
        return `<li class="prq-entry" data-id="${prEsc(r.id)}">
          <div class="prq-head"><strong>${prEsc(r.id)}</strong> ${prEsc(r.agency)} <span class="prq-badge prq-${st.state}">${prEsc(st.text)}</span></div>
          <p class="prq-meta">${prEsc(law.name)} · ${r.records.length} item${r.records.length === 1 ? "" : "s"}${r.sentOn ? ` · ${prEsc(due.text)}` : ""}${ap.due && !r.appealSentOn ? ` · appeal by ${prEsc(ap.due)} (${prEsc(ap.cite)})` : ""}${law.source ? ` · <a href="${prEsc(law.source)}" target="_blank" rel="noopener">the law</a>` : ""}${(r.received || []).length ? ` · ${r.received.map(u => prEsc(journalExhibitLabel(u) || "(removed)")).join(", ")}` : ""}</p>
          <div class="prq-actions">
            <button type="button" class="btn btn-sm prq-edit">Edit</button>
            <button type="button" class="btn btn-sm prq-letter">Letter</button>
            ${r.sentOn ? "" : `<button type="button" class="btn btn-sm prq-sent">Sent today</button>`}
            ${ap.due ? `<button type="button" class="btn btn-sm prq-appeal">Appeal letter</button>` : ""}
            <label class="btn btn-sm prq-upload">Add records received<input type="file" multiple hidden class="prq-files"></label>
            <button type="button" class="btn btn-sm prq-close">${r.closed ? "Reopen" : "Mark closed"}</button>
          </div>
        </li>`;
      }).join("") || `<li class="prq-empty muted">No records requests yet.</li>`}</ol>
      <p class="field-hint">The response times and appeal rules shown were entered from memory; check the law's text (linked on each request). This is information, not legal advice.</p>`;
  };
  const fieldsOf = (box) => Object.fromEntries([...box.querySelectorAll("[name]")].map(el => [el.name, el.type === "checkbox" ? el.checked : el.value]));
  wrap.addEventListener("change", async ev => {
    if (!ev.target.matches(".prq-files")) return;
    const id = ev.target.closest(".prq-entry").dataset.id;
    const n = await addRecordsRequestFiles(id, ev.target.files);
    notify(`Added ${n} record${n === 1 ? "" : "s"} tagged ${RecordsRequests.tagOf({ id })}.`, "info");
    draw();
  });
  wrap.addEventListener("click", ev => {
    const li = ev.target.closest(".prq-entry");
    const id = li?.dataset.id;
    const use = ev.target.closest(".prq-use");
    if (use) { const s = RecordsRequests.suggestions(caseData)[Number(use.dataset.idea)]; prefill = { ...s, law: recordsRequestDefaultLaw(), createdFrom: s.from.join(", "), suggestion: s.key }; return draw(); }
    if (ev.target.closest(".prq-save")) {
      const out = saveRecordsRequest({ ...(prefill && !editing ? { createdFrom: prefill.createdFrom, suggestion: prefill.suggestion } : {}), ...fieldsOf(ev.target.closest(".prq-form")) }, editing);
      if (out.error) return notify(out.error, "error");
      editing = null; prefill = null;
      return draw();
    }
    if (ev.target.closest(".prq-cancel")) { editing = null; prefill = null; return draw(); }
    if (ev.target.closest(".prq-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".prq-letter")) return printRecordsRequest(id);
    if (ev.target.closest(".prq-appeal")) return printRecordsRequest(id, "appeal");
    if (ev.target.closest(".prq-sent")) { saveRecordsRequest({ sentOn: prToday() }, id); return draw(); }
    if (ev.target.closest(".prq-close")) { const r = RecordsRequests.find(caseData, id); saveRecordsRequest({ closed: !r.closed }, id); return draw(); }
  });
  draw();
  await openDialog({ title: "Public records requests", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
