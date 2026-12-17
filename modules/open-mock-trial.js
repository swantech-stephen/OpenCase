// Function Module: the mock trial (issue #247). A full-screen courtroom over the workspace: the jury box on the
// left, and on the right the full trial (open-mock-trial-full.js) or past runs. The prompts, schemas,
// tally and debrief are in mock-trial.js; this file runs the AI calls and draws the room.

window.MT_MODE_NAMES = { stress: "Stress test", trial: "Courtroom", full: "Full trial" };
window.mtEsc = v => esc(v == null ? "" : String(v));
window.mtSide = () => MockTrial.ourSide(caseData);
window.mtWord = side => (side === "DEFENDANT" ? "Defendant" : "Plaintiff");
// A full trial names who argues each side (a made-up lawyer, or our party pro se); older runs say "Counsel for the …"
const mtNamed = () => { const t = mockTrialUI.trial; return t && t.full ? t : null; };
window.mtUs = () => (mtNamed() ? `${MockTrial.advocate(caseData, mtNamed(), mtSide()).label} (you)` : `Counsel for the ${mtWord(mtSide())} (you)`);
window.mtThem = () => (mtNamed() ? MockTrial.advocate(caseData, mtNamed(), MockTrial.otherSide(mtSide())).label : `Counsel for the ${mtWord(MockTrial.otherSide(mtSide()))}`);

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
  // Every request is sized to the model's loaded context: a thorough trial's case file and testimony can be far
  // bigger than a self-hosted model holds, and an overflow cuts the reply off mid-JSON
  let budget = 0;
  try { const tokens = window.modelContextTokens ? await modelContextTokens() : 0; budget = tokens ? AgentContext.budget(tokens) : 0; } catch { budget = 0; }
  const label = /^Mock trial/i.test(title || "") ? title : `Mock trial — ${title || ""}`;
  const send = msgs => streamFetchJSON({ model: MODEL_NAME, messages: msgs, temperature: 0.5, response_format: MockTrial.SCHEMAS[format] }, label, { signal: mockTrialUI.abort.signal });
  try {
    return await send(MockTrial.fitMessages(messages, budget));
  } catch (err) {
    if (AiRetry.isStop(err)) throw new Error("Stopped.");
    // The reply ran out of room or the model said the request was too long: once more, at half the size
    const size = messages.reduce((n, m) => n + String(m.content || "").length, 0);
    if (mockTrialUI.stop || !(AgentContext.isOverflow(err) || /valid JSON/i.test(err.message || "")) || size < 8000) throw err;
    try {
      return await send(MockTrial.fitMessages(messages, Math.floor(Math.min(budget || size, size) / 2)));
    } catch (again) {
      if (AiRetry.isStop(again)) throw new Error("Stopped.");
      throw again;
    }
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
  return mtFullTrial();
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
      if (ev.key !== "Escape" || root.hidden || ev.defaultPrevented || document.querySelector("dialog[open]") || CASE_WINDOW) return;
      closeMockTrial();
    });
  }
  mockTrialUI.tab = tab === "past" ? "past" : "full";
  root.hidden = false;
  document.body.classList.add("mock-trial-open");
  renderMockTrial();
  root.querySelector(".mt-tab.is-active")?.focus();
};

/** A trial has started here and isn't finished: it lives in this window until then */
window.mtInProgress = function mtInProgress() {
  const t = mockTrialUI.trial;
  return Boolean(mockTrialUI.running || (t && t.full && !t.done && (t.full.stage > 0 || (t.transcript || []).length)));
};

