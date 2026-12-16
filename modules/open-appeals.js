// Appeal (issue #317): the window for the notice of appeal deadline, the record on appeal and the brief. The logic
// is in appeals.js; record citations ("R. 12") resolve through exhibit-ref.js like exhibit citations.
const apEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Puts documents in the record on appeal, from the window or the agent: [{ doc, pages }] */
window.addToAppealRecord = function addToAppealRecord(items) {
  items.forEach(({ doc, pages }) => Appeals.addToRecord(caseData, doc, pages));
  saveCaseState();
  renderAll();
  return Appeals.layout(caseData);
};

/** Opens a printable page in a new window */
function appealPrint(title, body, css) {
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print.", "error");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${apEsc(title)}</title><style>
    body { margin: 1in; color: #111; } table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #999; padding: 4px 8px; text-align: left; }
    @media print { .no-print { display: none; } } ${css}
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${body}</body></html>`);
  w.document.close();
}

window.printAppealRecord = function printAppealRecord() {
  if (!Appeals.layout(caseData).entries.length) return notify("Add documents to the record first.", "error");
  appealPrint("Record on appeal", Appeals.recordHtml(caseData), `body { font-family: Georgia, serif; }
    .record-index { page-break-after: always; } .record-page { page-break-after: always; text-align: center; }
    .record-page img { max-width: 100%; max-height: 8.6in; } .record-page pre { text-align: left; white-space: pre-wrap; font-size: 10pt; }
    .record-tab { font-size: 9pt; color: #555; text-align: left; } .record-num { font-weight: bold; margin-top: 6px; }`);
};

window.printAppealBrief = function printAppealBrief() {
  appealPrint("Brief", Appeals.briefHtml(caseData), `body { font-family: "Times New Roman", serif; font-size: 14pt; line-height: 2; }
    .brief-cover { text-align: center; page-break-after: always; } h1 { font-size: 16pt; } h2 { font-size: 14pt; text-align: center; text-transform: uppercase; }`);
};

window.openAppeal = async function openAppeal() {
  const wrap = document.createElement("div");
  wrap.className = "ap";
  const a = () => Appeals.state(caseData);
  const draw = () => {
    const st = a();
    const dl = Appeals.noticeDeadline(caseData);
    const { entries, missing, total } = Appeals.layout(caseData);
    const inRecord = new Set(st.record.map(r => r.uid));
    const docs = Appeals.documents(caseData);
    const check = Appeals.checkBrief(caseData);
    const pagesOf = uid => (st.record.find(r => r.uid === uid) || {}).pages;
    wrap.innerHTML = `<p class="field-hint">After judgment: when the notice of appeal is due, the record on appeal and the brief. Check the appellate court's own rules; this helps you organize, it isn't legal advice.</p>
      <section class="ap-box" aria-label="Notice of appeal">
        <h3>Notice of appeal</h3>
        <div class="ap-row">
          <label>We are the <select class="field-input" data-f="side"><option value="appellant">Appellant</option><option value="appellee"${st.side === "appellee" ? " selected" : ""}>Appellee</option></select></label>
          <label>Judgment entered <input class="field-input" type="date" data-f="judgmentOn" value="${apEsc(st.judgmentOn || "")}"></label>
          <label>Notice filed <input class="field-input" type="date" data-f="noticeFiledOn" value="${apEsc(st.noticeFiledOn || "")}"></label>
          <label>Appellate court <input class="field-input" data-f="court" value="${apEsc(st.court || "")}" placeholder="e.g. Court of Appeals"></label>
        </div>
        ${!dl ? `<p class="field-hint">Enter the date the judgment was entered to count the deadline.</p>`
          : dl.missing ? `<p class="ap-warn">This court's notice of appeal period isn't on record here. Check the appellate rules.</p>`
          : `<p class="ap-due${dl.filed ? " is-done" : ""}"><strong>${dl.filed ? "Filed" : `Due ${apEsc(ClerkDates.formatDate(dl.due))}`}</strong> (${apEsc(dl.cite)})</p>
             <ul class="ap-steps">${dl.steps.map(s => `<li>${apEsc(s)}</li>`).join("")}</ul>`}
      </section>
      <section class="ap-box" aria-label="Record on appeal">
        <h3>Record on appeal <span class="ap-count">${total} page${total === 1 ? "" : "s"}</span></h3>
        ${entries.length ? `<ol class="ap-record">${entries.map(e => `<li data-uid="${apEsc(e.uid)}"><span class="ap-tab">Tab ${e.tab}</span>
            <span class="ap-doc">${apEsc(e.label)}${e.title ? ` — ${apEsc(e.title)}` : ""}</span>
            <span class="ap-r">R. ${e.from}${e.to !== e.from ? `–${e.to}` : ""}</span>
            <button type="button" class="btn btn-sm ap-up" aria-label="Move ${apEsc(e.label)} up">↑</button>
            <button type="button" class="btn btn-sm ap-down" aria-label="Move ${apEsc(e.label)} down">↓</button>
            <button type="button" class="btn btn-sm ap-remove">Remove</button></li>`).join("")}</ol>`
          : `<p class="field-hint">Nothing in the record yet. Add the filings, orders, exhibits and transcripts the appeal relies on.</p>`}
        ${missing.length ? `<p class="ap-warn">${missing.length} record item${missing.length === 1 ? " no longer matches a document" : "s no longer match documents"} in the case.</p>` : ""}
        <details class="ap-add"${entries.length ? "" : " open"}><summary>Add documents</summary>
          <table class="ap-docs"><thead><tr><th>In record</th><th>Document</th><th>Pages (e.g. 1-3, 7)</th></tr></thead><tbody>
          ${docs.map((d, i) => `<tr data-i="${i}"><td><input type="checkbox" class="ap-pick" aria-label="Include ${apEsc(d.label)}"${d.doc.uid && inRecord.has(d.doc.uid) ? " checked" : ""}></td>
            <td>${apEsc(d.label)}${d.doc.name ? ` — ${apEsc(d.doc.name)}` : ""} <span class="field-hint">(${(d.doc.pages || []).length} pp)</span></td>
            <td><input class="field-input ap-pages" aria-label="Pages of ${apEsc(d.label)}" value="${apEsc(d.doc.uid && inRecord.has(d.doc.uid) ? Appeals.pagesText(pagesOf(d.doc.uid)) : "all")}"></td></tr>`).join("")}
          </tbody></table>
          <button type="button" class="btn btn-sm ap-save-record">Update the record</button>
        </details>
        <div class="ap-actions"><button type="button" class="btn btn-sm ap-print-record"${entries.length ? "" : " disabled"}>Print the record with its index</button></div>
        <p class="field-hint">Cite the record as <code>#[R. 12]</code> anywhere in the case; it opens that page.</p>
      </section>
      <section class="ap-box" aria-label="Brief">
        <h3>Brief <span class="ap-count">${check.words.toLocaleString("en-US")} words${check.limit ? ` of ${check.limit.words.toLocaleString("en-US")}` : ""}</span></h3>
        ${check.limit ? `<p class="field-hint">Limit from ${apEsc(check.limit.cite)}${check.limit.unchecked ? " (entered from memory; check the rule)" : ""}.</p>` : `<p class="field-hint">No word limit on record for this court; check its rules.</p>`}
        ${check.over ? `<p class="ap-warn">Over the word limit.</p>` : ""}
        ${check.badCites.length ? `<p class="ap-warn">Citations past the end of the record: ${check.badCites.map(c => apEsc(`${c.text} (${c.section})`)).join(", ")}.</p>` : ""}
        ${check.uncited.length ? `<div class="ap-warn">Facts with no record citation:<ul>${check.uncited.map(u => `<li>${apEsc(u.paragraph)}</li>`).join("")}</ul></div>` : ""}
        ${Appeals.SECTIONS.map(s => `<label class="ap-sec">${apEsc(s.label)}<textarea class="field-input" rows="${s.id === "argument" ? 8 : 4}" data-sec="${s.id}">${apEsc(st.brief[s.id] || "")}</textarea></label>`).join("")}
        <div class="ap-actions"><button type="button" class="btn btn-sm ap-fill-history" title="Adds the procedural history, with its citations, to the statement of the case">Add the procedural history</button><button type="button" class="btn btn-sm ap-check">Check the brief</button><button type="button" class="btn btn-sm ap-print-brief">Print the brief</button></div>
      </section>`;
  };
  const readBrief = () => wrap.querySelectorAll("[data-sec]").forEach(t => { a().brief[t.dataset.sec] = t.value; });
  wrap.addEventListener("change", ev => {
    const f = ev.target.dataset.f;
    if (f) { a()[f] = ev.target.value; saveCaseState(); renderAll(); readBrief(); draw(); }
    if (ev.target.dataset.sec) { readBrief(); saveCaseState(); }
  });
  wrap.addEventListener("click", ev => {
    const li = ev.target.closest("[data-uid]");
    const uid = li && li.dataset.uid;
    const done = () => { readBrief(); saveCaseState(); renderAll(); draw(); };
    if (ev.target.closest(".ap-up")) { Appeals.moveInRecord(caseData, uid, -1); return done(); }
    if (ev.target.closest(".ap-down")) { Appeals.moveInRecord(caseData, uid, 1); return done(); }
    if (ev.target.closest(".ap-remove")) { Appeals.removeFromRecord(caseData, uid); return done(); }
    if (ev.target.closest(".ap-fill-history")) {
      readBrief();
      const text = ProceduralHistory.text(caseData, proceduralHistoryOpts());
      if (!text) { notify("Nothing to build the procedural history from yet: link the docket, record filings or log service.", "info"); return; }
      const b = a().brief;
      b.statement = [String(b.statement || "").trim(), text].filter(Boolean).join("\n\n");
      return done();
    }
    if (ev.target.closest(".ap-save-record")) {
      readBrief();
      const docs = Appeals.documents(caseData);
      const add = [];
      wrap.querySelectorAll(".ap-docs tr[data-i]").forEach(tr => {
        const d = docs[Number(tr.dataset.i)];
        const on = tr.querySelector(".ap-pick").checked;
        if (on) add.push({ doc: d.doc, pages: Appeals.parsePages(tr.querySelector(".ap-pages").value) });
        else if (d.doc.uid) Appeals.removeFromRecord(caseData, d.doc.uid);
      });
      addToAppealRecord(add);
      return draw();
    }
    if (ev.target.closest(".ap-print-record")) return printAppealRecord();
    if (ev.target.closest(".ap-check")) { readBrief(); saveCaseState(); return draw(); }
    if (ev.target.closest(".ap-print-brief")) { readBrief(); saveCaseState(); return printAppealBrief(); }
  });
  draw();
  await openDialog({ title: "Appeal", content: wrap, actions: [{ label: "Close", value: "close" }] });
  readBrief();
  saveCaseState();
};
