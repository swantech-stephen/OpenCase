// Deposition practice window (issue #347). DepoPractice (depo-practice.js) builds the prompts; this asks the model
// through the shared pool, takes the person's answers, and shows the review.

const depoAsk = (messages, name, label, outside = false) => {
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0.4, messages,
    response_format: { type: "json_schema", json_schema: { name, strict: true, schema: name === "depo_review" ? DepoPractice.REVIEW_SCHEMA : DepoPractice.QUESTION_SCHEMA } }
  }, label);
  return window.agentPool ? agentPool.run(() => run(), { label, group: "depo-practice", outside }) : run();
};

/** The lawyer's next question (the same function the agent tool calls) */
window.depoNextQuestion = async function depoNextQuestion(sessionId, { outside = false } = {}) {
  const s = DepoPractice.find(caseData, sessionId);
  if (!s) throw new Error("No such practice session.");
  const reply = await depoAsk(DepoPractice.questionMessages(caseData, s), "depo_question", `Deposition practice: ${s.personName}`, outside);
  const turn = DepoPractice.isDone(reply) && s.turns.length >= 3 ? null : DepoPractice.addQuestion(s, reply);
  saveCaseState();
  return turn;
};

/** Reviews the answers: conflicts with the record, volunteering, guesses, non-answers */
window.depoReview = async function depoReview(sessionId, { outside = false } = {}) {
  const s = DepoPractice.find(caseData, sessionId);
  if (!s) throw new Error("No such practice session.");
  if (!s.turns.some(t => t.a)) throw new Error("Answer at least one question first.");
  const reply = await depoAsk(DepoPractice.reviewMessages(caseData, s), "depo_review", `Reviewing practice deposition: ${s.personName}`, outside);
  const review = DepoPractice.storeReview(s, reply);
  saveCaseState();
  return review;
};

