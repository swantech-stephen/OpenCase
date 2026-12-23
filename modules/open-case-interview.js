// Function Module: Case interview. Case → Case interview: the person tells what happened, the AI asks follow-up
// questions one at a time (dictation works in the answer box), and what each answer adds shows beside the
// conversation as suggestions to add: facts to the chronology, people to People, evidence to a To collect list,
// money lost to Damages. Logic is in case-interview.js; the agent tool (case_interview) calls the same functions.

var interviewUI = { box: null, busy: false, status: "" };

/** The next question: with look-ups on, the interviewer first reads what it needs from the case and its documents */
async function interviewAsk(job) {
  const s = CaseInterview.state(caseData);
  if (s.lookup && typeof browseDocuments === "function") {
    const req = CaseInterview.lookupRequest(caseData);
    const stopped = () => Boolean(job && job.stopped && job.stopped());
    let r = null;
    try {
      r = await browseDocuments({ ...req, signal: job && job.signal, stopped,
        onStep: text => { interviewUI.status = `Checking the case: ${text}…`; renderInterviewStatus(); } });
    } catch (err) {
      if (stopped() || (job && job.signal && job.signal.aborted)) throw err;
      // A model that can't look things up still gets the whole case summary in one request
      logAI("Case interview", `Look-ups failed (${err.message}); asking without them`);
    }
    if (r && r.answer && typeof r.answer === "object") return { ...r.answer, _read: (r.read || []).map(p => p.label) };
    interviewUI.status = "Writing the next question…";
    renderInterviewStatus();
  }
  return streamFetchJSON({ model: MODEL_NAME, temperature: 0.3, messages: CaseInterview.messages(caseData), response_format: CaseInterview.SCHEMA }, "Case interview");
}

function renderInterviewStatus() {
  const el = interviewUI.box && interviewUI.box.querySelector(".ci-thinking");
  if (el) el.textContent = interviewUI.status || "Thinking about your answer…";
}

/** Sends an answer, asks the AI for the next question, and records what the answer added */
window.interviewSend = async function interviewSend(text, { outside = false } = {}) {
  if (interviewUI.busy) return { error: "Still thinking about the last answer." };
  const a = CaseInterview.answer(caseData, text);
  if (a.error) return a;
  saveCaseState();
  interviewUI.busy = true;
  interviewUI.status = "";
  renderCaseInterview();
  try {
    const raw = window.agentPool ? await agentPool.run(job => interviewAsk(job), { label: "Case interview", group: "interview", outside }) : await interviewAsk(null);
    if (!raw) throw new Error("stopped");
    const r = CaseInterview.record(caseData, raw);
    if (!r.question) throw new Error("The AI didn't ask a next question.");
    saveCaseState();
    return r;
  } catch (err) {
    return { error: `Couldn't get the next question: ${err.message}. Your answer is saved; press Ask again to retry.` };
  } finally {
    interviewUI.busy = false;
    interviewUI.status = "";
    renderCaseInterview();
  }
};

/** Asks again when the last turn is an answer with no question after it (after an error) */
window.interviewRetry = async function interviewRetry() {
  const s = CaseInterview.state(caseData);
  const last = s.turns[s.turns.length - 1];
  if (!last || last.role !== "a" || interviewUI.busy) return null;
  s.turns.pop();
  return interviewSend(last.text);
};

window.interviewAccept = function interviewAccept(id, { quiet = false } = {}) {
  const r = CaseInterview.accept(caseData, id);
  if (r.error) { if (!quiet) notify(r.error, "error"); return r; }
  saveCaseState();
  if (!quiet) { renderAll(); renderCaseInterview(); }
  return r;
};

window.interviewAcceptAll = function interviewAcceptAll(kind) {
  const ids = CaseInterview.pending(caseData, kind).map(x => x.id);
  const n = ids.filter(id => !CaseInterview.accept(caseData, id).error).length;
  saveCaseState();
  renderAll();
  renderCaseInterview();
  if (n) notify(`Added ${n} item${n === 1 ? "" : "s"} to the case.`, "success");
  return n;
};

window.interviewDismiss = function interviewDismiss(id) {
  const ok = CaseInterview.dismiss(caseData, id);
  if (ok) { saveCaseState(); renderCaseInterview(); }
  return ok;
};

window.interviewRestart = async function interviewRestart() {
  const ok = await confirmDialog({ title: "Start the interview over?", message: "The conversation and any suggestions you haven't added are cleared. What you already added to the case stays.", confirmLabel: "Start over", danger: true });
  if (!ok) return false;
  CaseInterview.restart(caseData);
  saveCaseState();
  renderCaseInterview();
  return true;
};

