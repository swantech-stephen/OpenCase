// Function Module: Read it as the judge (#630). Plain checks, then subagents read the draft in short numbered pieces
// as a skeptical judge, and one reads it as the other side's lawyer. The review is kept on the draft; each point can
// be marked fixed or dismissed. Nothing in the draft changes. Logic: judge-review.js.

/** A draft by its id, or by its title (newest first) */
window.jrFindDraft = function jrFindDraft(ref) {
  const drafts = caseData.drafts || [];
  if (!ref) return drafts[0] || null;
  const r = String(ref).toLowerCase();
  return drafts.find(d => d.id === ref) || drafts.find(d => String(d.title).toLowerCase() === r) || drafts.find(d => String(d.title).toLowerCase().includes(r)) || null;
};

/** Runs the review on a draft and keeps it there. { review } or { error } */
window.reviewAsJudge = async function reviewAsJudge(draftId, { outside = false, onProgress = null } = {}) {
  const draft = jrFindDraft(draftId);
  if (!draft) return { error: "That draft isn't in this case." };
  const paras = JudgeReview.paragraphs(draft.html);
  if (!paras.length) return { error: "That draft is empty." };
  const plain = JudgeReview.plainChecks(paras).issues;
  const side = PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? "defendant" : "plaintiff";
  let aiIssues = [], opposition = [], model = "";
  if (window.aiAvailable) {
    const pieces = JudgeReview.chunks(paras);
    const facts = JudgeReview.factList(caseData);
    const total = pieces.length + 1;
    let done = 0;
    const tick = () => { done++; onProgress?.(done, total); };
    const ask = (fn, label) => (window.agentPool ? agentPool.run(fn, { label, group: "judge-review", outside }) : fn());
    const readers = pieces.map((piece, i) => ask(() => streamFetchJSON({
      model: MODEL_NAME, temperature: 0, messages: JudgeReview.messages(piece, { title: draft.title, side }),
      response_format: { type: "json_schema", json_schema: { name: "judge_read", strict: true, schema: JudgeReview.SCHEMA } }
    }, `Judge's read of ${draft.title}, part ${i + 1}`), `Judge's read, part ${i + 1} of ${pieces.length}`)
      .then(reply => JudgeReview.normalize(reply, piece), () => []).finally(tick));
    const opp = ask(() => streamFetchJSON({
      model: MODEL_NAME, temperature: 0.2, messages: JudgeReview.oppMessages(paras, facts, { title: draft.title, side }),
      response_format: { type: "json_schema", json_schema: { name: "their_opposition", strict: true, schema: JudgeReview.OPP_SCHEMA } }
    }, `Their likely opposition to ${draft.title}`), "Their likely opposition")
      .then(reply => JudgeReview.normalizeOpposition(reply, facts), () => []).finally(tick);
    aiIssues = (await Promise.all(readers)).flat();
    opposition = await opp;
    model = typeof activeAiModel === "function" ? activeAiModel() : "";
  }
  draft.judgeReview = JudgeReview.merge(plain, aiIssues, opposition, { model });
  saveCaseState();
  return { review: draft.judgeReview, usedAI: !!window.aiAvailable };
};

/** Marks one point "fixed", "dismissed" or back to "open" */
window.settleJudgeIssue = function settleJudgeIssue(draftId, issueId, status) {
  const draft = jrFindDraft(draftId);
  const issue = draft && draft.judgeReview && draft.judgeReview.issues.find(i => i.id === issueId);
  if (!issue || !["open", "fixed", "dismissed"].includes(status)) return false;
  issue.status = status;
  saveCaseState();
  return true;
};

