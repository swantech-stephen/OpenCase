// Function Module: the mock trial (issue #247). A full-screen courtroom over the workspace: the jury box on the
// left, and on the right the jury stress test, the interactive courtroom, or past runs. The prompts, schemas,
// tally and debrief are in mock-trial.js; this file runs the AI calls and draws the room.

window.MT_MODE_NAMES = { stress: "Stress test", trial: "Courtroom", full: "Full trial" };
window.mtEsc = v => esc(v == null ? "" : String(v));
window.mtSide = () => MockTrial.ourSide(caseData);
window.mtWord = side => (side === "DEFENDANT" ? "Defendant" : "Plaintiff");
window.mtUs = () => `Counsel for the ${mtWord(mtSide())} (you)`;
window.mtThem = () => `Counsel for the ${mtWord(MockTrial.otherSide(mtSide()))}`;

/** One AI call with a mock-trial reply schema */
window.mtCallsText = function mtCallsText(t) {
  return t && t.calls ? `${t.calls} AI call${t.calls === 1 ? "" : "s"} so far` : "";
}

window.mtAsk = async function mtAsk(messages, format, title) {
  if (mockTrialUI.stop) throw new Error("Stopped.");
  // One signal for the run's AI calls: Stop cuts off the ones in progress (a fresh one after each stop)
  if (!mockTrialUI.abort || mockTrialUI.abort.signal.aborted) mockTrialUI.abort = new AbortController();
  // Every AI call the trial makes is counted and shown, in place of a limit
  const t = mockTrialUI.trial;
  if (t) {
    t.calls = (t.calls || 0) + 1;
    const el = document.querySelector("#mockTrial .mt-calls");
    if (el) el.textContent = mtCallsText(t);
  }
  try {
    return await streamFetchJSON({ model: MODEL_NAME, messages, temperature: 0.5, response_format: MockTrial.SCHEMAS[format] }, title, { signal: mockTrialUI.abort.signal });
  } catch (err) {
    if (AiRetry.isStop(err)) throw new Error("Stopped.");
    throw err;
  }
}

/**
 * Runs `fn` over `items` in the shared subagent pool (agent-pool.js): as many at once as AI settings allows,
 * counted with every other feature's subagents, each listed in the Subagents panel where it can be stopped.
 */
