// Function Module: read a collector's validation notice (#1212), in Debt collector letters. Read the letter exhibit
// (the AI model if set up, else the text), check the itemization adds up and what's missing, and add it to the
// collectors with its "dispute by" date. Logic in validation-notice.js.

const vnPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));
window.vnPending = null;   // { uid, cite, idx, reading, readBy } until it's added or discarded

/** Reads one exhibit for review; returns { reading, readBy, check } or { error } */
window.readValidationNotice = async function readValidationNotice(exhibit, { useModel = !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = vnPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let reading = ValidationNotice.readText(pages), readBy = "text";
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: ValidationNotice.messages(pages), temperature: 0, response_format: ValidationNotice.SCHEMA }, `Reading the collection letter ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Collection letter · ${exhibit.id}`, group: "validation-notice", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = ValidationNotice.fromModel(parsed, pages);
      const merged = ValidationNotice.merge(reading, m);
      if (Object.keys(merged.fields).length > Object.keys(reading.fields).length) { reading = merged; readBy = "model"; }
    } catch { /* the text reader's reading stands */ }
  }
  if (!Object.keys(reading.fields).length) return { error: `Nothing from a collection letter was found in ${exhibit.id}.` };
  vnPending = { uid: journalExhibitUid(exhibit), cite: exhibit.id, idx: (CaseDocs.exhibits(caseData) || []).indexOf(exhibit), reading, readBy };
  return { reading, readBy, check: ValidationNotice.check(reading) };
};

/** Adds what was read to the collectors; returns { collector, added } or { error } */
window.confirmValidationNotice = function confirmValidationNotice({ receivedOn = "", collector = "" } = {}) {
  if (!vnPending) return { error: "Read a collection letter first." };
  const r = vnPending.reading;
  if (collector) { r.fields.collector = collector; if (!r.quotes.collector) r.quotes.collector = { quote: "", cite: "typed in" }; }
  const out = ValidationNotice.apply(caseData, r, DebtCollectors, { exhibitUid: vnPending.uid, cite: vnPending.cite, receivedOn, readBy: vnPending.readBy });
  if (out.error) return out;
  const ex = (CaseDocs.exhibits(caseData) || []).find(x => journalExhibitUid(x) === vnPending.uid);
  if (ex) CaseDocs.addTag(caseData, ex, "debt");
  vnPending = null;
  saveCaseState();
  return out;
};

/** The "Read a collection letter" part of Debt collector letters */
window.validationNoticeHtml = function validationNoticeHtml() {
  const e = esc, V = ValidationNotice, all = CaseDocs.exhibits(caseData) || [];
  const looks = all.map((ex, i) => ({ ex, i })).filter(x => V.looksLike(vnPages(x.ex).slice(0, 2).map(p => p.text).join("\n")));
  const order = [...looks.map(x => x.i), ...all.map((_, i) => i).filter(i => !looks.some(x => x.i === i))];
  const p = vnPending, k = p ? V.check(p.reading) : null;
  const row = key => { const v = p.reading.fields[key], q = p.reading.quotes[key]; return v == null || v === "" ? "" : `<tr><th>${e(V.LABELS[key])}</th><td>${e(V.show(key, v))}</td><td class="vn-quote">${q && q.quote ? `“${e(q.quote)}” <span class="vn-cite">${e(q.cite)}</span>` : ""}</td></tr>`; };
  return `<section class="vn-section">
    <h3 class="dc-h">Read a collection letter</h3>
    ${p ? `<p class="field-hint">Read from ${p.idx >= 0 ? `<button type="button" class="btn-link" data-vn-view="${p.idx}">${e(p.cite)}</button>` : e(p.cite)} by ${p.readBy === "model" ? "the AI model" : "the text"}. Check each line against the letter.</p>
      <div class="vn-table-wrap"><table class="vn-table"><tbody>${Object.keys(V.LABELS).map(row).join("")}</tbody></table></div>
      ${k.problems.length ? `<ul class="vn-problems">${k.problems.map(x => `<li>${e(x)}</li>`).join("")}</ul>` : ""}
      ${k.missing.length ? `<p class="vn-missing">Not on this letter: ${k.missing.map(e).join("; ")}. Ask for it in the dispute.</p>` : k.problems.length ? "" : `<p class="vn-ok">The itemization adds up to the total.</p>`}
      <div class="dc-row">${p.reading.fields.collector ? "" : `<label>Collector <input class="field-input" data-vn-collector placeholder="Name on the letter"></label>`}
        <label>When you got it <input type="date" class="field-input" data-vn-received></label>
        <button type="button" class="btn btn-primary" data-vn-confirm>Add to collectors</button><button type="button" class="btn" data-vn-discard>Discard</button></div>`
    : `<div class="dc-row"><label>Exhibit <select class="field-input" data-vn-ex>${order.map(i => `<option value="${i}">${e(all[i].id)}${all[i].name ? ` · ${e(all[i].name)}` : ""}${looks.some(x => x.i === i) ? " (looks like one)" : ""}</option>`).join("") || `<option value="">No exhibits yet</option>`}</select></label>
        <button type="button" class="btn" data-vn-read${all.length ? "" : " disabled"}>Read the letter</button></div>
      <p class="field-hint">Reads the collector, the creditor, the itemization and the date to dispute by from the first letter they sent, and checks that it adds up.</p>`}
  </section>`;
};

window.handleValidationNoticeClick = async function handleValidationNoticeClick(b, wrap, draw) {
  if (b.dataset.vnView) return openPageViewer("exhibit", Number(b.dataset.vnView), 0, b);
  if (b.hasAttribute("data-vn-read")) {
    const ex = (CaseDocs.exhibits(caseData) || [])[Number(wrap.querySelector("[data-vn-ex]").value)];
    b.disabled = true; b.textContent = "Reading…";
    const r = await readValidationNotice(ex);
    if (r.error) notify(r.error, "error");
    return draw();
  }
  if (b.hasAttribute("data-vn-discard")) { vnPending = null; return draw(); }
  if (b.hasAttribute("data-vn-confirm")) {
    const v = s => (wrap.querySelector(s) || {}).value || "";
    const r = confirmValidationNotice({ receivedOn: v("[data-vn-received]"), collector: v("[data-vn-collector]").trim() });
    if (r.error) return notify(r.error, "error");
    notify(`${r.added ? "Added" : "Updated"} ${r.collector.name}${r.collector.disputeByPrinted ? `; dispute by ${r.collector.disputeByPrinted} is on the calendar` : ""}.`, "success");
    draw();
  }
};
