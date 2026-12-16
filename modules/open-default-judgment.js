// Function Module: openDefaultJudgment (issue #454)
// The default path when the other side never answered: the answer deadline from the service log, then entry of
// default, the military-service affidavit and the default judgment, each with its rule, a draft button and a date
// the person records when it's done. Closes (steps not needed) once their answer is in.
window.openDefaultJudgment = async function openDefaultJudgment() {
  const wrap = document.createElement("div");
  wrap.className = "dj-dialog";
  const KEY = { entry: "entered", military: "military", judgment: "judgmentMoved" };
  const draw = () => {
    const s = DefaultJudgment.status(caseData);
    const forms = (Array.isArray(caseData.courtForms) ? caseData.courtForms : []).filter(f => /default/i.test(f.title || ""));
    if (!s.applies) { wrap.innerHTML = `<p class="muted">${esc(s.reason)}</p><button type="button" class="btn btn-sm" onclick="openServiceLog()">Service of papers</button>`; return; }
    wrap.innerHTML = `
      ${s.closed ? `<p class="dj-closed">${esc(s.answer)} The default path is closed; these steps aren't needed.</p>`
        : s.missed ? `<p class="dj-missed">The answer deadline has passed with no answer recorded.</p>`
        : `<p class="muted">The answer isn't late yet. These are the steps if no answer comes.</p>`}
      <ol class="dj-steps">${s.steps.map(st => `
        <li class="${st.notNeeded ? "is-not-needed" : st.done ? "is-done" : ""}">
          <div class="dj-head"><strong>${esc(st.title)}</strong>${st.notNeeded ? `<span class="dj-tag">Not needed</span>` : st.done ? `<span class="dj-tag">${st.id === "wait" ? "Passed" : "Done"}</span>` : ""}</div>
          <p>${esc(st.detail)}${st.cite ? ` <span class="dj-cite">(${esc(st.cite)})</span>` : ""}</p>
          ${!st.notNeeded && KEY[st.id] && !(st.id === "entry" && s.rules.automatic) ? `
            <div class="dj-row">
              ${st.template ? `<button type="button" class="btn btn-sm" data-draft="${esc(st.template)}">Draft it</button>` : ""}
              <label>Done on <input type="date" class="field-input" data-mark="${KEY[st.id]}" value="${esc(st.when || "")}"></label>
            </div>` : ""}
        </li>`).join("")}</ol>
      ${forms.length ? `<p>The court's own form${forms.length === 1 ? "" : "s"} in this case: ${forms.map(f => `<button type="button" class="btn-link" onclick="openCourtForms()">${esc(f.title)}</button>`).join(", ")}.</p>` : `<p class="field-hint">If your court has an official default form, add it in Court forms and use it instead of the draft.</p>`}
      <p class="field-hint">The rules here were entered from memory; check them against your court's rules before relying on them. This is information, not legal advice.</p>
      <label class="dj-check"><input type="checkbox" data-answer${(caseData.caseInfo || {}).answerReceived ? " checked" : ""}> Their answer arrived (closes this path)</label>`;
  };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.mark) { DefaultJudgment.mark(caseData, t.dataset.mark, t.value); saveCaseState(); draw(); }
    if (t.hasAttribute("data-answer")) { caseData.caseInfo = caseData.caseInfo || {}; caseData.caseInfo.answerReceived = t.checked; saveCaseState(); renderAll(); draw(); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-draft]");
    if (b) { b.closest("dialog")?.close("close"); generateCourtDocument(b.dataset.draft); }
  });
  draw();
  await openDialog({ title: "Default: they didn't answer", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
