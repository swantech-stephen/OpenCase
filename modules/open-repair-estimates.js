// Function Module: Repair estimates (#1203). Read a body-shop, contractor or adjuster's estimate exhibit into its lines
// and totals (the AI model if set up, else the text), check that it adds up, compare two estimates line by line, and
// attach one to the vehicle claim, contractor dispute, insurance claim or tenant repair it's for. Logic in repair-estimates.js.

const repairEstimatePages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));

/** The exhibits that look like estimates, and the ones already read: [{ ex, idx, estimate }] */
window.repairEstimateCandidates = function repairEstimateCandidates() {
  const all = CaseDocs.exhibits(caseData) || [], ests = RepairEstimates.list(caseData);
  return all.map((ex, idx) => ({ ex, idx, estimate: ests.find(r => r.exhibitUid && r.exhibitUid === journalExhibitUid(ex)) || null }))
    .filter(x => x.estimate || RepairEstimates.looksLike(repairEstimatePages(x.ex).slice(0, 3).map(p => p.text).join("\n")));
};

/** Reads one exhibit; returns { estimate, readBy } or { error } */
window.readRepairEstimate = async function readRepairEstimate(exhibit, { useModel = window.readerUseModel ? readerUseModel("estimate") : !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = repairEstimatePages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let got = RepairEstimates.readText(pages), readBy = "text";
  const fromText = got;
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: RepairEstimates.messages(pages), temperature: 0, response_format: RepairEstimates.SCHEMA }, `Reading the estimate ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Repair estimate · ${exhibit.id}`, group: "repair-estimates", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const m = RepairEstimates.fromModel(parsed, pages);
      // The model's reading if it found at least as many lines; the text reader fills in what it left out
      if (m.lines.length && m.lines.length >= got.lines.length) {
        got = { ...m, writer: m.writer || got.writer, date: m.date || got.date, subtotal: m.subtotal ?? got.subtotal, tax: m.tax ?? got.tax,
          total: m.total ?? got.total, totalQuote: m.totalQuote || got.totalQuote, totalCite: m.totalCite || got.totalCite };
        readBy = "model";
      }
    } catch { /* the text reader's reading stands */ }
  }
  const r = RepairEstimates.add(caseData, got, { exhibitUid: journalExhibitUid(exhibit), exhibitId: exhibit.id, cite: exhibit.id, readBy });
  if (r.error) return r;
  if (window.ToCheck) ToCheck.setAlt(r.estimate, readBy === "model" ? ToCheck.disagree("estimate", fromText, got) : null);
  if (window.askAgainDisagreements) await askAgainDisagreements({ kind: "estimate", recordId: r.estimate.id, outside });
  CaseDocs.addTag(caseData, exhibit, "estimate");
  saveCaseState();
  return { estimate: r.estimate, readBy };
};

/** Attaches an estimate to the claim it's for; returns { estimate, label } or { error } */
window.attachRepairEstimate = function attachRepairEstimate(id, kind, ref) {
  const r = RepairEstimates.attach(caseData, id, kind, ref);
  if (!r.error) saveCaseState();
  return r;
};

