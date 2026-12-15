// Service of process and papers (issue #312): the window that records who was served with what, how, when and where,
// flags what's missing, and prints a proof of service. The logic is in service-log.js.
const slEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Adds or edits a service record, then dates the complaint or discovery it covers so the deadlines count from it */
window.recordService = function recordService(fields, id = null) {
  const out = id ? ServiceLog.edit(caseData, id, fields) : ServiceLog.add(caseData, fields);
  if (out.error) return out;
  const up = ServiceLog.deadlineUpdates(caseData, out.entry);
  let dated = 0;
  if (up.complaintServedOn && !caseData.caseInfo?.complaintServedOn) { setComplaintServed({ servedOn: up.complaintServedOn }); dated++; }
  for (const u of up.items) dated += setDeadlineService(u.kind, u.indexes, { method: u.method, servedOn: u.servedOn }) ? u.indexes.length : 0;
  saveCaseState();
  renderAll();
  return { ...out, dated };
};

/** The proof of service for one record, in a new window to print or save as PDF */
window.printProofOfService = function printProofOfService(id) {
  const entry = ServiceLog.list(caseData).find(e => e.id === id);
  if (!entry) return notify(`No service record ${id}.`, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the proof of service.", "error");
  const signer = caseData.caseInfo?.counselName || (PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? caseData.caseInfo?.defendant : caseData.caseInfo?.plaintiff) || "";
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Proof of service</title><style>
    body { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.6; margin: 1in; color: #111; }
    h1 { text-align: center; font-size: 14pt; text-transform: uppercase; } .ps-caption { text-align: center; }
    .ps-sign { margin-top: 36pt; } .ps-note { font-family: system-ui, sans-serif; font-size: 9pt; color: #555; border-top: 1px solid #ccc; padding-top: 6pt; }
    @media print { .no-print, .ps-note { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${ServiceLog.proofHtml(caseData, entry, { signer: String(signer).split(/;| a\/k\/a /i)[0].trim(), labelOf: journalExhibitLabel })}</body></html>`);
  w.document.close();
};

window.openServiceLog = async function openServiceLog() {
  const wrap = document.createElement("div");
  wrap.className = "sl";
  let editing = null;
  const opt = (list, val) => list.map(x => `<option value="${x.id}"${x.id === val ? " selected" : ""}>${slEsc(x.label)}</option>`).join("");
  const form = e => `<div class="sl-form" role="group" aria-label="${e ? `Edit ${slEsc(e.id)}` : "Record service"}">
      <div class="sl-row">
        <label>Direction <select class="field-input" name="direction"><option value="by-us">We served them</option><option value="on-us"${e?.direction === "on-us" ? " selected" : ""}>They served us</option></select></label>
        <label>Kind of paper <select class="field-input" name="kind">${opt(ServiceLog.KINDS, e?.kind || "complaint")}</select></label>
        <label>Paper <input class="field-input" name="paper" value="${slEsc(e?.paper || "")}" placeholder="Leave blank to use the kind"></label>
      </div>
      <div class="sl-row">
        <label>Who was served <input class="field-input" name="party" list="slParties" value="${slEsc(e?.party || "")}"></label>
        <label>How <select class="field-input" name="method"><option value="">(not recorded)</option>${opt(ServiceLog.METHODS, e?.method)}</select></label>
        <label>Date served <input class="field-input" type="date" name="on" value="${slEsc(e?.on || "")}"></label>
      </div>
      <div class="sl-row">
        <label>Served by <input class="field-input" name="by" value="${slEsc(e?.by || "")}" placeholder="Process server, sheriff, you…"></label>
        <label>Where <input class="field-input" name="where" value="${slEsc(e?.where || "")}"></label>
        <label>Return of service <select class="field-input" name="proof"><option value="">(none attached)</option>${CaseDocs.exhibits(caseData).map(x => `<option value="${slEsc(journalExhibitUid(x))}"${x.uid === e?.proof ? " selected" : ""}>${slEsc(x.id)}${x.userDescription ? `: ${slEsc(String(x.userDescription).slice(0, 40))}` : ""}</option>`).join("")}</select></label>
      </div>
      <label>Note <input class="field-input" name="note" value="${slEsc(e?.note || "")}"></label>
      <div class="sl-actions"><button type="button" class="btn btn-primary sl-save">${e ? "Save changes" : "Record service"}</button>${e ? `<button type="button" class="btn sl-cancel">Cancel</button>` : ""}</div>
    </div>`;
  const draw = () => {
    const entries = [...ServiceLog.list(caseData)].sort((a, b) => String(b.on).localeCompare(String(a.on)));
    const gaps = ServiceLog.gaps(caseData);
    wrap.innerHTML = `<p class="field-hint">Who was served with each paper, how and when. Service on you dates the papers it covers, so their deadlines count from it.</p>
      <datalist id="slParties">${[...ServiceLog.otherParties(caseData), caseData.caseInfo?.plaintiff, caseData.caseInfo?.defendant].filter(Boolean).map(p => `<option value="${slEsc(p)}">`).join("")}</datalist>
      ${gaps.length ? `<div class="sl-gaps" role="status"><strong>Missing</strong><ul>${gaps.map(g => `<li>${slEsc(g.text)}</li>`).join("")}</ul></div>` : `<p class="sl-ok">Nothing missing in the service record.</p>`}
      ${editing ? "" : `<details class="sl-new"${entries.length ? "" : " open"}><summary class="btn">Record service</summary>${form(null)}</details>`}
      <ol class="sl-list">${entries.map(e => editing === e.id ? `<li class="sl-entry">${form(e)}</li>` : `<li class="sl-entry" data-id="${slEsc(e.id)}">
        <div class="sl-head"><strong>${slEsc(e.id)}</strong> ${slEsc(e.paper)} <span class="sl-badge">${e.direction === "on-us" ? "Served on us" : "We served"}</span></div>
        <p class="sl-meta">${slEsc(e.party)} · ${slEsc(e.on || "no date")} · ${slEsc(ServiceLog.methodOf(e.method)?.label || "method not recorded")}${e.by ? ` · by ${slEsc(e.by)}` : ""}${e.where ? ` · ${slEsc(e.where)}` : ""}${e.proof ? ` · return: ${slEsc(journalExhibitLabel(e.proof) || "(removed)")}` : ""}</p>
        <div class="sl-actions"><button type="button" class="btn btn-sm sl-edit">Edit</button><button type="button" class="btn btn-sm sl-proof">Proof of service</button><button type="button" class="btn btn-sm sl-delete">Delete</button></div>
      </li>`).join("") || `<li class="sl-empty">No service recorded yet.</li>`}</ol>`;
  };
  wrap.addEventListener("click", ev => {
    const id = ev.target.closest(".sl-entry")?.dataset.id;
    if (ev.target.closest(".sl-save")) {
      const box = ev.target.closest(".sl-form");
      const fields = Object.fromEntries([...box.querySelectorAll("[name]")].map(el => [el.name, el.value]));
      const out = recordService(fields, editing);
      if (out.error) return notify(out.error, "error");
      if (out.dated) notify(`Dated ${out.dated} paper${out.dated === 1 ? "" : "s"} from this service; their deadlines now count from ${out.entry.on}.`, "info");
      editing = null;
      return draw();
    }
    if (ev.target.closest(".sl-cancel")) { editing = null; return draw(); }
    if (ev.target.closest(".sl-edit")) { editing = id; return draw(); }
    if (ev.target.closest(".sl-proof")) return printProofOfService(id);
    if (ev.target.closest(".sl-delete")) { ServiceLog.remove(caseData, id); saveCaseState(); return draw(); }
  });
  draw();
  await openDialog({ title: "Service of papers", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