window.copyInterviewTranscript = async function copyInterviewTranscript() {
  try { await navigator.clipboard.writeText(CaseInterview.transcript(caseData)); notify("Interview copied.", "success"); }
  catch { notify("Couldn't copy. Select the conversation and copy it instead.", "error"); }
};

const ciKindTitle = { fact: "Facts", person: "People", evidence: "Evidence to collect", damage: "Money lost" };
function ciSuggestionHtml(x) {
  const body = x.kind === "fact" ? `<strong>${esc(x.date || "No date")}</strong> ${esc(x.event)}${x.source === "told" ? ` <span class="ci-tag">told to you</span>` : x.source === "unsure" ? ` <span class="ci-tag">check how you know</span>` : ""}<div class="ci-quote">“${esc(x.quote)}”</div>`
    : x.kind === "person" ? `<strong>${esc(x.name)}</strong> <span class="muted">${esc(x.role)}</span>${x.how ? ` · ${esc(x.how)}` : ""}`
    : x.kind === "evidence" ? `<strong>${esc(x.what)}</strong>${x.whoHas ? ` · held by ${esc(x.whoHas)}` : ""}${x.forFact ? `<div class="muted">Shows: ${esc(x.forFact)}</div>` : ""}`
    : `<strong>${esc(x.amount)}</strong> ${esc(x.description)}${x.date ? ` <span class="muted">${esc(x.date)}</span>` : ""}`;
  return `<li class="ci-sugg" data-id="${esc(x.id)}"><div>${body}</div><div class="ci-sugg-btns"><button type="button" class="btn btn-sm" data-add="${esc(x.id)}">Add</button><button type="button" class="btn-action" data-dismiss="${esc(x.id)}" aria-label="Dismiss">✕</button></div></li>`;
}

window.renderCaseInterview = function renderCaseInterview() {
  const box = interviewUI.box;
  if (!box) return;
  const s = CaseInterview.state(caseData);
  const last = s.turns[s.turns.length - 1];
  const waiting = last.role === "a";
  const convo = box.querySelector(".ci-convo");
  convo.innerHTML = s.turns.map(t => t.role === "q"
    ? `<div class="ci-turn is-q"><div class="ci-who">Interviewer${t.topic ? ` · ${esc(t.topic)}` : ""}</div>${esc(t.text)}${t.why ? `<div class="ci-why">To pin down: ${esc(t.why)}</div>` : ""}${t.basedOn ? `<div class="ci-why ci-based">From: ${esc(t.basedOn)}</div>` : ""}${t.read && t.read.length ? `<div class="ci-why ci-read">Read: ${esc(t.read.join(", "))}</div>` : ""}</div>`
    : `<div class="ci-turn is-a"><div class="ci-who">You</div>${esc(t.text)}</div>`).join("")
    + (interviewUI.busy ? `<div class="ci-turn is-q ci-thinking">${esc(interviewUI.status || "Thinking about your answer…")}</div>` : "")
    + (waiting && !interviewUI.busy ? `<div class="ci-turn is-q"><button type="button" class="btn btn-sm" data-retry>Ask again</button></div>` : "");
  convo.scrollTop = convo.scrollHeight;
  box.querySelector("[data-send]").disabled = interviewUI.busy || waiting;
  const fresh = s.turns.length === 1;
  const hasCase = (caseData.timeline || []).length || (caseData.interrogatories || []).length || (caseData.documentRequests || []).length || (caseData.exhibits || []).length || CaseDocs.entries(caseData).length;
  const startBtn = box.querySelector("[data-start-case]");
  startBtn.hidden = !(fresh && hasCase);
  startBtn.disabled = interviewUI.busy;
  box.querySelector("[data-focus]").value = s.focus;
  box.querySelector("[data-lookup]").checked = s.lookup;
  box.querySelector(".ci-finished").hidden = !s.finished;
  const pend = CaseInterview.pending(caseData);
  box.querySelector(".ci-side").innerHTML = `
    <p class="muted">What your answers added. Nothing goes into the case until you add it.</p>
    ${CaseInterview.KINDS.map(k => {
      const list = pend.filter(x => x.kind === k);
      return list.length ? `<section class="ci-group"><h4>${ciKindTitle[k]} (${list.length}) <button type="button" class="btn btn-sm" data-add-all="${k}">Add all</button></h4><ul>${list.map(ciSuggestionHtml).join("")}</ul></section>` : "";
    }).join("") || `<p class="muted ci-none">No suggestions waiting.</p>`}
    ${s.unclear.length ? `<section class="ci-group"><h4>Still unclear (${s.unclear.length})</h4><ul class="ci-unclear">${s.unclear.map(u => `<li>${esc(u)}</li>`).join("")}</ul></section>` : ""}
    ${s.toCollect.length ? `<section class="ci-group"><h4>To collect (${s.toCollect.filter(c => !c.done).length} left)</h4><ul class="ci-collect">${s.toCollect.map(c => `<li><label><input type="checkbox" data-collected="${esc(c.id)}" ${c.done ? "checked" : ""}> ${esc(c.what)}${c.whoHas ? ` <span class="muted">· ${esc(c.whoHas)}</span>` : ""}</label></li>`).join("")}</ul></section>` : ""}`;
};