window.renderRepairEstimates = function renderRepairEstimates(wrap, ui = {}) {
  const e = esc, R = RepairEstimates, m = R.money, ests = R.list(caseData), all = CaseDocs.exhibits(caseData) || [];
  const cands = repairEstimateCandidates();
  const opts = [...cands.map(x => x.idx), ...all.map((_, i) => i).filter(i => !cands.some(x => x.idx === i))]
    .map(i => `<option value="${i}">${e(all[i].id)}${all[i].name ? ` · ${e(all[i].name)}` : ""}${cands.some(x => x.idx === i && x.estimate) ? " (read)" : ""}</option>`).join("");
  const targets = R.targets(caseData);
  const exLink = est => { const i = all.findIndex(x => journalExhibitUid(x) === est.exhibitUid); return i >= 0 ? `<button type="button" class="btn-link" data-re-view="${i}">${e(est.cite || all[i].id)}</button>` : e(est.cite); };
  const cite = (q, c) => (q ? `<span class="re-quote" title="${e(c)}">“${e(q)}”</span>` : "");
  const card = est => {
    const k = R.check(est);
    return `<article class="re-card" data-re-id="${e(est.id)}">
      <header><h3>${e(est.writer || "Estimate")}${est.date ? ` <span class="re-date">${e(est.date)}</span>` : ""}</h3>
        <span class="re-meta">${exLink(est)} · read by ${est.readBy === "model" ? "the AI model" : "the text"} · <button type="button" class="btn-link" data-re-remove="${e(est.id)}">Remove</button></span></header>
      <div class="re-table-wrap"><table class="re-lines"><thead><tr><th>Line</th><th>Qty / hours</th><th>Each / rate</th><th class="re-num">Amount</th></tr></thead><tbody>
        ${est.lines.map(l => `<tr><td>${e(l.desc)}${l.quote ? `<div>${cite(l.quote, l.cite)}</div>` : ""}</td><td>${l.hours ? `${l.hours} hrs` : l.qty || ""}</td><td>${l.rate ? `${m(l.rate)}/hr` : l.unit ? m(l.unit) : ""}</td><td class="re-num">${m(l.amount)}</td></tr>`).join("")}
      </tbody><tfoot>
        <tr><td colspan="3">Lines add up to</td><td class="re-num">${m(k.linesSum)}</td></tr>
        ${est.subtotal != null ? `<tr><td colspan="3">Subtotal printed</td><td class="re-num">${m(est.subtotal)}</td></tr>` : ""}
        ${est.tax != null ? `<tr><td colspan="3">Tax</td><td class="re-num">${m(est.tax)}</td></tr>` : ""}
        <tr class="re-total"><td colspan="3">Total printed ${cite(est.totalQuote, est.totalCite)}</td><td class="re-num">${est.total != null ? m(est.total) : "—"}</td></tr>
      </tfoot></table></div>
      ${k.ok ? `<p class="re-ok">The lines add up to the total printed.</p>` : `<ul class="re-problems">${k.problems.map(p => `<li>${e(p)}</li>`).join("")}</ul>`}
      <div class="re-attach">${est.attachedTo ? `<span>Attached to <strong>${e(R.attachedLabel(caseData, est))}</strong></span> <button type="button" class="btn-link" data-re-detach="${e(est.id)}">Detach</button>`
        : targets.length ? `<label>Attach to <select class="field-input" data-re-target="${e(est.id)}">${targets.map((t, i) => `<option value="${i}">${e(t.label)}</option>`).join("")}</select></label> <button type="button" class="btn" data-re-attach="${e(est.id)}">Attach</button>`
        : `<span class="field-hint">To attach it, open Vehicle repairs, Contractor dispute, Home or renters insurance claim, or Tenant repairs first.</span>`}</div>
    </article>`;
  };
  const cmp = ui.a && ui.b && ui.a !== ui.b ? R.compare(R.get(caseData, ui.a), R.get(caseData, ui.b)) : null;
  const nameOf = id => { const x = R.get(caseData, id); return x ? `${x.writer || x.id}${x.date ? ` (${x.date})` : ""}` : ""; };
  const pick = (k, sel) => `<select class="field-input" data-re-cmp="${k}"><option value="">Choose</option>${ests.map(x => `<option value="${e(x.id)}"${x.id === sel ? " selected" : ""}>${e(nameOf(x.id))}</option>`).join("")}</select>`;
  wrap.innerHTML = `
    <p class="field-hint">Read an estimate from a body shop, contractor or insurance adjuster into its lines and totals, each with the words on its page. See whether it adds up, compare two estimates line by line, and attach one to the claim it's for.</p>
    <div class="re-read">
      <label>Exhibit <select class="field-input" data-re-ex>${opts || `<option value="">No exhibits yet</option>`}</select></label>
      <button type="button" class="btn" data-re-read${all.length ? "" : " disabled"}>Read the estimate</button>
      ${cands.filter(x => !x.estimate).length ? `<span class="field-hint">${cands.filter(x => !x.estimate).length} exhibit(s) look like estimates.</span>` : ""}
    </div>
    ${ests.length ? ests.map(card).join("") : `<p class="re-empty">No estimates read yet.</p>`}
    ${ests.length > 1 ? `<section class="re-compare"><h3>Compare two estimates</h3>
      <div class="re-read"><label>First ${pick("a", ui.a)}</label><label>Second ${pick("b", ui.b)}</label></div>
      ${cmp ? `<p><strong>${e(nameOf(ui.b))}</strong> is ${m(Math.abs(cmp.totalDiff))} ${cmp.totalDiff >= 0 ? "more" : "less"} than <strong>${e(nameOf(ui.a))}</strong> (${m(cmp.totalB)} vs ${m(cmp.totalA)}).</p>
        <div class="re-table-wrap"><table class="re-lines"><thead><tr><th>Line</th><th class="re-num">First</th><th class="re-num">Second</th><th class="re-num">Difference</th></tr></thead><tbody>
          ${cmp.matched.map(x => `<tr${Math.abs(x.diff) > 100 ? ` class="re-diff"` : ""}><td>${e(x.a.desc)}</td><td class="re-num">${m(x.a.amount)}</td><td class="re-num">${m(x.b.amount)}</td><td class="re-num">${x.diff ? m(x.diff) : ""}</td></tr>`).join("")}
          ${cmp.onlyA.map(l => `<tr class="re-only"><td>${e(l.desc)} <em>only in the first</em></td><td class="re-num">${m(l.amount)}</td><td></td><td class="re-num">${m(-l.amount)}</td></tr>`).join("")}
          ${cmp.onlyB.map(l => `<tr class="re-only"><td>${e(l.desc)} <em>only in the second</em></td><td></td><td class="re-num">${m(l.amount)}</td><td class="re-num">${m(l.amount)}</td></tr>`).join("")}
        </tbody></table></div>` : ""}
    </section>` : ""}`;
};

