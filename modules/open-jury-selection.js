// Motions & trial → Jury selection (issue #281): the seat chart, voir dire questions, answers and notes per juror,
// strikes with reasons and Batson warnings, and the sheet as CSV. The logic is jury-selection.js; the agent's tools
// (agent-tool-jury-selection.js) call the same functions.

window.addMockTrialVoirDire = function addMockTrialVoirDire() {
  const added = JurySelection.addQuestions(caseData, JurySelection.fromMockTrial(caseData), "mock trial");
  if (added.length) saveCaseState();
  return added;
};

window.downloadJurySheet = function downloadJurySheet() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JurySelection.csv(caseData)], { type: "text/csv" }));
  a.download = `jury-selection-${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
};

window.openJurySelection = async function openJurySelection() {
  const content = document.createElement("div");
  content.className = "jury-selection";
  const done = openDialog({ title: "Jury selection", content, actions: [{ label: "Close", value: null }] });
  let note = "";
  const save = () => { saveCaseState(); };

  function warningsHtml() {
    const w = JurySelection.warnings(caseData);
    return w.length ? `<ul class="js-warnings">${w.map(x => `<li class="js-${x.level}">${esc(x.text)}</li>`).join("")}</ul>` : "";
  }

  function render() {
    const js = JurySelection.ensure(caseData);
    const hasTrial = (caseData.mockTrials || []).some(t => t && t.debrief);
    const used = side => js.jurors.filter(j => j.strike === side).length;
    content.innerHTML = `
      <p class="js-intro">Ask the questions, note each juror's answers, then record strikes with the reason. Strikes may never be based on race, sex, religion or national origin.</p>
      <div class="js-settings">
        <label>Seats <input type="number" min="1" max="40" value="${js.seats}" data-js-seats></label>
        <label>Strikes each side <input type="number" min="0" max="20" value="${js.strikesEach}" data-js-strikes></label>
        <span class="js-used">Ours: ${used("us")} of ${js.strikesEach} · Theirs: ${used("them")} of ${js.strikesEach} · For cause: ${used("cause")}</span>
        <button type="button" class="btn" data-js-csv>Download sheet</button>
      </div>
      <div class="js-warn-box">${warningsHtml()}</div>
      <section class="js-questions">
        <h3>Questions</h3>
        ${js.questions.length ? `<ol>${js.questions.map(q => `<li data-qid="${esc(q.id)}"><span>${esc(q.text)}</span>${q.why ? `<small>${esc(q.why)}</small>` : ""}<button type="button" class="btn-link" data-js-remove-q="${esc(q.id)}" aria-label="Remove question">Remove</button></li>`).join("")}</ol>` : "<p>No questions yet.</p>"}
        <div class="js-add-q">
          <input type="text" placeholder="Add a question" data-js-new-q aria-label="New question">
          <button type="button" class="btn" data-js-add-q>Add</button>
          <button type="button" class="btn" data-js-standard>Add standard questions</button>
          <button type="button" class="btn" data-js-mock${hasTrial ? "" : " disabled title=\"Run a mock trial first\""}>Add from mock trial</button>
        </div>
        ${note ? `<p class="js-note">${esc(note)}</p>` : ""}
      </section>
      <section class="js-seats">
        <h3>Seat chart</h3>
        <div class="js-grid">${js.jurors.map(j => `
          <div class="js-seat${j.strike ? ` js-struck js-struck-${j.strike}` : ""}" data-seat="${j.seat}">
            <div class="js-seat-head"><strong>Seat ${j.seat}</strong>
              <select data-js-field="strike" aria-label="Strike for seat ${j.seat}">${Object.entries(JurySelection.STRIKES).map(([v, l]) => `<option value="${v}"${j.strike === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
            <input type="text" placeholder="Name" value="${esc(j.name)}" data-js-field="name" aria-label="Name for seat ${j.seat}">
            <textarea rows="2" placeholder="Notes" data-js-field="notes" aria-label="Notes for seat ${j.seat}">${esc(j.notes)}</textarea>
            ${j.strike ? `<input type="text" placeholder="Reason for the strike" value="${esc(j.reason)}" data-js-field="reason" aria-label="Strike reason for seat ${j.seat}">` : ""}
            ${js.questions.length ? `<details${Object.values(j.answers).some(Boolean) ? " open" : ""}><summary>Answers</summary>${js.questions.map((q, i) => `
              <label>Q${i + 1} <input type="text" value="${esc(j.answers[q.id] || "")}" data-js-answer="${esc(q.id)}" title="${esc(q.text)}"></label>`).join("")}</details>` : ""}
          </div>`).join("")}</div>
      </section>`;
  }

  content.addEventListener("change", e => {
    const t = e.target;
    const js = JurySelection.ensure(caseData);
    if (t.matches("[data-js-seats]")) { js.seats = Number(t.value); JurySelection.ensure(caseData); save(); return render(); }
    if (t.matches("[data-js-strikes]")) { js.strikesEach = Number(t.value); JurySelection.ensure(caseData); save(); return render(); }
    const seat = t.closest("[data-seat]");
    if (!seat) return;
    if (t.matches("[data-js-field]")) JurySelection.setJuror(caseData, seat.dataset.seat, { [t.dataset.jsField]: t.value });
    else if (t.matches("[data-js-answer]")) JurySelection.setJuror(caseData, seat.dataset.seat, { answers: { [t.dataset.jsAnswer]: t.value } });
    save();
    if (t.dataset.jsField === "strike") return render();
    content.querySelector(".js-warn-box").innerHTML = warningsHtml();
  });

  content.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("[data-js-csv]")) return downloadJurySheet();
    if (t.closest("[data-js-add-q]")) {
      const input = content.querySelector("[data-js-new-q]");
      if (JurySelection.addQuestions(caseData, [input.value]).length) save();
      note = ""; return render();
    }
    if (t.closest("[data-js-standard]")) {
      const n = JurySelection.addQuestions(caseData, JurySelection.STANDARD, "standard").length;
      if (n) save();
      note = n ? `Added ${n} standard question${n === 1 ? "" : "s"}.` : "The standard questions are already on the list.";
      return render();
    }
    if (t.closest("[data-js-mock]")) {
      const n = addMockTrialVoirDire().length;
      note = n ? `Added ${n} question${n === 1 ? "" : "s"} from the mock trial's weak points.` : "Nothing new from the mock trial.";
      return render();
    }
    const rm = t.closest("[data-js-remove-q]");
    if (rm) {
      const js = JurySelection.ensure(caseData);
      js.questions = js.questions.filter(q => q.id !== rm.dataset.jsRemoveQ);
      save(); return render();
    }
  });

  render();
  await done;
};