/** The window for one draft */
window.openJudgeReview = function openJudgeReview(draftId) {
  const draft = jrFindDraft(draftId);
  if (!draft) { notify("That draft isn't in this case.", "error"); return null; }
  const box = document.createElement("div");
  box.className = "jr-box";
  box.id = "judgeReviewBox";
  const paras = JudgeReview.paragraphs(draft.html);
  const quote = n => { const p = paras.find(x => x.n === n); return p ? (p.text.length > 140 ? `${p.text.slice(0, 139)}…` : p.text) : ""; };
  const draw = () => {
    const r = draft.judgeReview;
    const c = JudgeReview.counts(r);
    box.innerHTML = `
      <p class="field-hint">How a busy, skeptical judge might read <strong>${esc(draft.title)}</strong>, and what the other side may argue back. Plain checks first, then ${window.aiAvailable ? "AI subagents, one per part of the draft" : "AI (not set up, so plain checks only)"}. A reading aid, not legal advice; nothing in the draft is changed.</p>
      <div class="jr-row"><button type="button" class="btn-action btn-primary" data-jr-run>${r ? "Read it again" : "Read it as the judge"}</button><span class="field-hint" id="jrStatus" role="status">${r ? `Read ${esc(new Date(r.at).toLocaleString())}: ${c.open} open point${c.open === 1 ? "" : "s"}${r.opposition.length ? `, ${c.unanswered} of their likely arguments with nothing in the facts to answer` : ""}.` : ""}</span></div>
      ${r ? `
      <h3 class="jr-h">What the judge may notice</h3>
      ${r.issues.length ? `<ol class="jr-list">${r.issues.map(i => `
        <li class="jr-issue is-${esc(i.status)}" data-jr="${esc(i.id)}">
          <div class="jr-head"><span class="jr-kind">${esc(JudgeReview.KINDS[i.kind] || "Other")}</span> ${i.paragraph ? `<strong>Paragraph ${i.paragraph}</strong>` : "<strong>The whole draft</strong>"}${i.source === "check" ? ` <span class="field-hint">plain check</span>` : ""}</div>
          ${i.paragraph ? `<blockquote class="jr-quote">${esc(quote(i.paragraph))}</blockquote>` : ""}
          <p>${esc(i.problem)}</p>${i.fix ? `<p class="jr-fix">${esc(i.fix)}</p>` : ""}
          <div class="jr-row">${i.status === "open" ? `<button type="button" class="btn-action" data-jr-set="fixed">Fixed</button><button type="button" class="btn-action" data-jr-set="dismissed">Dismiss</button>` : `<span class="field-hint">${i.status === "fixed" ? "Fixed" : "Dismissed"}</span> <button type="button" class="btn-action" data-jr-set="open">Reopen</button>`}</div>
        </li>`).join("")}</ol>` : `<p>Nothing found.</p>`}
      ${r.opposition.length ? `<h3 class="jr-h">What they may argue back</h3><ol class="jr-list">${r.opposition.map(a => `
        <li class="jr-opp${a.fact ? "" : " is-unanswered"}"><div class="jr-head"><span class="jr-kind">${esc(a.strength[0].toUpperCase() + a.strength.slice(1))}</span></div><p>${esc(a.argument)}</p>
          ${a.fact ? `<p class="jr-fix">${esc(a.answer)}</p><p class="field-hint">From the chronology: ${esc(a.fact)}</p>` : `<p class="jr-fix">Nothing in the chronology answers this yet.</p>`}</li>`).join("")}</ol>` : ""}` : ""}`;
  };
  box.addEventListener("click", async e => {
    if (e.target.closest("[data-jr-run]")) {
      const btn = e.target.closest("[data-jr-run]");
      btn.disabled = true;
      const st = box.querySelector("#jrStatus");
      st.textContent = "Reading…";
      const out = await reviewAsJudge(draft.id, { onProgress: (d, t) => { st.textContent = `Reading… ${d} of ${t}`; } });
      if (out.error) { btn.disabled = false; st.textContent = out.error; return; }
      draw();
      return;
    }
    const set = e.target.closest("[data-jr-set]");
    if (set) { settleJudgeIssue(draft.id, set.closest("[data-jr]").dataset.jr, set.dataset.jrSet); draw(); }
  });
  draw();
  return openDialog({ title: "Read it as the judge", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