window.openRepairEstimates = async function openRepairEstimates() {
  const wrap = document.createElement("div");
  wrap.className = "repair-estimates";
  const ui = {};
  const draw = () => renderRepairEstimates(wrap, ui);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.reCmp) { ui[t.dataset.reCmp] = t.value; draw(); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-re-read")) {
      const i = Number(wrap.querySelector("[data-re-ex]").value), ex = (CaseDocs.exhibits(caseData) || [])[i];
      b.disabled = true; b.textContent = "Reading…";
      const r = await readRepairEstimate(ex);
      if (r.error) notify(r.error, "error"); else notify(`Read ${r.estimate.lines.length} line(s) from ${ex.id}.`, "success");
      return draw();
    }
    if (b.dataset.reView) return openPageViewer("exhibit", Number(b.dataset.reView), 0, b);
    if (b.dataset.reRemove) { RepairEstimates.remove(caseData, b.dataset.reRemove); saveCaseState(); return draw(); }
    if (b.dataset.reDetach) { RepairEstimates.detach(caseData, b.dataset.reDetach); saveCaseState(); return draw(); }
    if (b.dataset.reAttach) {
      const t = RepairEstimates.targets(caseData)[Number(wrap.querySelector(`[data-re-target="${b.dataset.reAttach}"]`).value)];
      const r = attachRepairEstimate(b.dataset.reAttach, t.kind, t.ref);
      if (r.error) notify(r.error, "error"); else notify(`Attached to ${r.label}.`, "success");
      draw();
    }
  });
  await openDialog({ title: "Repair estimates", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
