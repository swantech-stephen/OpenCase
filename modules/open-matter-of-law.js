// Function Module: Judgment as a matter of law (#734). Trial → Judgment as a matter of law: grounds suggested from
// the proof chart, when each was raised in court, a script to say it, the written motion, and after the verdict the
// renewed motion limited to the grounds raised, with its deadline.
window.jmEsc = function jmEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.jmOpts = function jmOpts() {
  const ctx = getDocumentContext(), them = String(PartySide.theirSide(caseData.partyRole)).toLowerCase();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]", other: them[0].toUpperCase() + them.slice(1) };
};

window.draftMatterOfLaw = function draftMatterOfLaw(renewed) {
  const M = MatterOfLaw, o = jmOpts(), N = M.names(o.law), ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const name = renewed ? N.renewed : N.first, title = name[0].toUpperCase() + name.slice(1), heading = name.toUpperCase();
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${M.motionHtml(caseData, { ...o, renewed: !!renewed })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderMatterOfLaw = function renderMatterOfLaw(wrap) {
  const M = MatterOfLaw, e = jmEsc, o = jmOpts(), N = M.names(o.law), v = M.state(caseData), sug = M.suggestions(caseData), by = M.renewBy(caseData, o);
  wrap.innerHTML = `
    <p class="field-hint">If the other side hasn't proved an element, you can ask the judge to decide it without the jury: the ${e(N.first)} (${e(N.firstRule)}), when they rest and again at the close of the evidence. After the verdict you can renew it, but only on the grounds you raised before the jury got the case.</p>
    ${sug.length ? `<h4>Suggested from the proof chart</h4><ul class="jm-sug">${sug.map((s, i) => `<li><span class="jm-chip jm-${e(s.strength)}">${s.strength === "strong" ? "Strong" : "Weak"}</span><span>${e(s.text)}<span class="field-hint">${e(s.note)}</span></span><button type="button" class="btn btn-small" data-jm-use="${i}">Add</button></li>`).join("")}</ul>` : ""}
    <h4>Grounds</h4>
    ${v.grounds.map(g => `<div class="jm-ground" data-jm-ground="${e(g.id)}">
      <label>Ground <input class="field-input" data-jm-g="text" value="${e(g.text)}"></label>
      <label>What's missing from their evidence <textarea class="field-input" data-jm-g="why" placeholder="e.g. No witness or document shows the defendant knew of the spill">${e(g.why)}</textarea></label>
      <div class="jm-row">
        <label>Record cite <input class="field-input" data-jm-g="cite" value="${e(g.cite)}" placeholder="e.g. Trial Tr. 2:45"></label>
        <label>Raised when they rested <input type="date" class="field-input" data-jm-g="raisedOn" value="${e(g.raisedOn)}"></label>
        <label>Raised again at the close <input type="date" class="field-input" data-jm-g="raisedAgainOn" value="${e(g.raisedAgainOn)}"></label>
      </div>
      <button type="button" class="btn btn-small" data-jm-remove>Remove</button>
    </div>`).join("")}
    <div class="jm-add"><input class="field-input" data-jm-new placeholder="Another ground, e.g. no evidence of damages beyond the repair bill"><button type="button" class="btn btn-small" data-jm-add>Add ground</button></div>
    <h4>Say it in court</h4>
    <pre class="jm-script">${e(M.scriptText(caseData, o))}</pre>
    <h4>After the verdict</h4>
    <div class="jm-row">
      <label>Judgment entered on <input type="date" class="field-input" data-jm="judgmentOn" value="${e(v.judgmentOn)}"></label>
      <label>Renewed motion filed on <input type="date" class="field-input" data-jm="renewedOn" value="${e(v.renewedOn)}"></label>
      <label>Ruling <select class="field-input" data-jm="outcome">${Object.entries(M.OUTCOMES).map(([k, t]) => `<option value="${k}"${v.outcome === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
    </div>
    <label class="jm-check"><input type="checkbox" data-jm="newTrial"${v.newTrial ? " checked" : ""}> Ask for a new trial in the alternative</label>
    ${by ? `<p class="jm-due">Renewed motion due by <strong>${e(by)}</strong> (${e(N.renewedRule)}); ${M.renewable(caseData).length} of ${v.grounds.length} grounds can be renewed.</p>` : ""}
    <div class="jm-warn">${M.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="jm-actions"><button type="button" class="btn btn-primary" data-jm-draft="first">Draft the motion</button><button type="button" class="btn" data-jm-draft="renewed">Draft the renewed motion</button><button type="button" class="btn btn-small" data-jm-copy>Copy the script</button></div>`;
};

window.openMatterOfLaw = async function openMatterOfLaw() {
  const wrap = document.createElement("div");
  wrap.className = "matter-of-law";
  const draw = () => renderMatterOfLaw(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, card = t.closest("[data-jm-ground]");
    if (card && t.dataset.jmG) MatterOfLaw.setGround(caseData, card.dataset.jmGround, { [t.dataset.jmG]: t.value });
    else if (t.dataset.jm) MatterOfLaw.set(caseData, { [t.dataset.jm]: t.type === "checkbox" ? t.checked : t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.jmUse != null) { const s = MatterOfLaw.suggestions(caseData)[Number(btn.dataset.jmUse)]; if (s) MatterOfLaw.addGround(caseData, { elementId: s.elementId, text: s.text }); }
    else if (btn.hasAttribute("data-jm-add")) { const r = MatterOfLaw.addGround(caseData, { text: wrap.querySelector("[data-jm-new]").value }); if (r.error) return notify(r.error, "error"); }
    else if (btn.hasAttribute("data-jm-remove")) MatterOfLaw.removeGround(caseData, btn.closest("[data-jm-ground]").dataset.jmGround);
    else if (btn.dataset.jmDraft) { const r = draftMatterOfLaw(btn.dataset.jmDraft === "renewed"); notify(`Drafted: ${r.title}.`, "success"); return; }
    else if (btn.hasAttribute("data-jm-copy")) { navigator.clipboard?.writeText(MatterOfLaw.scriptText(caseData, jmOpts())).then(() => notify("Copied the script.", "success"), () => {}); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Judgment as a matter of law", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
