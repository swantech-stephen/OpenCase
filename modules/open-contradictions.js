// Function Module: openContradictions, findContradictions (issue #214) — Evidence → Find contradictions.
// Runs the AI over their statements and the evidence in batches (Contradictions.batches), keeps the findings that
// cite and quote the case word for word, and lists them side by side: put one on the case board as a
// "contradicts" link, send it to a deposition outline as questions, or dismiss it.

/**
 * Runs every batch through the AI, side by side in the shared subagent pool (Subagents panel, the "at the same time"
 * limit). onProgress(done, total). outside: queued from inside a pool job (an agent tool or a playbook).
 * Resolves with { added, dropped, batches, failed }.
 */
window.findContradictions = async function findContradictions(onProgress, { outside = false } = {}) {
  const list = Contradictions.statements(caseData);
  const batches = Contradictions.batches(caseData, { list });
  const added = [], dropped = [];
  let done = 0, failed = 0;
  if (onProgress) onProgress(0, batches.length);
  const one = (batch, i) => streamFetchJSON({
    model: MODEL_NAME,
    messages: Contradictions.messages(caseData, batch),
    temperature: 0.1,
    response_format: Contradictions.SCHEMA
  }, `Finding contradictions${batches.length > 1 ? ` (${i + 1} of ${batches.length})` : ""}`);
  const jid = typeof journalBegin === "function" ? journalBegin("contradictions", {}, "Find contradictions") : null;
  try { await Promise.all(batches.map((batch, i) => {
    const work = window.agentPool
      ? agentPool.run(() => one(batch, i), { label: `Contradictions · part ${i + 1} of ${batches.length}`, group: "contradictions", outside })
      : one(batch, i);
    return Promise.resolve(work).then(reply => {
      // Accepted one reply at a time, so a finding is checked against the ones already kept
      const out = Contradictions.accept(caseData, reply, list);
      added.push(...out.added);
      dropped.push(...out.dropped);
      if (out.added.length) saveCaseState();   // kept as it comes, so a reload loses only the parts being read
    }, err => {
      failed++;
      if (batches.length === 1) throw err;
    }).finally(() => { done++; if (onProgress) onProgress(done, batches.length); });
  })); } finally { if (jid) journalEnd(jid); }
  if (added.length) saveCaseState();
  return { added, dropped, batches: batches.length, failed };
};

window.openContradictions = async function openContradictions() {
  const box = document.createElement("div");
  box.className = "contradictions";
  let status = "";
  const cite = s => /^Exhibit\b|, Pg \d+$/.test(s.cite) && !/^Answer,/.test(s.cite)
    ? `<button type="button" class="btn-link" data-act="go" data-cite="${esc(s.cite)}">${esc(s.cite)}</button>`
    : `<strong>${esc(s.cite)}</strong>`;
  const side = (label, s) => `<div class="contradiction-side">
      <div class="contradiction-label">${label}: ${cite(s)} <span class="muted">(${esc(s.who || "")})</span></div>
      <blockquote>“${esc(s.quote)}”</blockquote>
    </div>`;
  const people = () => People.kept(caseData);
  const render = () => {
    const found = Contradictions.open(caseData);
    const theirs = Contradictions.statements(caseData).filter(s => s.side === "theirs").length;
    box.innerHTML = `
      <div class="contradictions-bar">
        <button type="button" class="btn btn-primary" data-act="find" ${theirs ? "" : "disabled"}>Find contradictions</button>
        <span class="field-hint" role="status">${esc(status) || (theirs
          ? "Compares their discovery answers, denials, answer and deposition testimony with each other and with the exhibits and chronology. Only findings whose quotes appear word for word in the case are kept."
          : "Nothing of theirs to compare yet: add their answers to your discovery, their denials, their answer or a deposition transcript.")}</span>
      </div>
      ${found.length ? `<ol class="contradictions-list">${found.map(f => `<li class="contradiction" data-id="${esc(f.id)}">
        <div class="contradiction-why">${esc(f.why)}${f.witness ? ` <span class="muted">· ${esc(f.witness)}</span>` : ""}</div>
        <div class="contradiction-pair">${side("They said", f.a)}${side("But", f.b)}</div>
        <div class="contradiction-actions">
          <button type="button" class="btn btn-small" data-act="board" ${f.onBoard ? "disabled" : ""}>${f.onBoard ? "On the case board" : "Put on case board"}</button>
          ${people().length ? `<select class="field-input" data-person aria-label="Deposition outline for">
            <option value="">Add to deposition outline…</option>
            ${people().map(p => `<option value="${esc(p.id)}" ${f.outlinePerson === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>` : ""}
          <button type="button" class="btn btn-small" data-act="dismiss" title="Not a real contradiction">Dismiss</button>
        </div>
      </li>`).join("")}</ol>` : `<p class="muted">No contradictions found yet.</p>`}`;
  };
  render();
  const findingOf = el => (caseData.contradictions || []).find(f => f.id === el.closest("[data-id]")?.dataset.id);
  box.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "go") { goToExhibitRef(b.dataset.cite); return; }
    if (act === "find") {
      b.disabled = true;
      try {
        await checkAiAvailability();
        if (!aiAvailable) { status = "No AI model is connected. Connect one in AI settings."; render(); return; }
        const out = await findContradictions((done, total) => {
          status = total > 1 ? `Comparing… batch ${done + 1} of ${total}` : "Comparing…";
          box.querySelector("[role=status]").textContent = status;
        });
        status = `${out.added.length ? `Found ${out.added.length} new contradiction${out.added.length === 1 ? "" : "s"}.` : "No new contradictions found."}${out.dropped.length ? ` Left out ${out.dropped.length} the AI proposed that didn't quote the case exactly.` : ""}`;
      } catch (err) {
        status = `Couldn't finish: ${err.message}`;
      }
      render();
      return;
    }
    const f = findingOf(b);
    if (!f) return;
    if (act === "board") {
      const out = Contradictions.toBoard(caseData, f);
      notify(out.error || `On the case board: ${f.b.cite} contradicts ${f.a.cite}.`, out.error ? "error" : "success");
    }
    if (act === "dismiss") f.status = "dismissed";
    saveCaseState();
    render();
  });
  box.addEventListener("change", ev => {
    const sel = ev.target.closest("[data-person]");
    if (!sel) return;
    const f = findingOf(sel);
    if (!f) return;
    if (sel.value) f.outlinePerson = sel.value; else delete f.outlinePerson;
    saveCaseState();
    const p = people().find(x => x.id === sel.value);
    if (p) notify(`It will be in ${p.name}'s deposition outline (Depositions → Draft outline).`, "success");
  });
  await openDialog({ title: "Contradictions", content: box, actions: [{ label: "Done", value: "done" }] });
  renderAll();
};
