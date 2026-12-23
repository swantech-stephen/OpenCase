// Function Module: openDeadlines (issue #273)
// Every deadline with the rule behind it and how it was counted. Here the user records when the complaint was
// served on us (starting the answer clock) and how each batch of their discovery was served (mail adds days
// where the court's rule says so).
window.openDeadlines = async function openDeadlines() {
  const wrap = document.createElement("div");
  wrap.className = "deadlines-dialog";
  const methodOptions = sel => [`<option value=""${sel ? "" : " selected"}>Not recorded</option>`]
    .concat(DeadlineRules.METHODS.map(m => `<option value="${m.id}"${m.id === sel ? " selected" : ""}>${esc(m.label)}</option>`)).join("");
  const changed = () => { saveCaseState(); renderAll(); draw(); };

  const draw = () => {
    const info = caseData.caseInfo || {};
    const defendant = PartySide.ourSide(caseData.partyRole) === PartySide.DEFENDANT;
    const all = DeadlineRules.list(caseData);
    const J = Jurisdictions.forCase(caseData);
    wrap.innerHTML = `
      <p class="muted"${window.screenDialect === "records" ? " hidden" : ""}>Counted under ${esc(Jurisdictions.isSet(caseData) ? J.rules.name || J.name : "general rules: set the court's state in the case details for its own rules")}. Weekends and court holidays move a due date to the next court day. Always check the count against your court's rules and any order in your case.</p>
      ${defendant ? `
      <fieldset class="deadlines-answer">
        <legend>Our answer to the complaint</legend>
        <label>Date the complaint was served on us <input type="date" class="field-input" data-complaint-served value="${esc(info.complaintServedOn || "")}"></label>
        <label>Extended to <input type="date" class="field-input" data-answer-extended value="${esc(info.answerExtendedTo || "")}"></label>
        <label class="deadlines-check"><input type="checkbox" data-answer-filed${info.answerFiled ? " checked" : ""}> Our answer is filed</label>
      </fieldset>` : ""}
      <div class="deadlines-items">
        ${all.length ? all.map(d => `
          <div class="deadlines-item${d.done ? " is-done" : ""}" data-deadline="${esc(d.id)}">
            <div class="deadlines-item-head">
              <strong>${esc(d.title)}</strong>
              <span class="deadline-left">${esc(d.done ? "Done" : d.when)}</span>
            </div>
            <ol class="deadlines-steps">${d.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>
            ${d.warning ? `<p class="deadlines-warning">${esc(d.warning)}</p>` : ""}
            ${d.unavailableNote ? `<p class="deadlines-warning deadlines-away" data-away>${esc(d.unavailableNote)}</p>` : ""}
            ${d.type === "response" ? `<label class="deadlines-method">How they served it <select class="field-input" data-method="${esc(d.id)}">${methodOptions(d.method)}</select></label>` : ""}
          </div>`).join("") : `<p class="muted">No deadlines yet. Enter the date the other side served their discovery under each request${defendant ? ", or the date the complaint was served above" : ""}.</p>`}
      </div>`;
    const byId = Object.fromEntries(all.map(d => [d.id, d]));
    wrap.querySelectorAll("[data-method]").forEach(el => el.addEventListener("change", () => {
      const d = byId[el.dataset.method];
      if (d && setDeadlineService(d.kind, d.indexes, { method: el.value })) changed();
    }));
    const served = wrap.querySelector("[data-complaint-served]");
    if (served) served.addEventListener("change", () => { if (setComplaintServed({ servedOn: served.value })) changed(); });
    const ext = wrap.querySelector("[data-answer-extended]");
    if (ext) ext.addEventListener("change", () => { if (setComplaintServed({ extendedTo: ext.value })) changed(); });
    const filed = wrap.querySelector("[data-answer-filed]");
    if (filed) filed.addEventListener("change", () => { if (setComplaintServed({ answerFiled: filed.checked })) changed(); });
  };
  draw();
  await openDialog({ title: "Deadlines", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
