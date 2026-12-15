// Function Module: "You argue your side" in the mock trial's Full trial. The run (open-mock-trial-full.js) stops at
// each of your turns with t.full.turn set; this file draws the turn and handles it, then the run carries on:
//   strikes   pick up to two jurors to strike, with a reason
//   speech    give your opening or closing
//   ask       question your witness (direct) or theirs (cross), offer exhibits, then pass or finish
//   their     they question a witness one question at a time; you object when you should
//   directed  (as the defense) move for a directed verdict, or don't

/** Runs one action of your turn: no other AI work at the same time, errors shown, the trial saved */
window.mtYouStep = async function mtYouStep(fn) {
  if (mockTrialUI.running) return;
  await checkAiAvailability();
  if (!aiAvailable) { notify("No AI model is connected. Choose a provider in AI settings first.", "error"); return; }
  const t = mtFullTrial();
  mockTrialUI.running = true;
  mockTrialUI.stop = false;
  renderMockTrial();
  let resume = false;
  try {
    resume = (await fn(t)) === true;
  } catch (err) {
    notify(`The court couldn't go on: ${err.message || err}`, "error");
  } finally {
    mockTrialUI.running = false;
    mtSave();
    renderMockTrial();
    document.getElementById("mtYouQuestion")?.focus();
  }
  if (resume) await mockTrialFullRun();
};

/** Your turn is over: the run carries on from where it stopped */
window.mtYouFinish = function mtYouFinish(t) {
  const turn = t.full.turn;
  if (turn && turn.key && !t.full.doneSteps.includes(turn.key)) t.full.doneSteps.push(turn.key);
  t.full.turn = null;
  mtSave();
  return mockTrialFullRun();
};

window.mockTrialYouStrike = function mockTrialYouStrike() {
  const t = mtFullTrial();
  const boxes = [...document.querySelectorAll("#mockTrial input[name=mtStrike]:checked")];
  if (boxes.length > MockTrial.STRIKES) { notify(`You can strike up to ${MockTrial.STRIKES}.`, "error"); return; }
  t.full.picks[mtSide()] = boxes.map(b => {
    const j = t.panel.find(x => x.id === b.value);
    const reason = (document.getElementById(`mtStrikeWhy-${b.value}`) || {}).value || "";
    return { juror: j ? j.name : "", reason: reason.trim() || "Strike." };
  });
  return mtYouFinish(t);
};

window.mockTrialYouSpeech = function mockTrialYouSpeech() {
  const t = mtFullTrial();
  const text = ((document.getElementById("mtYouSpeech") || {}).value || "").trim();
  if (!text) { notify("Write what you'll say first.", "error"); return; }
  t.full.ours[t.full.turn.speech] = text;
  return mtYouFinish(t);
};

window.mockTrialYouAsk = function mockTrialYouAsk() {
  const q = ((document.getElementById("mtYouQuestion") || {}).value || "").trim();
  if (!q) return;
  return mtYouStep(async t => {
    mtSay("us", mtUs(), q);
    renderMockTrial();
    const r = await mtAsk(MockTrial.examineMessages(caseData, t, t.witness, q), "examine", "Mock trial: your question");
    if (r) { r.objection = MockTrial.yes(r.objection); r.sustained = r.objection && MockTrial.sustainedBy(r.sustained, r.ruling); }
    if (r && r.objection) {
      r.ground = MockTrial.groundOf(r.ground, r.ruling);
      mtSay("them", mtThem(), `Objection${r.ground ? `: ${r.ground}` : ""}.`);
      const ruling = String(r.ruling || "").trim();
      mtSay("judge", "The Court", /^(sustained|overruled)\b/i.test(ruling) ? ruling : `${r.sustained ? "Sustained." : "Overruled."} ${ruling}`.trim());
    }
    if (!(r && r.objection && r.sustained)) mtSay("witness", t.witness.name, (r && r.answer) || "I don't know.");
    t.full.turn.asked = (t.full.turn.asked || 0) + 1;
  });
};

window.mockTrialYouOffer = function mockTrialYouOffer() {
  const id = (document.getElementById("mtYouExhibit") || {}).value;
  const ex = CaseDocs.exhibits(caseData).find(x => x.id === id);
  if (!ex) return;
  const pages = MockTrial.parsePages((document.getElementById("mtYouExhibitPages") || {}).value, (ex.pages || []).length);
  return mtYouStep(async t => mtOfferExhibit(t, ex, pages, "us", mtUs(), "Mock trial: offer exhibit"));
};

