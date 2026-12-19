// Function Module: Emergency binder (#1116). Choose sections, preview what's in each, then put the binder in a draft
// to print. Logic in emergency-binder.js.
window.ebEsc = function ebEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

window.draftEmergencyBinder = function draftEmergencyBinder({ sections, full = false, owner = "" } = {}) {
  const farm = typeof recordsFarmShown === "function" ? recordsFarmShown() : true;
  const title = owner ? `Emergency binder: ${owner}` : "Emergency binder";
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${EmergencyBinder.html(caseData, { sections, full, owner, farm })}</div>`);
  saveCaseState();
  return { title };
};

window.renderEmergencyBinder = function renderEmergencyBinder(wrap, state) {
  const e = ebEsc, farm = typeof recordsFarmShown === "function" ? recordsFarmShown() : true;
  const all = EmergencyBinder.SECTIONS.filter(s => farm || !s.farm);
  const g = EmergencyBinder.gather(caseData, { farm, sections: all.map(s => s.id) });
  wrap.innerHTML = `
    <p class="field-hint">One printout for whoever steps in if you can't: where things are, who to call and what's coming due. It lists only what you've recorded.</p>
    <label class="eb-owner">Whose binder <input class="field-input" id="ebOwner" value="${e(state.owner)}" placeholder="Your name"></label>
    <fieldset class="eb-sections"><legend>Sections</legend>${all.map(s => `<label><input type="checkbox" data-eb-section="${e(s.id)}"${state.off.has(s.id) ? "" : " checked"}> ${e(s.label)} <span class="eb-count">${g.counts[s.id]}</span></label>`).join("")}</fieldset>
    <label class="eb-full"><input type="checkbox" id="ebFull"${state.full ? " checked" : ""}> Show full account, policy and serial numbers (otherwise only the last four)</label>
    ${g.missing.length ? `<div class="eb-missing"><strong>Worth adding first</strong>${g.missing.map(m => `<p>${e(m)}</p>`).join("")}</div>` : ""}
    <div class="eb-actions"><button type="button" class="btn btn-primary btn-sm" data-eb-act="draft">Make the binder</button></div>`;
};

window.openEmergencyBinder = async function openEmergencyBinder() {
  const wrap = document.createElement("div");
  wrap.className = "emergency-binder";
  const state = { owner: caseData?.emergencyBinder?.owner || "", full: false, off: new Set(caseData?.emergencyBinder?.off || []) };
  const draw = () => renderEmergencyBinder(wrap, state);
  draw();
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.dataset.ebSection) { el.checked ? state.off.delete(el.dataset.ebSection) : state.off.add(el.dataset.ebSection); }
    else if (el.id === "ebFull") state.full = el.checked;
    else if (el.id === "ebOwner") state.owner = el.value.trim();
    caseData.emergencyBinder = { owner: state.owner, off: [...state.off] };
    saveCaseState();
  });
  wrap.addEventListener("click", ev => {
    if (ev.target.closest("[data-eb-act=draft]")) {
      state.owner = wrap.querySelector("#ebOwner").value.trim();
      const sections = EmergencyBinder.SECTIONS.map(s => s.id).filter(id => !state.off.has(id));
      if (!sections.length) { notify("Choose at least one section.", "error"); return; }
      const r = draftEmergencyBinder({ sections, full: state.full, owner: state.owner });
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Emergency binder", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
