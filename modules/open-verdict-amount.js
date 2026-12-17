// Function Module: Verdict too high or too low (#747). Trial → Verdict too high or too low: what the jury awarded by
// category against what the evidence supported, the amount to ask for (remittitur or additur), the deadline, the
// motion, and a ground for the motion for new trial.
window.vaEsc = function vaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.vaOpts = function vaOpts() { const ctx = getDocumentContext(); return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" }; };
window.vaDollars = function vaDollars(c) { return c == null ? "" : (Math.round(c) / 100).toFixed(2); };

window.draftVerdictAmountMotion = function draftVerdictAmountMotion() {
  const V = VerdictAmount, o = vaOpts(), a = V.analyze(caseData, o), body = V.motionHtml(caseData, o);
  if (!body) return { error: "There's no amount to ask the court to change from what you entered." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), title = V.title(a), heading = title.toUpperCase();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderVerdictAmount = function renderVerdictAmount(wrap) {
  const V = VerdictAmount, e = vaEsc, o = vaOpts(), st = V.state(caseData), a = V.analyze(caseData, o), d = V.deadline(caseData, o);
  const sel = (obj, cur, f) => `<select class="field-input" data-va-set="${f}">${Object.entries(obj).map(([k, v]) => `<option value="${e(k)}"${k === cur ? " selected" : ""}>${e(v)}</option>`).join("")}</select>`;
  const rowClass = r => (a.short.includes(r.id) ? " va-short" : a.over.includes(r.id) ? " va-over" : "");
  wrap.innerHTML = `
    <p class="field-hint">Compare what the jury awarded with what the evidence supported, category by category. ${a.we === "plaintiff" ? "If it's too low, you can ask the court to raise it (additur) or for a new trial on damages." : "If it's too high, you can ask the court to lower it (remittitur) or for a new trial on damages."}</p>
    <div class="va-dates">
      <label>Verdict on <input type="date" class="field-input" data-va-set="verdictOn" value="${e(st.verdictOn)}"></label>
      <label>Judgment entered on <input type="date" class="field-input" data-va-set="judgmentOn" value="${e(st.judgmentOn)}"></label>
      ${d.due ? `<span class="va-due">Due ${e(d.due)}</span>` : ""}
    </div>
    <table class="va-table"><thead><tr><th>Category</th><th>Awarded</th><th>Evidence supports</th><th>Record</th><th></th></tr></thead><tbody>
    ${a.rows.map(r => `<tr class="va-row${rowClass(r)}" data-va="${e(r.id)}">
      <td><input class="field-input" data-va-f="label" value="${e(r.label)}" aria-label="Category"></td>
      <td><input class="field-input va-num" inputmode="decimal" data-va-f="awarded" value="${e(vaDollars(r.awarded))}" aria-label="Awarded"></td>
      <td><input class="field-input va-num" inputmode="decimal" data-va-f="proved" value="${e(vaDollars(r.proved))}" placeholder="No figure" aria-label="Evidence supports"></td>
      <td><input class="field-input" data-va-f="cites" value="${e(r.cites)}" placeholder="Exhibit 3, Pg 1" aria-label="Record"></td>
      <td><button type="button" class="btn btn-small btn-link" data-va-remove aria-label="Remove ${e(r.label)}">Remove</button></td></tr>`).join("")}
    <tr class="va-new"><td><input class="field-input" data-va-new="label" placeholder="Add a category"></td><td><input class="field-input va-num" inputmode="decimal" data-va-new="awarded" placeholder="0.00"></td><td><input class="field-input va-num" inputmode="decimal" data-va-new="proved" placeholder="No figure"></td><td><input class="field-input" data-va-new="cites"></td><td><button type="button" class="btn btn-small" data-va-add>Add</button></td></tr>
    </tbody></table>
    <div class="va-tools"><button type="button" class="btn btn-small" data-va-import>Fill from the damages table</button>
      <label>Punitive damages awarded <input class="field-input va-num" inputmode="decimal" data-va-set="punitive" value="${e(st.punitive ? vaDollars(st.punitive) : "")}" placeholder="0.00"></label>
      ${String(o.law).toUpperCase() === "GA" ? `<label class="va-check"><input type="checkbox" data-va-set="punitiveUncapped"${st.punitiveUncapped ? " checked" : ""}> Not capped (product liability, specific intent, impairment)</label>` : ""}
    </div>
    <p class="va-sum">Awarded ${e(V.money(a.awarded))}${a.kind ? ` · ask for ${a.kind} to <strong>${e(V.money(a.target))}</strong> (${a.change > 0 ? "+" : "−"}${e(V.money(Math.abs(a.change)))})` : ""}</p>
    <div class="va-dates">
      <label>Filed on <input type="date" class="field-input" data-va-set="filedOn" value="${e(st.filedOn)}"></label>
      <label>Ruling ${sel(V.RULINGS, st.ruling, "ruling")}</label>
      ${st.ruling === "ordered" ? `<label>Response ${sel(V.RESPONSES, st.response, "response")}</label>` : ""}
    </div>
    <div class="va-warn">${V.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="va-actions">
      <button type="button" class="btn btn-primary" data-va-draft${a.kind && a.available ? "" : " disabled"}>Draft the motion</button>
      <button type="button" class="btn btn-small" data-va-send${a.kind ? "" : " disabled"}>Add to the motion for new trial</button>
    </div>`;
};

window.openVerdictAmount = async function openVerdictAmount() {
  const wrap = document.createElement("div");
  wrap.className = "verdict-amount";
  const draw = () => renderVerdictAmount(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, row = t.closest("[data-va]");
    if (t.dataset.vaSet) { VerdictAmount.set(caseData, { [t.dataset.vaSet]: t.type === "checkbox" ? t.checked : t.value }); saveCaseState(); return draw(); }
    if (row && t.dataset.vaF) { VerdictAmount.setLine(caseData, row.dataset.va, { [t.dataset.vaF]: t.dataset.vaF === "proved" && !t.value.trim() ? null : t.value }); saveCaseState(); return draw(); }
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const row = btn.closest("[data-va]");
    if (btn.hasAttribute("data-va-add")) {
      const q = k => wrap.querySelector(`[data-va-new="${k}"]`).value;
      const r = VerdictAmount.addLine(caseData, { label: q("label"), awarded: q("awarded") || "0", proved: q("proved").trim() ? q("proved") : null, cites: q("cites") });
      if (r.error) return notify(r.error, "error");
    } else if (btn.hasAttribute("data-va-remove") && row) VerdictAmount.removeLine(caseData, row.dataset.va);
    else if (btn.hasAttribute("data-va-import")) { const r = VerdictAmount.importDamages(caseData); notify(r.added ? `Added ${r.added} categor${r.added === 1 ? "y" : "ies"} from the damages table. Enter what the jury awarded for each.` : "Nothing new in the damages table.", r.added ? "success" : "info"); }
    else if (btn.hasAttribute("data-va-draft")) { const r = draftVerdictAmountMotion(); if (r.error) return notify(r.error, "error"); notify(`Drafted "${r.title}".`, "success"); return; }
    else if (btn.hasAttribute("data-va-send")) {
      const r = VerdictAmount.sendToNewTrial(caseData, vaOpts());
      if (r.error) return notify(r.error, "error");
      saveCaseState();
      notify(r.added ? "Added it as a ground to the motion for new trial." : "It's already a ground in the motion for new trial.", "success");
      wrap.closest("dialog")?.close(); openReconsideration(); return;
    } else return;
    saveCaseState(); draw();
  });
  await openDialog({ title: "Verdict too high or too low", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