/** You're done questioning this witness */
window.mockTrialYouDone = function mockTrialYouDone() {
  const t = mtFullTrial();
  mtSay("us", mtUs(), t.full.turn.direct ? "No further questions. Pass the witness." : "Nothing further.");
  return mtYouFinish(t);
};

/** Their next question to the witness; when they have no more, the run carries on */
window.mockTrialYouNext = function mockTrialYouNext() {
  return mtYouStep(async t => {
    const turn = t.full.turn;
    const r = await mtAsk(MockTrial.questionMessages(caseData, t, t.witness), "question", "Mock trial: their question");
    if (!r || r.done || !String(r.question || "").trim() || (turn.asked || 0) >= 12) {
      mtSay("them", mtThem(), turn.direct ? "No further questions. Pass the witness." : "Nothing further.");
      if (turn.key && !t.full.doneSteps.includes(turn.key)) t.full.doneSteps.push(turn.key);
      t.full.turn = null;
      return true;
    }
    mtSay("them", mtThem(), r.question);
    mtSay("witness", t.witness.name, r.answer || "I don't know.");
    turn.asked = (turn.asked || 0) + 1;
  });
};

window.mockTrialYouObject = function mockTrialYouObject() {
  const ground = (document.getElementById("mtYouGround") || {}).value || "Objection";
  return mtYouStep(async t => {
    mtSay("us", mtUs(), `Objection: ${ground}.`);
    renderMockTrial();
    const r = await mtAsk(MockTrial.objectionMessages(caseData, t, ground), "ruling", "Mock trial: your objection");
    const ruling = String((r && r.ruling) || "").trim();
    if (r) r.granted = MockTrial.sustainedBy(r.granted, ruling);
    mtSay("judge", "The Court", /^(sustained|overruled)\b/i.test(ruling) ? ruling : `${r && r.granted ? "Sustained." : "Overruled."} ${ruling}`.trim());
    if (r && r.granted) {
      // The answer to that question is struck: the jury must disregard it
      for (let i = t.transcript.length - 1; i >= 0; i--) {
        const e = t.transcript[i];
        if (e.role === "them" && !/^Objection/.test(e.text)) break;
        if (e.role === "witness") { e.stricken = true; break; }
      }
    }
  });
};

/** As the defense, after the plaintiff rests: move for a directed verdict (with your argument), or don't */
window.mockTrialYouDirected = function mockTrialYouDirected(move) {
  const t = mtFullTrial();
  const why = ((document.getElementById("mtYouDirected") || {}).value || "").trim();
  if (move) {
    if (!why) { notify("Say why: which element has no evidence.", "error"); return; }
    mtSay("us", mtUs(), `The defense moves for a directed verdict. ${why}`);
  } else mtSay("us", mtUs(), "The defense has no motion, Your Honor.");
  t.full.directedChoice = move ? "move" : "none";
  return mtYouFinish(t);
};

// --- Drawing your turn -------------------------------------------------------------------------------------------

