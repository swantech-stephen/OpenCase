// Function Module: Notes from the jury (#739). Trial → Notes from the jury: log each note word for word, our proposed
// answer with suggestions, the court's answer and our objection, a script, and a filing for the record.
window.jnEsc = function jnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.jnOpts = function jnOpts() { const ctx = getDocumentContext(); return { party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" }; };

window.draftJuryNotes = function draftJuryNotes() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), heading = "PROPOSED RESPONSES TO JURY NOTES AND OBJECTIONS";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const title = "Proposed Responses to Jury Notes";
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${JuryNotes.recordHtml(caseData, jnOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderJuryNotes = function renderJuryNotes(wrap) {
  const J = JuryNotes, e = jnEsc, notes = J.state(caseData);
  const opts = (map, cur) => Object.entries(map).map(([k, t]) => `<option value="${k}"${cur === k ? " selected" : ""}>${e(t)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">When the jury sends a note, copy it word for word. Propose an answer, record the court's answer, and object on the record before it goes to the jury if you disagree.</p>
    <div class="jn-add">
      <textarea class="field-input" data-jn-new placeholder="The note, word for word, e.g. Can we see the lease?"></textarea>
      <div class="jn-row"><input type="date" class="field-input" data-jn-day aria-label="Day" value="${e(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10))}"><input type="time" class="field-input" data-jn-time aria-label="Time"><button type="button" class="btn btn-small" data-jn-add>Add the note</button></div>
    </div>
    ${notes.map((n, i) => { const s = J.status(n); return `<div class="jn-card" data-jn="${e(n.id)}">
      <div class="jn-head"><strong>Note ${i + 1}</strong><span class="field-hint">${e(n.day)} ${e(n.time)}</span><span class="jn-chip jn-${e(s)}">${e(J.STATUS[s])}</span></div>
      <blockquote class="jn-text">${e(n.text)}</blockquote>
      <label>Kind <select class="field-input" data-jn-f="kind">${opts(J.KINDS, n.kind)}</select></label>
      <ul class="jn-sug">${J.suggestions(caseData, n.id).map(t => `<li>${e(t)}</li>`).join("")}</ul>
      <label>Our proposed answer <textarea class="field-input" data-jn-f="ours">${e(n.ours)}</textarea></label>
      <label>The court's answer <textarea class="field-input" data-jn-f="court">${e(n.court)}</textarea></label>
      <label>Our objection to it (if any) <textarea class="field-input" data-jn-f="objection">${e(n.objection)}</textarea></label>
      <div class="jn-row"><label>Objection stated on the record on <input type="date" class="field-input" data-jn-f="objectedOn" value="${e(n.objectedOn)}"></label></div>
      <details><summary>Say it in court</summary><pre class="jn-script">${e(J.scriptText(caseData, n.id))}</pre></details>
      <button type="button" class="btn btn-small" data-jn-remove>Remove</button>
    </div>`; }).reverse().join("")}
    <div class="jn-warn">${J.warnings(caseData).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="jn-actions"><button type="button" class="btn btn-primary" data-jn-draft${notes.length ? "" : " disabled"}>Draft the filing for the record</button><button type="button" class="btn btn-small" data-jn-live>Open Live trial</button></div>`;
};

window.openJuryNotes = async function openJuryNotes() {
  const wrap = document.createElement("div");
  wrap.className = "jury-notes";
  const draw = () => renderJuryNotes(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, card = t.closest("[data-jn]");
    if (!card || !t.dataset.jnF) return;
    JuryNotes.edit(caseData, card.dataset.jn, { [t.dataset.jnF]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-jn-add")) {
      const r = JuryNotes.add(caseData, { text: wrap.querySelector("[data-jn-new]").value, day: wrap.querySelector("[data-jn-day]").value, time: wrap.querySelector("[data-jn-time]").value });
      if (r.error) return notify(r.error, "error");
    } else if (btn.hasAttribute("data-jn-remove")) JuryNotes.remove(caseData, btn.closest("[data-jn]").dataset.jn);
    else if (btn.hasAttribute("data-jn-draft")) { const r = draftJuryNotes(); notify(`Drafted: ${r.title}.`, "success"); return; }
    else if (btn.hasAttribute("data-jn-live")) { wrap.closest("dialog")?.close(); openLiveTrial(); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Notes from the jury", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