window.closeMockTrial = function closeMockTrial() {
  if (window.closeCaseWindow && !mockTrialUI.running && closeCaseWindow()) return;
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
 * One juror's ballot, made to fit the model: the request is sized to the model's context (the whole record of a
 * thorough trial can be bigger than a small model's context, which cuts its reply off mid-JSON). If the reply
 * still fails, the juror votes on a few claims at a time with a smaller request, and the parts are put together.
 */
window.mtJurorBallot = async function mtJurorBallot(j, opts, title) {
  // Count by count: each claim in its own request, so the juror weighs it on its own elements and evidence instead
  // of deciding for one side and voting every claim the same way
  const labels = MockTrial.claims(caseData, opts.dismissed || null).map(c => c.label);
  if (opts.byClaim && !opts.only && labels.length > 1) {
    const parts = [];
    let lastErr = null;
    for (const label of labels) {
      if (mockTrialUI.stop) throw new Error("Stopped.");
      mtStatus(j.id, `Deciding ${label}…`);
      try {
        parts.push(await mtJurorBallot(j, { ...opts, only: [label] }, `${title} (${label})`));
      } catch (err) {
        if (mockTrialUI.stop || /^Stopped/.test(err.message || "")) throw err;
        lastErr = err;
      }
    }
    const merged = MockTrial.mergeBallots(parts);
    const all = MockTrial.normalizeBallot(caseData, { votes: [] }, opts.dismissed || null).votes.map(v => merged.votes.find(x => x.claim === v.claim && x.finding) || v);
    if (!all.some(v => v.finding)) throw lastErr || new Error("No vote.");
    return { ...merged, votes: all };
  }
  let tokens = 0;
  try { tokens = window.modelContextTokens ? await modelContextTokens() : 0; } catch { tokens = 0; }
  const budget = tokens ? AgentContext.budget(tokens) : 0;
  const dismissed = opts.dismissed || null;
  const looked = await mtJurorLooksUp(j, opts, title, budget);
  if (looked) return looked;
  try {
    const r = await mtAsk(MockTrial.ballotMessages(caseData, j, { ...opts, budget }), "ballot", title);
    return MockTrial.normalizeBallot(caseData, r, dismissed, opts.only || null);
  } catch (err) {
    if (mockTrialUI.stop || /^Stopped/.test(err.message || "") || opts.only) throw err;
    const groups = MockTrial.claimGroups(caseData, dismissed, 3);
    const smaller = Math.floor((budget || 60000) * 0.6);
    const parts = [];
    for (const only of groups) {
      if (mockTrialUI.stop) throw new Error("Stopped.");
      try {
        const r = await mtAsk(MockTrial.ballotMessages(caseData, j, { ...opts, budget: smaller, only }), "ballot", `${title} (${only.join(", ")})`);
        parts.push(MockTrial.normalizeBallot(caseData, r, dismissed, only));
      } catch (e) {
        if (mockTrialUI.stop || /^Stopped/.test(e.message || "")) throw e;
      }
    }
    const merged = MockTrial.mergeBallots(parts);
    // Every claim is listed, voted or not; a juror with no vote at all failed
    const all = MockTrial.normalizeBallot(caseData, { votes: [] }, dismissed).votes.map(v => merged.votes.find(x => x.claim === v.claim) || v);
    if (!all.some(v => v.finding)) throw err;
    return { ...merged, votes: all };
  }
};

/**
 * The juror votes after looking things up in the jury room (MockTrial.jurorTools: search the testimony, read it
 * back, read an admitted exhibit). The request leaves room for what it reads. Resolves with the ballot, or null
 * when lookups are off, there's nothing to look up, or the model can't use tools (the caller then votes without).
 */
window.mtJurorLooksUp = async function mtJurorLooksUp(j, opts, title, budget) {
  const t = mockTrialUI.trial;
  if (!opts.lookups || !t || !(t.transcript || []).length) return null;
  const room = MockTrial.jurorTools(caseData, t);
  const msgs = MockTrial.ballotMessages(caseData, j, { ...opts, budget: budget ? Math.floor(budget * 0.55) : 0 });
  const schema = MockTrial.SCHEMAS.ballot.json_schema.schema;
  const cloud = !!(window.cloudProviderConfigured && window.cloudProviderConfigured());
  try {
    const out = await DocBrowser.browse({
      caseData, documents: false, nativeTools: !cloud, maxSteps: 6,
      system: `${msgs[0].content.replace(/ Reply as JSON\.$/, "")} Before you vote, check anything you're unsure of: search the testimony, have it read back, or read an admitted exhibit. What you were given may leave out the middle of the trial; the tools have all of it.`,
      user: msgs[1].content,
      answer: { name: "cast_vote", description: "Cast your vote on the claims.", schema },
      extraTools: room.tools, runExtra: room.run, describeExtra: room.describe,
      onStep: text => mtStatus(j.id, `${text[0].toUpperCase()}${text.slice(1)}…`),
      stopped: () => mockTrialUI.stop,
      call: (messages, tools) => {
        if (mockTrialUI.stop) throw new Error("Stopped.");
        if (!mockTrialUI.abort || mockTrialUI.abort.signal.aborted) mockTrialUI.abort = new AbortController();
        t.calls = (t.calls || 0) + 1;
        const el = document.querySelector("#mockTrial .mt-calls");
        if (el) el.textContent = mtCallsText(t);
        return aiToolCall(messages, tools, { signal: mockTrialUI.abort.signal });
      }
    });
    if (!out.answer || !Array.isArray(out.answer.votes)) return null;
    const ballot = MockTrial.normalizeBallot(caseData, out.answer, opts.dismissed || null, opts.only || null);
    if (!ballot.votes.some(v => v.finding)) return null;
    ballot.looked = out.steps;
    return ballot;
  } catch (err) {
    if (mockTrialUI.stop || AiRetry.isStop(err) || /^Stopped/.test(err.message || "")) throw new Error("Stopped.");
    return null;
  }
};

/**
 * The jury: the other side's closing (and ours, drafted if we left it empty), then each juror votes, then one round
 * of deliberation where each sees the others' first votes. Saves the run with its verdicts and debrief.
 */
window.mtDeliberate = async function mtDeliberate(t, { record = "", admitted = null, dismissed = null, lookups = false, byClaim = false } = {}) {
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
        t.ballots[i].first = await mtJurorBallot(j, { closings: t.closings, record, admitted, admittedPages, dismissed, lookups, byClaim }, `Mock trial: ${j.name} votes`);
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
          b.final = await mtJurorBallot(j, { closings: t.closings, record, admitted, admittedPages, others, dismissed, lookups, byClaim }, `Mock trial: ${j.name} deliberates`);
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
  if (mockTrialUI.tab !== "past") mockTrialUI.tab = "full";
  const t = mtFullTrial();
  const tabs = [["full", "Full trial"], ["past", `Past runs${(caseData.mockTrials || []).length ? ` (${caseData.mockTrials.length})` : ""}`]];
  const body = mockTrialUI.tab === "past" ? mtPastHtml() : mtFullHtml(t);
  const speech = document.getElementById("mtSpeech");
  const keep = speech ? speech.value : "";
  root.innerHTML = `<div class="mt-shell">
    <header class="mt-header">
      <h2>Mock trial</h2>
      <div class="mt-tabs" role="tablist">${tabs.map(([id, label]) => `<button type="button" role="tab" class="mt-tab ${mockTrialUI.tab === id ? "is-active" : ""}" aria-selected="${mockTrialUI.tab === id}" onclick="mockTrialSetTab('${id}')">${label}</button>`).join("")}</div>
      ${popOutButtonHtml("mock-trial", { disabled: mtInProgress(), why: "A trial is under way in this window: finish it or start over before moving it to its own window" })}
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

// --- The record --------------------------------------------------------------------------------------------

window.mtSay = function mtSay(role, speaker, text, extra = {}) {
  const t = mtTrial();
  t.transcript.push({ role, speaker, text: String(text || "").trim(), ...extra });
}

window.mtOfferExhibit = async function mtOfferExhibit(t, ex, pages, role, speaker, label) {
  const name = pages.length ? `${ex.id}, page${pages.length === 1 ? "" : "s"} ${MockTrial.pagesLabel(pages)},` : ex.id;
  mtSay(role, speaker, `We offer ${name} into evidence.`);
  renderMockTrial();
  const r = await mtAsk(MockTrial.offerMessages(caseData, t, ex, pages), "ruling", label);
  const granted = !!r && MockTrial.sustainedBy(r.granted, r.ruling);
  const named = MockTrial.recordOffer(t, { exhibit: ex.id, pages, admitted: granted }, (ex.pages || []).length);
  mtSay("judge", "The Court", `${named} ${granted ? "is admitted" : "is not admitted"}. ${String((r && r.ruling) || "").trim()}`.trim());
};

