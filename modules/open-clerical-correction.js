// Function Module: Fix a clerical mistake in a judgment or order (#752). After a ruling → Fix a typo in an order:
// pick the order, list each mistake with what it should say and where the record shows it, and draft the motion and
// a proposed corrected order.
window.kcEsc = function kcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.kcOpts = function kcOpts() { const ctx = getDocumentContext(); return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" }; };

window.draftClericalCorrection = function draftClericalCorrection(which = "motion") {
  const K = ClericalCorrection, st = K.state(caseData);
  if (!st.mistakes.length) return { error: "Add the mistakes first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const title = which === "order" ? "Order Correcting Clerical Mistakes" : "Motion to Correct Clerical Mistakes", heading = title.toUpperCase();
  const body = which === "order" ? K.orderHtml(caseData) : K.motionHtml(caseData, kcOpts());
  const tail = which === "order" ? "" : `${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`;
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const draft = createDraft(which === "order" ? "order" : "motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${tail}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderClericalCorrection = function renderClericalCorrection(wrap) {
  const K = ClericalCorrection, e = kcEsc, o = kcOpts(), st = K.state(caseData), rv = K.review(caseData);
  const rulings = (Array.isArray(caseData.rulings) ? caseData.rulings : []).filter(r => r && r.id);
  wrap.innerHTML = `
    <p class="field-hint">A typo in an order or judgment (a wrong name, amount, date or case number) can be fixed at any time if the record shows what the court actually decided (${e(K.rule(o.law))}).</p>
    <div class="kc-order">
      ${rulings.length ? `<label>Order or judgment <select class="field-input" data-kc-set="rulingId"><option value="">Pick one, or type it below</option>${rulings.map(r => `<option value="${e(r.id)}"${r.id === st.rulingId ? " selected" : ""}>${e(r.title || "Untitled")}${r.enteredOn ? ` (${e(r.enteredOn)})` : ""}</option>`).join("")}</select></label>` : ""}
      <label>Title <input class="field-input" data-kc-set="title" value="${e(st.title)}" placeholder="e.g. Final Judgment"></label>
      <label>Entered on <input type="date" class="field-input" data-kc-set="enteredOn" value="${e(st.enteredOn)}"></label>
      <label>Appeal docketed on <input type="date" class="field-input" data-kc-set="appealDocketedOn" value="${e(st.appealDocketedOn)}"></label>
    </div>
    ${rv.map(m => `<div class="kc-row${m.ok ? "" : " kc-flag"}" data-kc="${e(m.id)}">
      <label>It says <input class="field-input" data-kc-f="says" value="${e(m.says)}"></label>
      <label>It should say <input class="field-input" data-kc-f="should" value="${e(m.should)}"></label>
      <label>Shown in the record <input class="field-input" data-kc-f="source" value="${e(m.source)}" placeholder="e.g. the verdict form; Exhibit 2"></label>
      <button type="button" class="btn btn-small btn-link" data-kc-remove>Remove</button>
      ${m.flags.length ? `<ul class="kc-flags">${m.flags.map(f => `<li>${e(f)}</li>`).join("")}</ul>` : ""}
    </div>`).join("")}
    <div class="kc-row kc-new">
      <label>It says <input class="field-input" data-kc-new="says" placeholder="Jon Smyth"></label>
      <label>It should say <input class="field-input" data-kc-new="should" placeholder="John Smith"></label>
      <label>Shown in the record <input class="field-input" data-kc-new="source" placeholder="the complaint's caption"></label>
      <button type="button" class="btn btn-small" data-kc-add>Add</button>
    </div>
    <div class="kc-warn">${K.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="kc-actions">
      <button type="button" class="btn btn-primary" data-kc-draft="motion"${st.mistakes.length ? "" : " disabled"}>Draft the motion</button>
      <button type="button" class="btn btn-small" data-kc-draft="order"${st.mistakes.length ? "" : " disabled"}>Draft the corrected order</button>
    </div>`;
};

window.openClericalCorrection = async function openClericalCorrection() {
  const wrap = document.createElement("div");
  wrap.className = "clerical-correction";
  const draw = () => renderClericalCorrection(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, row = t.closest("[data-kc]");
    if (t.dataset.kcSet) { ClericalCorrection.set(caseData, { [t.dataset.kcSet]: t.value }); saveCaseState(); return draw(); }
    if (row && t.dataset.kcF) { ClericalCorrection.editMistake(caseData, row.dataset.kc, { [t.dataset.kcF]: t.value }); saveCaseState(); draw(); }
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const row = btn.closest("[data-kc]");
    if (btn.hasAttribute("data-kc-add")) {
      const q = k => wrap.querySelector(`[data-kc-new="${k}"]`).value;
      const r = ClericalCorrection.addMistake(caseData, { says: q("says"), should: q("should"), source: q("source") });
      if (r.error) return notify(r.error, "error");
    } else if (btn.hasAttribute("data-kc-remove") && row) ClericalCorrection.removeMistake(caseData, row.dataset.kc);
    else if (btn.dataset.kcDraft) { const r = draftClericalCorrection(btn.dataset.kcDraft); if (r.error) return notify(r.error, "error"); notify(`Drafted "${r.title}".`, "success"); return; }
    else return;
    saveCaseState(); draw();
  });
  await openDialog({ title: "Fix a typo in an order or judgment", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