window.mtYouTurnHtml = function mtYouTurnHtml(t) {
  const turn = t.full.turn;
  const busy = mockTrialUI.running ? "disabled" : "";
  if (!turn) return "";
  if (turn.kind === "strikes") {
    const rows = t.panel.map(j => `<li class="mt-strike-row">
        <label class="mt-check"><input type="checkbox" name="mtStrike" value="${mtEsc(j.id)}" ${busy}> <span><strong>${mtEsc(j.name)}</strong>, ${mtEsc(j.age)}, ${mtEsc(j.occupation || "")}</span></label>
        <input id="mtStrikeWhy-${mtEsc(j.id)}" class="field-input" placeholder="Why (life experience or attitudes, never race, sex, religion or national origin)" aria-label="Why strike ${mtEsc(j.name)}" ${busy}>
      </li>`).join("");
    return `<div class="mt-turn"><h3>Your turn: jury selection</h3>
      <p>Strike up to ${MockTrial.STRIKES} jurors you think would be least fair to your client. The first ${t.full.size} left are seated. The jury pool is on the left, with each person's attitudes.</p>
      <ul class="mt-strikes">${rows}</ul>
      <div class="mt-actions"><button type="button" class="btn btn-primary" onclick="mockTrialYouStrike()" ${busy}>Make my strikes</button></div></div>`;
  }
  if (turn.kind === "speech") {
    const opening = turn.speech === "opening";
    return `<div class="mt-turn"><h3>Your turn: ${opening ? "opening statement" : "closing argument"}</h3>
      <p class="muted">${opening ? "Tell the jury what the evidence will show. Don't argue yet." : "Argue from what came in: the testimony and the admitted exhibits."}</p>
      <label class="mt-label" for="mtYouSpeech">${opening ? "Your opening statement" : "Your closing argument"}</label>
      <textarea id="mtYouSpeech" class="field-input" rows="6" ${busy}></textarea>
      <div class="mt-actions"><button type="button" class="btn btn-primary" onclick="mockTrialYouSpeech()" ${busy}>${opening ? "Give opening" : "Give closing"}</button></div></div>`;
  }
  if (turn.kind === "ask") {
    const exhibits = CaseDocs.exhibits(caseData).filter(ex => MockTrial.offerable(t, ex));
    return `<div class="mt-turn"><h3>Your turn: ${turn.direct ? "direct" : "cross"}-examination of ${mtEsc(t.witness ? t.witness.name : "the witness")}</h3>
      <p class="muted">${turn.direct ? "Your witness: open questions (who, what, when, why), no leading. Lay the foundation before you offer an exhibit." : "Their witness: short leading questions, one fact each. Don't ask a question you don't know the answer to."}</p>
      <div class="mt-row">
        <input id="mtYouQuestion" class="field-input" placeholder="Your question to the witness" aria-label="Your question to the witness" ${busy} onkeydown="if (event.key === 'Enter') { event.preventDefault(); mockTrialYouAsk(); }">
        <button type="button" class="btn btn-primary" onclick="mockTrialYouAsk()" ${busy}>Ask</button>
      </div>
      ${exhibits.length ? `<div class="mt-row mt-offer">
        <label>Offer <select id="mtYouExhibit" class="field-input" ${busy}>${exhibits.map(ex => `<option value="${mtEsc(ex.id)}">${mtEsc(ex.id)}: ${mtEsc(String(ex.userDescription || ex.description || ex.name || "").slice(0, 60))}${(ex.pages || []).length > 1 ? ` (${ex.pages.length} pages)` : ""}</option>`).join("")}</select></label>
        <label>Pages <input id="mtYouExhibitPages" class="field-input mt-pages" placeholder="all" aria-label="Pages to offer, for example 3-7, 9 (blank for the whole exhibit)" title="For example 3-7, 9. Leave blank to offer the whole exhibit." ${busy}></label>
        <button type="button" class="btn-action" onclick="mockTrialYouOffer()" ${busy}>Offer into evidence</button>
      </div>` : ""}
      <div class="mt-actions"><button type="button" class="btn-action" onclick="mockTrialYouDone()" ${busy}>${turn.direct ? "Pass the witness" : "Nothing further"}</button></div></div>`;
  }
  if (turn.kind === "their") {
    const last = t.transcript[t.transcript.length - 1];
    const canObject = last && last.role === "witness" && !last.stricken;
    return `<div class="mt-turn"><h3>${mtEsc(mtThem())}: ${turn.direct ? "direct" : "cross"}-examination of ${mtEsc(t.witness ? t.witness.name : "the witness")}</h3>
      <p class="muted">Listen for a question you should object to: ${turn.direct ? "leading their own witness, " : ""}hearsay, speculation, assumes facts not in evidence, argumentative. Object right after it; if sustained, the answer is struck.</p>
      <div class="mt-row">
        <button type="button" class="btn btn-primary" onclick="mockTrialYouNext()" ${busy}>Next question</button>
        <label>Objection <select id="mtYouGround" class="field-input" ${busy || !canObject ? "disabled" : ""}>${MockTrial.GROUNDS.map(g => `<option>${mtEsc(g)}</option>`).join("")}</select></label>
        <button type="button" class="btn-action" onclick="mockTrialYouObject()" ${busy || !canObject ? "disabled" : ""}>Object</button>
      </div></div>`;
  }
  if (turn.kind === "directed") {
    return `<div class="mt-turn"><h3>Your turn: the plaintiff has rested</h3>
      <p class="muted">If the plaintiff offered no evidence at all on an element of a claim, move for a directed verdict on it and the judge can take it from the jury.</p>
      <label class="mt-label" for="mtYouDirected">Your argument</label>
      <textarea id="mtYouDirected" class="field-input" rows="3" placeholder="For example: there is no evidence of the amount of damages on Count 3." ${busy}></textarea>
      <div class="mt-actions">
        <button type="button" class="btn btn-primary" onclick="mockTrialYouDirected(true)" ${busy}>Move for directed verdict</button>
        <button type="button" class="btn-action" onclick="mockTrialYouDirected(false)" ${busy}>No motion</button>
      </div></div>`;
  }
  return "";
};