window.mtPool = async function mtPool(items, fn, { label = (item, i) => `Mock trial · ${item && item.name ? item.name : `#${i + 1}`}` } = {}) {
  if (!window.agentPool) {
    for (let i = 0; i < items.length && !mockTrialUI.stop; i++) await fn(items[i], i);
    return;
  }
  const results = await Promise.allSettled(items.map((item, i) => agentPool.run(async () => {
    if (mockTrialUI.stop) return;
    return fn(item, i);
  }, { label: label(item, i), group: "mock-trial", onStop: () => {} })));
  const failed = results.find(r => r.status === "rejected");
  if (failed && !mockTrialUI.stop) throw failed.reason;
};

window.mtTrial = function mtTrial() {
  if (!mockTrialUI.trial) {
    const last = (caseData.mockTrials || [])[0];
    mockTrialUI.trial = MockTrial.newTrial(caseData, { panel: last ? last.panel : MockTrial.randomPanel(6), rule: last ? last.rule : "unanimous" });
  }
  return mockTrialUI.trial;
}

/** The run for a mode: a finished run, or one of the other mode with work in it, starts a fresh run with the same panel */
window.mtTrialFor = function mtTrialFor(mode) {
  let t = mtTrial();
  if (t.done || t.mode === "full" || (t.mode !== mode && (t.transcript.length || t.ballots.length))) {
    const was = t;
    const panel = was.mode === "full" && was.full ? (was.full.stage > 0 ? was.panel : MockTrial.randomPanel(was.full.size)) : was.panel;
    t = mockTrialUI.trial = MockTrial.newTrial(caseData, { panel, rule: was.rule });
    if (mode === "stress" && was.mode === "stress") t.closings.ours = was.closings.ours;
    mockTrialUI.status = {};
  }
  t.mode = mode;
  return t;
}

window.mtSave = function mtSave() {
  const t = mockTrialUI.trial;
  if (t && (t.transcript.length || t.ballots.length)) { MockTrial.save(caseData, t); saveCaseState(); }
}

window.openMockTrial = function openMockTrial(tab) {
  let root = document.getElementById("mockTrial");
  if (!root) {
    root = document.createElement("div");
    root.id = "mockTrial";
    root.className = "mock-trial";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Mock trial");
    document.body.appendChild(root);
    document.addEventListener("keydown", ev => {
      if (ev.key !== "Escape" || root.hidden || ev.defaultPrevented || document.querySelector("dialog[open]")) return;
      closeMockTrial();
    });
  }
  if (tab) mockTrialUI.tab = tab;
  mtTrial();
  root.hidden = false;
  document.body.classList.add("mock-trial-open");
  renderMockTrial();
  root.querySelector(".mt-tab.is-active")?.focus();
};

window.closeMockTrial = function closeMockTrial() {
  const root = document.getElementById("mockTrial");
  if (root) root.hidden = true;
  document.body.classList.remove("mock-trial-open");
};

window.mockTrialSetTab = function mockTrialSetTab(tab) {
  mockTrialUI.tab = tab;
  if (tab !== "past") mockTrialUI.viewing = null;
  renderMockTrial();
};

// --- The jury box ---------------------------------------------------------------------------------------------

window.mtSeatHtml = function mtSeatHtml(j) {
  const st = mockTrialUI.status[j.id] || {};
  const lean = st.lean === "proven" ? "is-proven" : st.lean === "not_proven" ? "is-not-proven" : "";
  return `<button type="button" class="mt-seat ${lean} ${st.busy ? "is-busy" : ""}" data-juror="${mtEsc(j.id)}" onclick="mockTrialEditJuror('${mtEsc(j.id)}')" title="${mtEsc(MockTrial.personaText(j))}" ${mockTrialUI.running ? "disabled" : ""}>
    <span class="mt-seat-name">${mtEsc(j.name)}, ${j.age}</span>
    <span class="mt-seat-job">${mtEsc(j.occupation)}</span>
    <span class="mt-seat-traits">
      <span title="${mtEsc(MockTrial.ATTITUDES.institutions.label)}">Trust ${j.institutions > 0 ? "+" : ""}${j.institutions}</span>
      <span title="${mtEsc(MockTrial.ATTITUDES.lawsuits.label)}">Suits ${j.lawsuits > 0 ? "+" : ""}${j.lawsuits}</span>
      <span title="${mtEsc(MockTrial.ATTITUDES.proof.label)}">Proof ${j.proof}/5</span>
    </span>
    ${st.text ? `<span class="mt-seat-bubble" role="status">${mtEsc(st.text)}</span>` : ""}
  </button>`;
}

window.mtJuryBoxHtml = function mtJuryBoxHtml(t) {
  // A full trial starts from a larger pool; jury selection seats the jury from it
  const pool = t.mode === "full" && t.full && t.full.stage === 0;
  const busy = mockTrialUI.running || (t.mode === "full" && t.full && t.full.stage > 0) ? "disabled" : "";
  const seats = t.mode === "full" && t.full ? t.full.size : t.panel.length;
  return `<aside class="mt-jury" aria-label="Jury box">
    <div class="mt-jury-head">
      <h3>${pool ? "Jury pool" : "Jury box"}</h3>
      <label>Jurors <select onchange="mockTrialSetSize(this.value)" ${busy} aria-label="Number of jurors">${[6, 8, 12].map(n => `<option ${seats === n ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Verdict <select onchange="mockTrialUI.trial.rule = this.value" ${busy} aria-label="Verdict rule"><option value="unanimous" ${t.rule === "unanimous" ? "selected" : ""}>Unanimous</option><option value="majority" ${t.rule === "majority" ? "selected" : ""}>Majority</option></select></label>
    </div>
    ${pool ? `<p class="muted mt-pool-note">${t.panel.length} people are called; each side strikes up to ${MockTrial.STRIKES}, and the first ${seats} left are seated.</p>` : ""}
    <div class="mt-seats">${t.panel.map(mtSeatHtml).join("")}</div>
    <div class="mt-jury-actions">
      <button type="button" class="btn-action" onclick="mockTrialNewPanel()" ${busy}>New panel</button>
      <span class="muted">Click a juror to edit them.</span>
    </div>
  </aside>`;
}

window.mockTrialNewPanel = function mockTrialNewPanel() {
  const t = mtTrial();
  t.panel = MockTrial.randomPanel(t.panel.length).map((j, i) => MockTrial.normalizeJuror({ ...j, id: `j${i + 1}` }, i));
  mockTrialUI.status = {};
  renderMockTrial();
};

window.mockTrialSetSize = function mockTrialSetSize(n) {
  const t = mtTrial();
  let size = Number(n) || 6;
  if (t.mode === "full" && t.full) { t.full.size = size; size += MockTrial.STRIKES * 2; }
  const extra = MockTrial.randomPanel(12).filter(j => !t.panel.some(p => p.name === j.name));
  t.panel = [...t.panel, ...extra].slice(0, size).map((j, i) => MockTrial.normalizeJuror({ ...j, id: `j${i + 1}` }, i));
  renderMockTrial();
};

window.mockTrialEditJuror = async function mockTrialEditJuror(id) {
  const t = mtTrial();
  const j = t.panel.find(x => x.id === id);
  if (!j || mockTrialUI.running) return;
  const form = document.createElement("div");
  form.className = "mt-juror-form";
  const opts = (key, sel) => Object.entries(MockTrial.ATTITUDES[key].values).sort((a, b) => Number(a[0]) - Number(b[0])).map(([v, label]) => `<option value="${v}" ${String(sel) === v ? "selected" : ""}>${mtEsc(label)}</option>`).join("");
  form.innerHTML = `
    <label>Name <input class="field-input" data-f="name" value="${mtEsc(j.name)}"></label>
    <label>Age <input class="field-input" data-f="age" type="number" min="18" max="99" value="${j.age}"></label>
    <label>Occupation <input class="field-input" data-f="occupation" value="${mtEsc(j.occupation)}"></label>
    <label>Life experience <textarea class="field-input" data-f="background" rows="2">${mtEsc(j.background)}</textarea></label>
    ${Object.keys(MockTrial.ATTITUDES).map(k => `<label>${mtEsc(MockTrial.ATTITUDES[k].label)} <select class="field-input" data-f="${k}">${opts(k, j[k])}</select></label>`).join("")}
    <p class="muted">Personas use attitudes and life experience only, never race, religion or other protected traits.</p>`;
  const choice = await openDialog({ title: `Juror: ${j.name}`, content: form, actions: [{ label: "Cancel", value: "cancel" }, { label: "Save", value: "save", variant: "primary" }] });
  if (choice !== "save") return;
  const next = { id: j.id };
  form.querySelectorAll("[data-f]").forEach(el => { next[el.dataset.f] = el.value; });
  t.panel = t.panel.map((x, i) => (x.id === id ? MockTrial.normalizeJuror(next, i) : x));
  renderMockTrial();
};

// --- The jury deliberates -------------------------------------------------------------------------------------

window.mtStatus = function mtStatus(id, text, lean) {
  mockTrialUI.status[id] = { text, lean: lean === undefined ? (mockTrialUI.status[id] || {}).lean : lean, busy: /…$/.test(text) };
  const seat = document.querySelector(`#mockTrial .mt-seat[data-juror="${CSS.escape(id)}"]`);
  const j = mtTrial().panel.find(x => x.id === id);
  if (seat && j) seat.outerHTML = mtSeatHtml(j);
}

window.mtLean = ballot => {
  const votes = ballot.votes.filter(v => v.finding);
  if (!votes.length) return null;
  const proven = votes.filter(v => v.finding === "proven").length;
  return proven * 2 >= votes.length ? "proven" : "not_proven";
};

/**
 * The jury: the other side's closing (and ours, drafted if we left it empty), then each juror votes, then one round
 * of deliberation where each sees the others' first votes. Saves the run with its verdicts and debrief.
 */
window.mtDeliberate = async function mtDeliberate(t, { record = "", admitted = null, dismissed = null } = {}) {
  const admittedPages = t.admittedPages || null;
  mockTrialUI.running = true;
  mockTrialUI.stop = false;
  mockTrialUI.status = {};
  t.ballots = []; t.verdicts = []; t.debrief = null; t.done = false;
  t.at = new Date().toISOString();
  renderMockTrial();
  const progress = text => { const el = document.querySelector("#mockTrial .mt-progress"); if (el) el.textContent = text; };
  try {
    if (!t.closings.theirs) {
      progress(`${mtThem()} gives their closing…`);
      const r = await mtAsk(MockTrial.speechMessages(caseData, { side: "theirs", kind: "closing", record, admitted, admittedPages }), "speech", "Mock trial: their closing");
      t.closings.theirs = String((r && r.speech) || "").trim();
    }
    if (!t.closings.ours) {
      progress("Drafting our closing…");
      const r = await mtAsk(MockTrial.speechMessages(caseData, { side: "ours", kind: "closing", record, admitted, admittedPages }), "speech", "Mock trial: our closing");
      t.closings.ours = String((r && r.speech) || "").trim();
      t.oursDrafted = true;
    }
    renderMockTrial();
    t.ballots = t.panel.map(j => ({ id: j.id, name: j.name, first: null, final: null }));
    progress("The jurors weigh the evidence…");
    await mtPool(t.panel, async (j, i) => {
      mtStatus(j.id, "Reading the evidence…");
      try {
        const r = await mtAsk(MockTrial.ballotMessages(caseData, j, { closings: t.closings, record, admitted, admittedPages, dismissed }), "ballot", `Mock trial: ${j.name} votes`);
        t.ballots[i].first = MockTrial.normalizeBallot(caseData, r, dismissed);
        mtStatus(j.id, `First vote: ${t.ballots[i].first.votes.map(v => `${v.claim.replace("Count ", "C")} ${v.finding === "proven" ? "✓" : v.finding ? "✗" : "?"}`).join(" ")}`, mtLean(t.ballots[i].first));
      } catch (err) {
        mtStatus(j.id, `No vote (${err.message || "AI error"})`, null);
      }
    });
    const voted = t.ballots.filter(b => b.first);
    if (!voted.length) throw new Error("No juror could vote. Check the AI connection in AI settings.");
    if (voted.length > 1 && !mockTrialUI.stop) {
      progress("Deliberation: each juror hears the others…");
      await mtPool(t.panel, async (j, i) => {
        const b = t.ballots[i];
        if (!b.first) return;
        mtStatus(j.id, "Deliberating…");
        const others = t.ballots.filter(o => o.first && o.id !== j.id).map(o => ({ name: o.name, votes: o.first.votes }));
        try {
          const r = await mtAsk(MockTrial.ballotMessages(caseData, j, { closings: t.closings, record, admitted, admittedPages, others, dismissed }), "ballot", `Mock trial: ${j.name} deliberates`);
          b.final = MockTrial.normalizeBallot(caseData, r, dismissed);
        } catch (err) {
          b.final = b.first;
        }
        const changed = b.final.votes.some(v => { const f = b.first.votes.find(x => x.claim === v.claim); return f && f.finding && v.finding && f.finding !== v.finding; });
        mtStatus(j.id, `${changed ? "Changed vote: " : "Final: "}${b.final.votes.map(v => `${v.claim.replace("Count ", "C")} ${v.finding === "proven" ? "✓" : v.finding ? "✗" : "?"}`).join(" ")}`, mtLean(b.final));
      });
    }
    t.verdicts = MockTrial.tally(caseData, t.ballots, t.rule, dismissed);
    t.debrief = MockTrial.debrief(caseData, t.ballots, t.verdicts);
    t.done = true;
    MockTrial.save(caseData, t);
    saveCaseState();
    logAI("Mock trial", `Verdict: ${MockTrial.verdictLine(t.verdicts)}`);
  } catch (err) {
    notify(`Mock trial stopped: ${err.message || err}`, mockTrialUI.stop ? "info" : "error");
  } finally {
    mockTrialUI.running = false;
    renderMockTrial();
  }
}

window.mockTrialStop = function mockTrialStop() {
  mockTrialUI.stop = true;
  if (mockTrialUI.abort) mockTrialUI.abort.abort();
  if (window.agentPool) agentPool.stopGroup("mock-trial");
  const el = document.querySelector("#mockTrial .mt-progress");
  if (el) el.textContent = "Stopping…";
};

window.mockTrialRunStress = async function mockTrialRunStress() {
  if (mockTrialUI.running) return;
  await checkAiAvailability();
  if (!aiAvailable) { notify("No AI model is connected. Choose a provider in AI settings first.", "error"); return; }
  if (!MockTrial.claims(caseData).length) { notify("Add at least one claim (count) first, so the jury has something to decide.", "error"); return; }
  const ours = document.getElementById("mtOurClosing");
  const t = mtTrialFor("stress");
  t.closings = { ours: ours ? ours.value.trim() : t.closings.ours, theirs: "" };
  t.oursDrafted = false;
  await mtDeliberate(t);
};

window.mockTrialDraftClosing = async function mockTrialDraftClosing() {
  if (mockTrialUI.running) return;
  await checkAiAvailability();
  if (!aiAvailable) { notify("No AI model is connected. Choose a provider in AI settings first.", "error"); return; }
  const t = mtTrial();
  mockTrialUI.running = true;
  renderMockTrial();
  try {
    const r = await mtAsk(MockTrial.speechMessages(caseData, { side: "ours", kind: "closing" }), "speech", "Mock trial: draft our closing");
    t.closings.ours = String((r && r.speech) || "").trim();
  } catch (err) {
    notify(`Couldn't draft the closing: ${err.message || err}`, "error");
  } finally {
    mockTrialUI.running = false;
    renderMockTrial();
  }
};

// --- Results --------------------------------------------------------------------------------------------------

window.mtResultsHtml = function mtResultsHtml(t) {
  if (!t || !t.done) return "";
  const us = mtSide();
  const v = t.verdicts.map(x => {
    const win = MockTrial.ourWin(caseData, x);
    const word = x.directed ? "Directed verdict" : x.result === "hung" ? "Hung jury" : x.result === "proven" ? "Proven" : "Not proven";
    return `<div class="mt-verdict ${win === true ? "is-win" : win === false ? "is-loss" : "is-hung"}">
      <strong>${mtEsc(x.claim)}</strong> <span>${mtEsc(x.title)}${x.side !== us ? " (their claim)" : ""}</span>
      <span class="mt-verdict-result">${word}${x.directed ? " for the defendant, before the jury" : ` · ${x.proven} proven, ${x.notProven} not`}</span>
    </div>`;
  }).join("");
  const d = t.debrief || {};
  const list = (items, fmt) => (items && items.length ? `<ul>${items.map(fmt).join("")}</ul>` : `<p class="muted">None.</p>`);
  const jurors = t.ballots.filter(b => b.final || b.first).map(b => {
    const bal = b.final || b.first;
    return `<details class="mt-ballot"><summary><strong>${mtEsc(b.name)}</strong> ${bal.votes.map(v => `${mtEsc(v.claim)} ${v.finding === "proven" ? "proven" : v.finding ? "not proven" : "no vote"}${v.finding ? ` (${v.confidence}/5)` : ""}`).join(" · ")}</summary>
      ${bal.votes.map(v => (v.reason ? `<p><strong>${mtEsc(v.claim)}:</strong> ${mtEsc(v.reason)}</p>` : "")).join("")}
      ${bal.thoughts ? `<p class="muted">${mtEsc(bal.thoughts)}</p>` : ""}
    </details>`;
  }).join("");
  return `<section class="mt-results" aria-label="Verdict and debrief">
    <h3>Verdict</h3>
    <div class="mt-verdicts">${v}</div>
    <h3>What to strengthen</h3>
    ${d.lost && d.lost.length ? `<p><strong>Lost:</strong> ${mtEsc(d.lost.join(", "))}.${d.hung && d.hung.length ? ` <strong>Hung:</strong> ${mtEsc(d.hung.join(", "))}.` : ""}</p>` : d.hung && d.hung.length ? `<p><strong>Hung:</strong> ${mtEsc(d.hung.join(", "))}.</p>` : ""}
    <div class="mt-debrief">
      <div><h4>Weak points jurors named</h4>${list(d.weak, w => `<li>${mtEsc(w.text)}${w.n > 1 ? ` <span class="muted">(${w.n} jurors)</span>` : ""}</li>`)}</div>
      <div><h4>Gaps in the proof chart</h4>${list(d.gaps, g => `<li><strong>${mtEsc(g.claim)}:</strong> ${mtEsc(g.element)} <span class="muted">(${g.status === "none" ? "no proof" : "disputed"})</span> ${mtEsc(g.advice)}</li>`)}</div>
      <div><h4>What persuaded them</h4>${list(d.persuasive, w => `<li>${mtEsc(w.text)}${w.n > 1 ? ` <span class="muted">(${w.n} jurors)</span>` : ""}</li>`)}</div>
      <div><h4>Swing jurors</h4>${list([...(d.switched || []).map(s => ({ ...s, kind: "switched" })), ...(d.unsure || []).map(s => ({ ...s, kind: "unsure" }))], s => `<li><strong>${mtEsc(s.name)}</strong> ${s.kind === "switched" ? `changed to ${s.to === "proven" ? "proven" : "not proven"}` : "was unsure"} on ${mtEsc(s.claim)}${s.reason ? `: ${mtEsc(s.reason)}` : ""}</li>`)}</div>
    </div>
    <details class="mt-closings"><summary>Closing arguments</summary>
      <h4>${mtEsc(mtUs())}${t.oursDrafted ? " (drafted by the AI)" : ""}</h4><p>${mtEsc(t.closings.ours)}</p>
      <h4>${mtEsc(mtThem())}</h4><p>${mtEsc(t.closings.theirs)}</p>
    </details>
    <h3>Each juror</h3>
    ${jurors}
  </section>`;
}

// --- The tabs -------------------------------------------------------------------------------------------------

window.mtStressHtml = function mtStressHtml(t) {
  const busy = mockTrialUI.running ? "disabled" : "";
  const calls = MockTrial.estimateCalls({ jurors: t.panel.length, draftOurs: !t.closings.ours });
  const claims = MockTrial.claims(caseData);
  return `<div class="mt-stress">
    <p>The jury hears both sides' closing arguments, built from the case file, then votes on each claim and deliberates once. ${claims.length ? `They decide ${claims.map(c => mtEsc(c.label)).join(", ")}.` : `<strong>Add a claim (count) first.</strong>`}</p>
    <label class="mt-label" for="mtOurClosing">Your closing argument <span class="muted">(leave empty and the AI drafts one from the case file)</span></label>
    <textarea id="mtOurClosing" class="field-input" rows="7" oninput="mockTrialUI.trial.closings.ours = this.value" ${busy}>${mtEsc(t.closings.ours)}</textarea>
    <div class="mt-actions">
      <button type="button" class="btn-action" onclick="mockTrialDraftClosing()" ${busy}>Draft it for me</button>
      <button type="button" class="btn btn-primary" onclick="mockTrialRunStress()" ${busy || !claims.length ? "disabled" : ""}>Run the stress test</button>
      <span class="muted">About ${calls} AI calls.</span>
    </div>
  </div>`;
}

window.mtCourtHtml = function mtCourtHtml(t) {
  const busy = mockTrialUI.running ? "disabled" : "";
  const steps = [["opening", "Openings"], ["evidence", "Evidence"], ["closing", "Closings"], ["jury", "Jury"]];
  const at = MockTrial.PHASES.indexOf(t.phase);
  const phaseBar = `<ol class="mt-phases">${steps.map(([id, label], i) => `<li class="${i === at ? "is-current" : i < at ? "is-done" : ""}">${label}</li>`).join("")}</ol>`;
  const log = t.transcript.length ? t.transcript.map((e, i) => `<div class="mt-line mt-line-${mtEsc(e.role)} ${e.stricken ? "is-stricken" : ""}" data-line="${i}">
      <span class="mt-speaker">${mtEsc(e.speaker)}</span>
      <span class="mt-text">${mtEsc(e.text)}</span>
    </div>`).join("") : `<p class="muted">The court is in session. Start with your opening statement.</p>`;
  let controls = "";
  if (t.phase === "opening") {
    controls = `<label class="mt-label" for="mtSpeech">Your opening statement</label>
      <textarea id="mtSpeech" class="field-input" rows="4" ${busy}></textarea>
      <div class="mt-actions">
        <button type="button" class="btn btn-primary" onclick="mockTrialSpeech('opening')" ${busy}>Give opening</button>
        <button type="button" class="btn-action" onclick="mockTrialPhase('evidence')" ${busy}>Skip to the evidence</button>
      </div>`;
  } else if (t.phase === "evidence") {
    const people = MockTrial.witnesses(caseData);
    const exhibits = CaseDocs.exhibits(caseData).filter(ex => MockTrial.offerable(t, ex));
    if (!t.witness) {
      controls = `<div class="mt-row">
          <label>Call <select id="mtWitness" class="field-input" ${busy}>${people.map(p => `<option value="${mtEsc(p.id)}">${mtEsc(p.name)} (${mtEsc(p.role)})</option>`).join("") || `<option value="">Add people in People first</option>`}</select></label>
          <label>as <select id="mtWitnessSide" class="field-input" ${busy}><option value="ours">our witness</option><option value="theirs">their witness</option></select></label>
          <button type="button" class="btn btn-primary" onclick="mockTrialCall()" ${busy || !people.length ? "disabled" : ""}>Call witness</button>
        </div>
        <div class="mt-actions"><button type="button" class="btn-action" onclick="mockTrialPhase('closing')" ${busy}>Both sides rest: go to closings</button></div>`;
    } else if (t.examining === "ours") {
      controls = `<p class="mt-now">${mtEsc(t.witness.name)} is on the stand. You are conducting ${t.witnessSide === "ours" ? "direct" : "cross"}-examination${t.witnessSide === "ours" ? " (no leading questions)" : ""}.</p>
        <div class="mt-row">
          <input id="mtQuestion" class="field-input" placeholder="Your question to the witness" ${busy} onkeydown="if (event.key === 'Enter') { event.preventDefault(); mockTrialAsk(); }">
          <button type="button" class="btn btn-primary" onclick="mockTrialAsk()" ${busy}>Ask</button>
        </div>
        <div class="mt-actions">
          ${t.witnessSide === "ours" ? `<button type="button" class="btn-action" onclick="mockTrialPass()" ${busy}>Pass the witness (they cross)</button>` : ""}
          <button type="button" class="btn-action" onclick="mockTrialExcuse()" ${busy}>Excuse the witness</button>
        </div>`;
    } else {
      const last = [...t.transcript].reverse().find(e => e.role === "them");
      controls = `<p class="mt-now">${mtEsc(t.witness.name)} is on the stand. ${mtEsc(mtThem())} is conducting ${t.witnessSide === "theirs" ? "direct" : "cross"}-examination.</p>
        <div class="mt-row">
          <button type="button" class="btn btn-primary" onclick="mockTrialTheirQuestion()" ${busy}>Next question</button>
          <label>Objection <select id="mtGround" class="field-input" ${busy || !last ? "disabled" : ""}>${MockTrial.GROUNDS.map(g => `<option>${mtEsc(g)}</option>`).join("")}</select></label>
          <button type="button" class="btn-action" onclick="mockTrialObject()" ${busy || !last ? "disabled" : ""}>Object</button>
        </div>
        <div class="mt-actions">
          ${t.witnessSide === "theirs" ? `<button type="button" class="btn-action" onclick="mockTrialCross()" ${busy}>Cross-examine</button>` : ""}
          <button type="button" class="btn-action" onclick="mockTrialExcuse()" ${busy}>Excuse the witness</button>
        </div>`;
    }
    controls += exhibits.length ? `<div class="mt-row mt-offer">
        <label>Offer <select id="mtExhibit" class="field-input" ${busy}>${exhibits.map(ex => `<option value="${mtEsc(ex.id)}">${mtEsc(ex.id)}: ${mtEsc(String(ex.userDescription || ex.description || ex.name || "").slice(0, 60))}${(ex.pages || []).length > 1 ? ` (${ex.pages.length} pages)` : ""}</option>`).join("")}</select></label>
        <label>Pages <input id="mtExhibitPages" class="field-input mt-pages" placeholder="all" aria-label="Pages to offer, for example 3-7, 9 (blank for the whole exhibit)" title="For example 3-7, 9. Leave blank to offer the whole exhibit." ${busy}></label>
        <button type="button" class="btn-action" onclick="mockTrialOffer()" ${busy}>Offer into evidence</button>
      </div>` : "";
    controls += `<p class="muted">Admitted: ${t.admitted.length ? mtEsc(MockTrial.admittedLabel(t)) : "none yet"}${MockTrial.excludedLabel(t) ? ` · Excluded: ${mtEsc(MockTrial.excludedLabel(t))}` : ""}</p>`;
  } else if (t.phase === "closing") {
    controls = `<label class="mt-label" for="mtSpeech">Your closing argument</label>
      <textarea id="mtSpeech" class="field-input" rows="5" ${busy}></textarea>
      <div class="mt-actions">
        <button type="button" class="btn btn-primary" onclick="mockTrialSpeech('closing')" ${busy || t.closings.ours ? "disabled" : ""}>Give closing</button>
        <button type="button" class="btn btn-primary" onclick="mockTrialToJury()" ${busy || !t.closings.ours ? "disabled" : ""}>Send it to the jury</button>
        <span class="muted">About ${MockTrial.estimateCalls({ jurors: t.panel.length, draftOurs: false }) - 1} AI calls.</span>
      </div>`;
  } else {
    controls = t.done ? `<div class="mt-actions"><button type="button" class="btn-action" onclick="mockTrialReset()" ${busy}>New trial</button></div>` : "";
  }
  return `<div class="mt-court">
    ${phaseBar}
    <div class="mt-transcript" aria-live="polite">${log}</div>
    <div class="mt-controls">${controls}</div>
    ${t.mode === "trial" ? mtResultsHtml(t) : ""}
  </div>`;
}

window.mtPastHtml = function mtPastHtml() {
  const runs = caseData.mockTrials || [];
  if (mockTrialUI.viewing) {
    const t = runs.find(r => r.id === mockTrialUI.viewing);
    if (t) return `<div class="mt-past"><button type="button" class="btn-action" onclick="mockTrialUI.viewing = null; renderMockTrial()">← All runs</button>
      <p class="muted">${MT_MODE_NAMES[t.mode] || "Stress test"} · ${mtEsc(new Date(t.at).toLocaleString())} · ${t.panel.length} jurors, ${t.rule}</p>
      ${t.transcript.length ? `<details><summary>Transcript (${t.transcript.length} lines)</summary><pre class="mt-pre">${mtEsc(MockTrial.recordText(t))}</pre></details>` : ""}
      ${mtResultsHtml(t)}</div>`;
  }
  if (!runs.length) return `<p class="muted">No runs yet. The last ${MockTrial.KEEP} are kept with the case.</p>`;
  return `<ul class="mt-runs">${runs.map(t => `<li><button type="button" class="btn-link" onclick="mockTrialUI.viewing = '${mtEsc(t.id)}'; renderMockTrial()">${mtEsc(new Date(t.at).toLocaleString())}</button>
    ${MT_MODE_NAMES[t.mode] || "Stress test"} · ${t.panel.length} jurors · ${t.done ? mtEsc(MockTrial.verdictLine(t.verdicts)) : "not finished"}</li>`).join("")}</ul>`;
}

window.renderMockTrial = function renderMockTrial() {
  const root = document.getElementById("mockTrial");
  if (!root || root.hidden) return;
  let t = mtTrial();
  if (mockTrialUI.tab === "full") t = mtFullTrial();
  else if (t.mode === "full" && mockTrialUI.tab !== "past") t = mtTrialFor(mockTrialUI.tab === "court" ? "trial" : "stress");
  const tabs = [["stress", "Jury stress test"], ["full", "Full trial"], ["court", "Courtroom"], ["past", `Past runs${(caseData.mockTrials || []).length ? ` (${caseData.mockTrials.length})` : ""}`]];
  const body = mockTrialUI.tab === "full" ? mtFullHtml(t) : mockTrialUI.tab === "court" ? mtCourtHtml(t) : mockTrialUI.tab === "past" ? mtPastHtml() : `${mtStressHtml(t)}${t.mode === "stress" ? mtResultsHtml(t) : ""}`;
  const speech = document.getElementById("mtSpeech");
  const keep = speech ? speech.value : "";
  root.innerHTML = `<div class="mt-shell">
    <header class="mt-header">
      <h2>Mock trial</h2>
      <div class="mt-tabs" role="tablist">${tabs.map(([id, label]) => `<button type="button" role="tab" class="mt-tab ${mockTrialUI.tab === id ? "is-active" : ""}" aria-selected="${mockTrialUI.tab === id}" onclick="mockTrialSetTab('${id}')">${label}</button>`).join("")}</div>
      <button type="button" class="btn" onclick="closeMockTrial()" aria-label="Close mock trial">Close</button>
    </header>
    <p class="mt-disclaimer">${mtEsc(MockTrial.DISCLAIMER)}</p>
    ${mockTrialUI.running ? `<div class="mt-running"><span class="mt-progress" role="status">Working…</span><span class="mt-calls muted">${mtCallsText(mockTrialUI.trial)}</span><button type="button" class="btn-action" onclick="mockTrialStop()">Stop</button></div>` : ""}
    <div class="mt-body">
      ${mtJuryBoxHtml(t)}
      <main class="mt-main">${body}</main>
    </div>
  </div>`;
  const again = document.getElementById("mtSpeech");
  if (again && keep) again.value = keep;
  const log = root.querySelector(".mt-transcript");
  if (log) log.scrollTop = log.scrollHeight;
};

// --- The courtroom --------------------------------------------------------------------------------------------

window.mtSay = function mtSay(role, speaker, text, extra = {}) {
  const t = mtTrial();
  t.transcript.push({ role, speaker, text: String(text || "").trim(), ...extra });
}

window.mtCourtStep = async function mtCourtStep(fn) {
  if (mockTrialUI.running) return;
  await checkAiAvailability();
  if (!aiAvailable) { notify("No AI model is connected. Choose a provider in AI settings first.", "error"); return; }
  const t = mtTrialFor("trial");
  mockTrialUI.running = true;
  mockTrialUI.stop = false;
  renderMockTrial();
  try {
    await fn(t);
  } catch (err) {
    notify(`The court couldn't go on: ${err.message || err}`, "error");
  } finally {
    mockTrialUI.running = false;
    mtSave();
    renderMockTrial();
    document.getElementById("mtQuestion")?.focus();
  }
}

window.mockTrialPhase = function mockTrialPhase(phase) {
  const t = mtTrialFor("trial");
  t.phase = phase;
  if (phase !== "evidence") t.witness = null;
  mtSay("clerk", "The Court", phase === "evidence" ? "We'll hear the evidence. Call your first witness." : phase === "closing" ? "The evidence is closed. We'll hear closing arguments." : "The jury will now retire to deliberate.");
  mtSave();
  renderMockTrial();
};

window.mockTrialSpeech = function mockTrialSpeech(kind) {
  const text = (document.getElementById("mtSpeech") || {}).value || "";
  if (!text.trim()) { notify(`Write your ${kind} first.`, "error"); return; }
  return mtCourtStep(async t => {
    mtSay("us", mtUs(), text);
    if (kind === "closing") t.closings.ours = text.trim(); else t.openings.ours = text.trim();
    renderMockTrial();
    const r = await mtAsk(MockTrial.speechMessages(caseData, { side: "theirs", kind, record: kind === "closing" ? MockTrial.recordText(t) : "", admitted: kind === "closing" ? t.admitted : null, admittedPages: t.admittedPages }), "speech", `Mock trial: their ${kind}`);
    const speech = String((r && r.speech) || "").trim();
    mtSay("them", mtThem(), speech);
    if (kind === "closing") t.closings.theirs = speech;
    else { t.openings.theirs = speech; t.phase = "evidence"; mtSay("clerk", "The Court", "We'll hear the evidence. Call your first witness."); }
  });
};

window.mockTrialCall = function mockTrialCall() {
  const id = (document.getElementById("mtWitness") || {}).value;
  const person = MockTrial.witnesses(caseData).find(p => p.id === id);
  if (!person) return;
  const t = mtTrialFor("trial");
  t.witness = person;
  t.witnessSide = (document.getElementById("mtWitnessSide") || {}).value === "theirs" ? "theirs" : "ours";
  t.examining = t.witnessSide;
  mtSay("clerk", "The Court", `${t.witnessSide === "ours" ? mtUs().replace(" (you)", "") : mtThem()} calls ${person.name}. The witness is sworn.`);
  mtSave();
  renderMockTrial();
  if (t.examining === "ours") document.getElementById("mtQuestion")?.focus();
};

window.mockTrialAsk = function mockTrialAsk() {
  const input = document.getElementById("mtQuestion");
  const q = input ? input.value.trim() : "";
  if (!q) return;
  return mtCourtStep(async t => {
    mtSay("us", mtUs(), q);
    renderMockTrial();
    const r = await mtAsk(MockTrial.examineMessages(caseData, t, t.witness, q), "examine", "Mock trial: question");
    if (r && r.objection) {
      r.ground = MockTrial.groundOf(r.ground, r.ruling);
      mtSay("them", mtThem(), `Objection${r.ground ? `: ${r.ground}` : ""}.`);
      mtSay("judge", "The Court", `${r.sustained ? "Sustained." : "Overruled."} ${String(r.ruling || "").trim()}`.trim());
    }
    if (!(r && r.objection && r.sustained)) mtSay("witness", t.witness.name, (r && r.answer) || "I don't know.");
  });
};

window.mockTrialTheirQuestion = function mockTrialTheirQuestion() {
  return mtCourtStep(async t => {
    const r = await mtAsk(MockTrial.questionMessages(caseData, t, t.witness), "question", "Mock trial: their question");
    if (!r || r.done || !String(r.question || "").trim()) {
      mtSay("them", mtThem(), t.witnessSide === "theirs" ? "No further questions. Pass the witness." : "Nothing further.");
      if (t.witnessSide === "ours") { t.examining = "ours"; }
      return;
    }
    mtSay("them", mtThem(), r.question);
    mtSay("witness", t.witness.name, r.answer || "I don't know.");
  });
};

window.mockTrialObject = function mockTrialObject() {
  const ground = (document.getElementById("mtGround") || {}).value || "Objection";
  return mtCourtStep(async t => {
    mtSay("us", mtUs(), `Objection: ${ground}.`);
    renderMockTrial();
    const r = await mtAsk(MockTrial.objectionMessages(caseData, t, ground), "ruling", "Mock trial: objection");
    mtSay("judge", "The Court", `${r && r.granted ? "Sustained." : "Overruled."} ${String((r && r.ruling) || "").trim()}`.trim());
    if (r && r.granted) {
      // The answer to that question is struck: the jury must disregard it
      for (let i = t.transcript.length - 1; i >= 0; i--) {
        const e = t.transcript[i];
        if (e.role === "them") break;
        if (e.role === "witness") { e.stricken = true; break; }
      }
    }
  });
};

window.mockTrialOffer = function mockTrialOffer() {
  const id = (document.getElementById("mtExhibit") || {}).value;
  const ex = CaseDocs.exhibits(caseData).find(x => x.id === id);
  if (!ex) return;
  const pages = MockTrial.parsePages((document.getElementById("mtExhibitPages") || {}).value, (ex.pages || []).length);
  return mtCourtStep(async t => mtOfferExhibit(t, ex, pages, "us", mtUs(), "Mock trial: offer exhibit"));
};

/** Offers an exhibit, or some of its pages, and records the judge's ruling (shared by every mode where you offer) */
window.mtOfferExhibit = async function mtOfferExhibit(t, ex, pages, role, speaker, label) {
  const name = pages.length ? `${ex.id}, page${pages.length === 1 ? "" : "s"} ${MockTrial.pagesLabel(pages)},` : ex.id;
  mtSay(role, speaker, `We offer ${name} into evidence.`);
  renderMockTrial();
  const r = await mtAsk(MockTrial.offerMessages(caseData, t, ex, pages), "ruling", label);
  const granted = Boolean(r && r.granted);
  const named = MockTrial.recordOffer(t, { exhibit: ex.id, pages, admitted: granted }, (ex.pages || []).length);
  mtSay("judge", "The Court", `${named} ${granted ? "is admitted" : "is not admitted"}. ${String((r && r.ruling) || "").trim()}`.trim());
};

window.mockTrialPass = function mockTrialPass() {
  const t = mtTrial();
  t.examining = "theirs";
  mtSay("us", mtUs(), "No further questions. Pass the witness.");
  mtSave();
  renderMockTrial();
};

window.mockTrialCross = function mockTrialCross() {
  const t = mtTrial();
  t.examining = "ours";
  mtSay("clerk", "The Court", "Cross-examination.");
  mtSave();
  renderMockTrial();
};

window.mockTrialExcuse = function mockTrialExcuse() {
  const t = mtTrial();
  if (t.witness) mtSay("clerk", "The Court", `${t.witness.name} is excused.`);
  t.witness = null;
  mtSave();
  renderMockTrial();
};

window.mockTrialToJury = async function mockTrialToJury() {
  if (mockTrialUI.running) return;
  await checkAiAvailability();
  if (!aiAvailable) { notify("No AI model is connected. Choose a provider in AI settings first.", "error"); return; }
  const t = mtTrialFor("trial");
  t.phase = "jury";
  mtSay("clerk", "The Court", "The jury will now retire to deliberate.");
  t.oursDrafted = false;
  await mtDeliberate(t, { record: MockTrial.recordText(t), admitted: t.admitted });
};

window.mockTrialReset = function mockTrialReset() {
  const t = mtTrial();
  mockTrialUI.trial = MockTrial.newTrial(caseData, { panel: t.panel, rule: t.rule });
  mockTrialUI.status = {};
  renderMockTrial();
};