window.openCaseInterview = async function openCaseInterview() {
  CaseInterview.state(caseData);
  const box = interviewUI.box = document.createElement("div");
  box.className = "ci";
  box.innerHTML = `
    <p class="muted ci-intro">Answer in your own words, as much or as little as you know. The interviewer reads what's already in your case (the chronology, discovery and their responses, and the documents) and asks about what's missing or doesn't line up. It asks about facts only, one question at a time: when, where, who was there, what was said, how you know, and what proves it. It doesn't give legal advice. Click into the box and press the microphone to speak.</p>
    <div class="ci-main">
      <div class="ci-left">
        <div class="ci-convo" aria-live="polite"></div>
        <p class="ci-finished" hidden>The interviewer has covered everything it knows to ask. Add more any time.</p>
        <div class="ci-options">
          <label>Go over first <select class="field-input" data-focus>${CaseInterview.FOCUSES.filter(f => window.screenDialect !== "records" || !/^their-/.test(f.id)).map(f => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join("")}</select></label>
          <label class="ci-check"><input type="checkbox" data-lookup> Look things up in the case before each question</label>
          <button type="button" class="btn btn-sm" data-start-case hidden>Start from what's in the case</button>
        </div>
        <textarea class="field-input ci-answer" rows="4" aria-label="Your answer" placeholder="Your answer"></textarea>
        <div class="ci-buttons">
          <button type="button" class="btn btn-primary" data-send>Answer</button>
          <button type="button" class="btn btn-sm" data-dont-know>I don't know</button>
          <button type="button" class="btn btn-sm" data-skip>Skip this question</button>
          <span class="ci-spacer"></span>
          <button type="button" class="btn btn-sm" data-copy>Copy the interview</button>
          <button type="button" class="btn btn-sm" data-restart>Start over</button>
        </div>
      </div>
      <aside class="ci-side" aria-label="Suggestions"></aside>
    </div>`;
  const input = box.querySelector(".ci-answer");
  const send = async text => {
    const r = await interviewSend(text);
    if (r.error) notify(r.error, "error");
    else { input.value = ""; input.focus(); }
  };
  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-send")) send(input.value);
    else if (b.hasAttribute("data-dont-know")) send("I don't know.");
    else if (b.hasAttribute("data-start-case")) send(CaseInterview.START_FROM_CASE);
    else if (b.hasAttribute("data-skip")) send("(Skipped. Please ask about something else.)");
    else if (b.hasAttribute("data-retry")) interviewRetry().then(r => r && r.error && notify(r.error, "error"));
    else if (b.hasAttribute("data-copy")) copyInterviewTranscript();
    else if (b.hasAttribute("data-restart")) interviewRestart();
    else if (b.dataset.add) interviewAccept(b.dataset.add);
    else if (b.dataset.addAll) interviewAcceptAll(b.dataset.addAll);
    else if (b.dataset.dismiss) interviewDismiss(b.dataset.dismiss);
  });
  box.addEventListener("change", ev => {
    if (ev.target.matches("[data-focus]")) { CaseInterview.setFocus(caseData, ev.target.value); saveCaseState(); return; }
    if (ev.target.matches("[data-lookup]")) { CaseInterview.setLookup(caseData, ev.target.checked); saveCaseState(); return; }
    const id = ev.target.dataset.collected;
    if (id) { CaseInterview.setCollected(caseData, id, ev.target.checked); saveCaseState(); renderCaseInterview(); }
  });
  input.addEventListener("keydown", ev => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send(input.value); } });
  renderCaseInterview();
  setTimeout(() => input.focus(), 0);
  await openDialog({ title: "Case interview", content: box, actions: [{ label: "Close", value: "close" }] });
  interviewUI.box = null;
  saveCaseState();
};
