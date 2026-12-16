// Function Module: openExhibitObjections, draftExhibitObjections (issue #481)
// Motions & trial → Objections to their exhibits: paste or type their exhibit list, link each to the document in
// the case, and tick the objections to make from the suggestions (each with its rule and a plain reason). Then draft
// written objections, or a motion in limine from them. ExhibitObjections (exhibit-objections.js) holds the logic.

/** Drafts the written objections into the drafts list and returns the draft */
window.draftExhibitObjections = function draftExhibitObjections() {
  const ctx = getDocumentContext();
  const title = `${ctx.activeRole.toUpperCase()}'S OBJECTIONS TO ${ctx.opposingRole.toUpperCase()}'S EXHIBIT LIST`;
  const html = `
    ${docCourtHeader(ctx)}
    ${docCaption(ctx)}
    ${docTitleBlock(title)}
    ${ExhibitObjections.bodyHtml(caseData, { we: ctx.activeRole, they: ctx.opposingRole })}
    ${docSignatureBlock(ctx)}
    ${docCertificateOfService(ctx, title)}`;
  createDraft("objections", `Objections to ${ctx.opposingRole}'s Exhibit List`, html);
  saveCaseState();
  return caseData.drafts[0];
};

window.openExhibitObjections = function openExhibitObjections() {
  const wrap = document.createElement("div");
  wrap.className = "xo";
  const exhibits = CaseDocs.exhibits(caseData);
  const exName = e => `${e.id || "Exhibit"}${e.userDescription || e.name ? `: ${String(e.userDescription || e.name).slice(0, 60)}` : ""}`;
  const save = () => { saveCaseState(); };

  const rowHtml = row => {
    const sug = ExhibitObjections.suggest(caseData, row);
    const prod = ExhibitObjections.produced(caseData, row);
    return `<li class="xo-row" data-id="${esc(row.id)}">
      <div class="xo-head">
        <strong>Their Exhibit ${esc(row.label)}</strong> <span class="muted">${esc(row.description)}</span>
        ${prod === false ? `<span class="badge badge-warning">Not in their production</span>` : prod === true ? `<span class="badge">Produced</span>` : ""}
        <button type="button" class="btn-link xo-remove" data-remove aria-label="Remove Exhibit ${esc(row.label)}">Remove</button>
      </div>
      <label class="xo-link">Same document in your case
        <select data-link><option value="">(not linked)</option>${exhibits.map(e => `<option value="${esc(e.uid)}"${e.uid === row.key ? " selected" : ""}>${esc(exName(e))}</option>`).join("")}</select>
      </label>
      <ul class="xo-grounds">${sug.map(s => {
        const cur = (row.objections || {})[s.ground] || {};
        return `<li class="xo-ground is-${s.strength}">
          <label><input type="checkbox" data-on="${s.ground}"${cur.on ? " checked" : ""}> <strong>${esc(s.label)}</strong>${s.cite ? ` <span class="muted">${esc(s.cite)}${s.checked ? "" : " (check the rule)"}</span>` : ""}${s.strength === "strong" ? ` <span class="badge">Worth a look</span>` : ""}</label>
          <p class="xo-plain">${esc(s.plain)}</p>
          <textarea rows="2" data-reason="${s.ground}" aria-label="Reason: ${esc(s.label)}" placeholder="${esc(s.reason)}">${esc(cur.reason || "")}</textarea>
        </li>`;
      }).join("")}</ul>
    </li>`;
  };

  const draw = () => {
    const all = ExhibitObjections.list(caseData);
    const n = ExhibitObjections.summary(caseData);
    wrap.innerHTML = `
      <p class="muted">Add their exhibit list, link each exhibit to the document in your case, and tick the objections you decide to make. Suggestions come from what the case knows; each says the rule and what it means. This is general information about the rules, not advice: you decide.</p>
      <details class="xo-add"${all.length ? "" : " open"}><summary>Add their exhibits</summary>
        <textarea rows="5" data-paste placeholder="Paste their exhibit list, one exhibit a line (D-1 Photo of the fence …)"></textarea>
        <div class="xo-actions"><button type="button" class="btn btn-primary" data-add>Add these</button></div>
      </details>
      <p class="xo-summary" role="status">${n.exhibits} exhibit${n.exhibits === 1 ? "" : "s"}, ${n.objections} objection${n.objections === 1 ? "" : "s"} ticked on ${n.objected}${n.notProduced ? `, ${n.notProduced} not in their production` : ""}.</p>
      <ol class="xo-list">${all.map(rowHtml).join("")}</ol>
      <div class="xo-actions">
        <button type="button" class="btn" data-draft${n.objections ? "" : " disabled"}>Draft written objections</button>
        <button type="button" class="btn" data-limine${n.objections ? "" : " disabled"}>Motion in limine from these</button>
      </div>`;
    wrap.querySelector("[data-add]").addEventListener("click", () => {
      const items = ExhibitObjections.parseList(wrap.querySelector("[data-paste]").value);
      const added = ExhibitObjections.add(caseData, items);
      save(); draw();
      notify(added.length ? `Added ${added.length} exhibit${added.length === 1 ? "" : "s"}.` : "Nothing new to add.");
    });
    wrap.querySelectorAll(".xo-row").forEach(li => {
      const id = li.dataset.id;
      const row = ExhibitObjections.list(caseData).find(x => x.id === id);
      li.querySelector("[data-remove]").addEventListener("click", () => { ExhibitObjections.remove(caseData, id); save(); draw(); });
      li.querySelector("[data-link]").addEventListener("change", e => { row.key = e.target.value; save(); draw(); });
      li.querySelectorAll("[data-on]").forEach(cb => cb.addEventListener("change", () => {
        const ta = li.querySelector(`[data-reason="${cb.dataset.on}"]`);
        // Ticking with no reason typed takes the suggested one, for the person to edit
        if (cb.checked && !ta.value.trim()) ta.value = ta.placeholder;
        ExhibitObjections.setObjection(caseData, id, cb.dataset.on, { on: cb.checked, reason: ta.value });
        save(); draw();
      }));
      li.querySelectorAll("[data-reason]").forEach(ta => ta.addEventListener("change", () => {
        ExhibitObjections.setObjection(caseData, id, ta.dataset.reason, { reason: ta.value }); save();
      }));
    });
    wrap.querySelector("[data-draft]").addEventListener("click", () => { draftExhibitObjections(); notify("Written objections are in your drafts."); });
    wrap.querySelector("[data-limine]").addEventListener("click", () => openMotionBuilder("limine", "", ExhibitObjections.limineFocus(caseData)));
  };
  draw();
  return openDialog({ title: "Objections to their exhibits", content: wrap, actions: [{ label: "Close", value: null }] });
};
