// Transcript orders (#505): the window that orders hearing and deposition transcripts, tracks them, lists what an
// appeal needs, and files a transcript that arrives so its lines cite as page:line. Logic in transcript-orders.js.
const toEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Today as YYYY-MM-DD in local time */
window.transcriptToday = function transcriptToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** Georgia's appeal rule for a Georgia case, the federal rule otherwise */
window.transcriptLaw = function transcriptLaw() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

/** Adds or edits a transcript order */
window.saveTranscriptOrder = function saveTranscriptOrder(fields, id = null) {
  caseData.transcriptLaw = transcriptLaw();
  const out = id ? TranscriptOrders.update(caseData, id, fields) : TranscriptOrders.add(caseData, fields);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

/** Files the transcript that arrived as evidence, marks it as a transcript and the order received */
window.addReceivedTranscript = async function addReceivedTranscript(id, files) {
  const o = TranscriptOrders.find(caseData, id);
  if (!o || !files?.length) return null;
  const before = new Set(CaseDocs.exhibits(caseData).map(x => journalExhibitUid(x)));
  await handleFiles([...files].slice(0, 1), "exhibits");
  const ex = CaseDocs.exhibits(caseData).find(x => !before.has(journalExhibitUid(x)));
  if (!ex) return null;
  ex.deposition = TranscriptOrders.depositionMark(o);
  TranscriptOrders.markReceived(caseData, o.id, { date: transcriptToday(), exhibit: journalExhibitUid(ex) });
  saveCaseState();
  renderAll();
  return { exhibit: ex.id, lines: Depositions.lines(ex).length };
};

/** The order to the court reporter in a new window, to print or send */
window.printTranscriptOrder = function printTranscriptOrder(id) {
  const o = TranscriptOrders.find(caseData, id);
  if (!o) return notify(`No transcript order ${id}.`, "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the order.", "error");
  const info = caseData.caseInfo || {};
  const requester = String(info.counselName || (PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? info.defendant : info.plaintiff) || "").split(/;| a\/k\/a /i)[0].trim();
  const body = TranscriptOrders.orderHtml(caseData, o, { requester, address: info.filerAddress || "", email: info.filerEmail || "", today: transcriptToday(),
    caseName: [info.plaintiff, info.defendant].filter(Boolean).join(" v. "), caseNumber: info.caseNumber || "", court: info.court || "" });
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Transcript order ${toEsc(o.id)}</title><style>
    body { font-family: Georgia, serif; font-size: 12pt; line-height: 1.5; margin: 1in; color: #111; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${body}</body></html>`);
  w.document.close();
};

window.openTranscriptOrders = function openTranscriptOrders() {
  const wrap = document.createElement("div");
  wrap.className = "tro";
  let editing = null;
  let prefill = null;
  const M = TranscriptOrders;
  const form = (o) => {
    const v = o || prefill || {};
    return `<div class="tro-form" role="group" aria-label="${o ? `Edit ${toEsc(o.id)}` : "New transcript order"}">
      <div class="tro-row">
        <label>Of a <select class="field-input" name="kind"><option value="hearing"${v.kind !== "deposition" ? " selected" : ""}>Hearing or trial</option><option value="deposition"${v.kind === "deposition" ? " selected" : ""}>Deposition</option></select></label>
        <label>Which one <input class="field-input" name="what" value="${toEsc(v.what || "")}" placeholder="Motion to compel hearing"></label>
        <label>Witness (deposition) <input class="field-input" name="witness" value="${toEsc(v.witness || "")}"></label>
        <label>Date <input class="field-input" type="date" name="date" value="${toEsc(v.date || "")}"></label>
      </div>
      <div class="tro-row">
        <label>Court reporter or office <input class="field-input" name="reporter" value="${toEsc(v.reporter || "")}"></label>
        <label>Email, phone or address <input class="field-input" name="contact" value="${toEsc(v.contact || "")}"></label>
      </div>
      <div class="tro-row">
        <label>Delivery <select class="field-input" name="speed">${Object.entries(M.SPEEDS).map(([k, s]) => `<option value="${k}"${(v.speed || "ordinary") === k ? " selected" : ""}>${toEsc(s.label)}</option>`).join("")}</select></label>
        <label>Estimated pages <input class="field-input" type="number" min="0" name="pages" value="${toEsc(v.pages || "")}"></label>
        <label>Rate a page ($) <input class="field-input" type="number" min="0" step="0.01" name="rate" value="${((v.rate == null ? M.DEFAULT_RATE : v.rate) / 100).toFixed(2)}"></label>
      </div>
      ${o ? `<div class="tro-row">
        <label>Ordered on <input class="field-input" type="date" name="orderedOn" value="${toEsc(o.orderedOn || "")}"></label>
        <label>Received on <input class="field-input" type="date" name="receivedOn" value="${toEsc(o.receivedOn || "")}"></label>
        <label>Final cost ($) <input class="field-input" type="number" min="0" step="0.01" name="cost" value="${o.cost ? (o.cost / 100).toFixed(2) : ""}"></label>
      </div>` : ""}
      <label>Notes for the reporter <input class="field-input" name="notes" value="${toEsc(v.notes || "")}"></label>
      <div class="tro-actions"><button type="button" class="btn btn-primary tro-save">${o ? "Save changes" : "Add order"}</button>${o || prefill ? `<button type="button" class="btn tro-cancel">Cancel</button>` : ""}</div>
    </div>`;
  };
  const draw = () => {
    const today = transcriptToday();
    const list = M.list(caseData);
    const ideas = M.suggestions(caseData, today);
    const appeal = M.appealNeeds(caseData, transcriptLaw(), today);
    const ex = uid => (uid ? toEsc(journalExhibitLabel(uid) || "(removed)") : "");
    wrap.innerHTML = `<p class="field-hint">Order a transcript of a hearing or deposition from the court reporter, track when it should arrive and what it cost, and file it when it comes so you can quote it by page and line.</p>
      ${appeal.noticeOn ? `<div class="tro-appeal"><strong>For the appeal</strong>: ${toEsc(appeal.rule.text)} (${toEsc(appeal.rule.cite)}) Notice of appeal filed ${toEsc(appeal.noticeOn)}, so the deadline is <strong>${toEsc(appeal.due)}</strong>.
        <ul>${appeal.hearings.map((h, i) => `<li>${toEsc(h.date)}: ${toEsc(h.what)} ${h.order ? `<span class="muted">${toEsc(h.order.id)}, ${toEsc(M.status(h.order, today).text)}</span>` : `<button type="button" class="btn btn-sm tro-use-appeal" data-i="${i}">Order</button>`}</li>`).join("") || `<li class="muted">No hearings on record. Add them to the calendar or the docket.</li>`}</ul></div>` : ""}
      ${ideas.length && !editing && !prefill ? `<div class="tro-ideas"><strong>Past hearings with no transcript ordered</strong><ul>${ideas.map((s, i) => `<li><span>${toEsc(s.date)}: ${toEsc(s.what)}</span> <button type="button" class="btn btn-sm tro-use" data-i="${i}">Order</button></li>`).join("")}</ul></div>` : ""}
      ${editing ? "" : `<details class="tro-new"${list.length && !prefill ? "" : " open"}><summary class="btn">New transcript order</summary>${form(null)}</details>`}
      <ol class="tro-list">${list.map(o => {
        if (editing === o.id) return `<li class="tro-entry">${form(o)}</li>`;
        const st = M.status(o, today);
        return `<li class="tro-entry" data-id="${toEsc(o.id)}">
          <div class="tro-head"><strong>${toEsc(o.id)}</strong> ${toEsc(o.what)}${o.date ? ` <span class="muted">(${toEsc(o.date)})</span>` : ""} <span class="tro-badge tro-${st.state}">${toEsc(st.text)}</span></div>
          <p class="tro-meta">${toEsc(M.SPEEDS[o.speed].label)}${o.reporter ? ` · ${toEsc(o.reporter)}` : ""}${o.pages ? ` · about ${o.pages} pages, ${toEsc(M.money(M.estimate(o)))}` : ""}${o.cost ? ` · cost ${toEsc(M.money(o.cost))}` : ""}${o.exhibit ? ` · filed as ${ex(o.exhibit)}` : ""}</p>
          <div class="tro-actions">
            <button type="button" class="btn btn-sm tro-edit">Edit</button>
            <button type="button" class="btn btn-sm tro-print">Order form</button>
            ${o.orderedOn ? "" : `<button type="button" class="btn btn-sm tro-ordered">Ordered today</button>`}
            ${o.exhibit ? "" : `<label class="btn btn-sm tro-upload">Add the transcript<input type="file" hidden class="tro-file" accept=".pdf,.txt,.doc,.docx"></label>`}
            <button type="button" class="btn btn-sm tro-remove">Remove</button>
          </div>
        </li>`;
      }).join("") || `<li class="tro-empty muted">No transcript orders yet.</li>`}</ol>
      <p class="field-hint">Delivery times and the appeal deadline were entered from memory; check with the reporter and the rule. The cost is only an estimate until the reporter quotes it. This is information, not legal advice.</p>`;
  };
  const fieldsOf = box => {
    const f = Object.fromEntries([...box.querySelectorAll("[name]")].map(el => [el.name, el.value]));
    for (const k of ["rate", "cost"]) if (k in f) f[k] = f[k] === "" ? (k === "rate" ? M.DEFAULT_RATE : 0) : Math.round(Number(f[k]) * 100);
    return f;
  };
  wrap.addEventListener("change", async ev => {
    if (!ev.target.matches(".tro-file")) return;
    const id = ev.target.closest(".tro-entry").dataset.id;
    const out = await addReceivedTranscript(id, ev.target.files);
    if (!out) return notify("Couldn't file the transcript.", "error");
    notify(out.lines ? `Filed as ${out.exhibit}: ${out.lines} numbered lines, quotable by page and line in Depositions.` : `Filed as ${out.exhibit}, but no numbered lines were found, so it can't be quoted by page and line.`, out.lines ? "success" : "info");
    draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const id = b.closest(".tro-entry")?.dataset.id;
    const today = transcriptToday();
    if (b.matches(".tro-use")) { prefill = M.suggestions(caseData, today)[Number(b.dataset.i)]; editing = null; }
    else if (b.matches(".tro-use-appeal")) { const h = M.appealNeeds(caseData, transcriptLaw(), today).hearings[Number(b.dataset.i)]; prefill = { kind: "hearing", what: h.what, date: h.date, forAppeal: true }; editing = null; }
    else if (b.matches(".tro-cancel")) { prefill = null; editing = null; }
    else if (b.matches(".tro-edit")) editing = id;
    else if (b.matches(".tro-print")) return printTranscriptOrder(id);
    else if (b.matches(".tro-ordered")) saveTranscriptOrder({ orderedOn: today }, id);
    else if (b.matches(".tro-remove")) { M.remove(caseData, id); saveCaseState(); renderAll(); }
    else if (b.matches(".tro-save")) {
      const f = fieldsOf(b.closest(".tro-form"));
      if (prefill?.forAppeal) f.forAppeal = true;
      const out = saveTranscriptOrder(f, editing);
      if (out.error) return notify(out.error, "error");
      editing = null; prefill = null;
    } else return;
    draw();
  });
  draw();
  openDialog({ title: "Transcripts", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