window.openDepoPractice = function openDepoPractice(personId) {
  const kept = People.kept(caseData);
  if (!kept.length) { notify(tr("Add the person to People first (Case → People)."), "info"); return; }
  const content = document.createElement("div");
  content.className = "depo-practice";
  let session = null, busy = false, error = "";
  const objectionOptions = () => DepoPractice.OBJECTIONS.map(o => `<option value="${o.id}">${esc(tr(o.label))}</option>`).join("");
  const reviewHtml = s => !s.review ? "" : `
    <h4>${esc(tr("Review"))}</h4>
    ${s.review.summary ? `<p>${esc(s.review.summary)}</p>` : ""}
    <ul class="dp-findings">${s.review.findings.map(f => `<li class="dp-${f.kind}"><strong>${esc(tr(DepoPractice.KINDS[f.kind]))}</strong> (${esc(tr("question"))} ${f.turn}): ${esc(f.note)}${f.earlier ? `<blockquote>${esc(f.earlier)}</blockquote>` : ""}${f.cite ? ` <span class="dp-cite">${esc(f.cite)}</span>` : ""}</li>`).join("") || `<li>${esc(tr("Nothing to flag."))}</li>`}</ul>`;
  const draw = () => {
    if (!session) {
      const past = DepoPractice.list(caseData);
      content.innerHTML = `
        <p class="field-hint">${esc(tr(DepoPractice.NOTE))} ${esc(tr("The AI plays the lawyer asking; you answer as the person. Answer truthfully, briefly, and only what's asked."))}</p>
        <div class="dp-row">
          <label>${esc(tr("Person being deposed"))} <select class="field-input" data-dp="person">${kept.map(p => `<option value="${esc(p.id)}"${p.id === personId ? " selected" : ""}>${esc(p.name)} (${esc(tr(p.role))})</option>`).join("")}</select></label>
          <label>${esc(tr("Who's asking"))} <select class="field-input" data-dp="asking"><option value="theirs">${esc(tr("The other side's lawyer"))}</option><option value="ours">${esc(tr("Our side, preparing"))}</option></select></label>
        </div>
        <p><button type="button" class="btn btn-primary" data-dp-start>${esc(tr("Start practice"))}</button></p>
        ${error ? `<p class="dp-error">${esc(error)}</p>` : ""}
        ${past.length ? `<h4>${esc(tr("Past practice sessions"))}</h4><ul class="dp-past">${past.slice().reverse().map(s => `<li><button type="button" class="btn-action" data-dp-open="${esc(s.id)}">${esc(s.personName)}, ${esc(s.started.slice(0, 10))}: ${s.turns.length} ${esc(tr("questions"))}${s.review ? `, ${esc(tr("reviewed"))}` : ""}</button></li>`).join("")}</ul>` : ""}`;
      content.querySelector("[data-dp-start]").onclick = async () => {
        const p = DepoPractice.personOf(caseData, content.querySelector('[data-dp="person"]').value);
        session = DepoPractice.start(caseData, p, content.querySelector('[data-dp="asking"]').value);
        saveCaseState();
        await ask();
      };
      content.querySelectorAll("[data-dp-open]").forEach(b => b.onclick = () => { session = DepoPractice.find(caseData, b.dataset.dpOpen); draw(); });
      return;
    }
    const s = session, last = s.turns[s.turns.length - 1];
    const waiting = last && !last.a && !last.objection;
    content.innerHTML = `
      <p class="field-hint">${esc(tr(DepoPractice.NOTE))}</p>
      <h3>${esc(s.personName)} <span class="muted">${esc(tr(s.asking === "theirs" ? "questioned by the other side" : "questioned by our side"))}</span></h3>
      <ol class="dp-transcript">${s.turns.map((t, i) => `<li><div class="dp-q"><strong>Q:</strong> ${esc(t.q)}</div>${t.objection ? `<div class="dp-obj">${esc(tr(DepoPractice.OBJECTIONS.find(o => o.id === t.objection).label))}</div>` : ""}${t.a ? `<div class="dp-a"><strong>A:</strong> ${esc(t.a)}</div>` : ""}</li>`).join("")}</ol>
      ${busy ? `<p class="muted dp-busy">${esc(tr("Thinking…"))}</p>` : ""}
      ${error ? `<p class="dp-error">${esc(error)}</p>` : ""}
      ${waiting && !busy ? `<div class="dp-answer">
        <textarea class="field-input" rows="3" data-dp="answer" placeholder="${esc(tr("Your answer"))}" aria-label="${esc(tr("Your answer"))}"></textarea>
        <div class="dp-row"><select class="field-input" data-dp="objection" aria-label="${esc(tr("Objection"))}">${objectionOptions()}</select>
        <button type="button" class="btn btn-primary" data-dp-answer>${esc(tr("Answer"))}</button></div>
      </div>` : ""}
      ${!waiting && !busy && !s.review ? `<p><button type="button" class="btn" data-dp-more>${esc(tr("Next question"))}</button></p>` : ""}
      <p class="dp-row">
        ${!busy && s.turns.some(t => t.a) ? `<button type="button" class="btn" data-dp-review>${esc(tr(s.review ? "Review again" : "End and review"))}</button>` : ""}
        <button type="button" class="btn" data-dp-back>${esc(tr("All sessions"))}</button>
      </p>
      ${reviewHtml(s)}`;
    const box = content.querySelector('[data-dp="answer"]');
    if (box) box.focus();
    const send = async () => {
      DepoPractice.answer(s, box.value, content.querySelector('[data-dp="objection"]').value);
      saveCaseState();
      await ask();
    };
    content.querySelector("[data-dp-answer]")?.addEventListener("click", send);
    box?.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); });
    content.querySelector("[data-dp-more]")?.addEventListener("click", ask);
    content.querySelector("[data-dp-back]").onclick = () => { session = null; error = ""; draw(); };
    content.querySelector("[data-dp-review]")?.addEventListener("click", async () => {
      busy = true; error = ""; draw();
      try { await depoReview(s.id); } catch (e) { error = e.message; }
      busy = false; draw();
    });
  };
  const ask = async () => {
    busy = true; error = ""; draw();
    try {
      const turn = await depoNextQuestion(session.id);
      if (!turn) error = tr("The lawyer has no more questions. End and review.");
    } catch (e) { error = e.message; }
    busy = false; draw();
  };
  draw();
  const shown = openDialog({ title: tr("Deposition practice"), content, actions: [{ label: tr("Close"), value: "close" }] });
  content.closest("dialog")?.classList.add("depo-practice-dialog");
  return shown;
};
