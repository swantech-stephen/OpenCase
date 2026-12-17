// Function Module: the mock trial's Full trial tab. Runs a whole trial in order, the AI playing both sides:
// jury selection, preliminary instructions, openings, the plaintiff's case (direct and cross of each witness, exhibits
// offered through them), the motion for directed verdict, the defendant's case, closings, the charge, deliberation
// and the verdict. You can write your own side's opening and closing, and pause after each stage. With "You argue
// your side" the run stops at each of your turns (open-mock-trial-you.js handles them) and carries on after.
// The prompts and schemas are in mock-trial.js; the jury box, deliberation and results are in open-mock-trial.js.

/** The current run as a full trial: a new one (same verdict rule, same number of seats) if the current run is another kind */
window.mtFullTrial = function mtFullTrial() {
  const t = mockTrialUI.trial;
  if (t && t.mode === "full" && t.full) return t;
  const seats = t && t.panel && t.panel.length ? Math.min(12, t.panel.length) : 6;
  const next = MockTrial.newFullTrial(caseData, { size: [6, 8, 12].includes(seats) ? seats : 6, rule: t ? t.rule : "unanimous" });
  next.panel = next.full.venire.map((j, i) => MockTrial.normalizeJuror({ ...j, id: `j${i + 1}` }, i));
  mockTrialUI.trial = next;
  mockTrialUI.status = {};
  return next;
}

const mtSideWord = side => (side === "DEFENDANT" ? "Defendant" : "Plaintiff");
const mtCounsel = side => `${MockTrial.advocate(caseData, mtFullTrial(), side).label}${side === mtSide() && mtFullTrial().full.you ? " (you)" : ""}`;
const mtWe = side => MockTrial.advocate(caseData, mtFullTrial(), side).we;
const mtRoleOf = side => (side === mtSide() ? "us" : "them");
const mtSpeechSide = side => (side === mtSide() ? "ours" : "theirs");

/** Thrown to stop the run at one of your turns; the turn is in t.full.turn */
window.MT_YOUR_TURN = { yourTurn: true };
window.mtFullWait = function mtFullWait(t, turn) { t.full.turn = turn; throw MT_YOUR_TURN; };
/** Runs `fn` once per trial: a stage that stops for your turn and runs again later doesn't repeat itself */
window.mtFullOnce = function mtFullOnce(t, key, fn) {
  if (!t.full.doneSteps) t.full.doneSteps = [];
  if (t.full.doneSteps.includes(key)) return;
  t.full.doneSteps.push(key);
  fn();
};

window.mtFullProgress = function mtFullProgress(text) {
  const el = document.querySelector("#mockTrial .mt-progress");
  if (el) el.textContent = text;
}

// --- The stages -------------------------------------------------------------------------------------------------

window.mtFullVoirDire = async function mtFullVoirDire(t) {
  const f = t.full;
  mtFullOnce(t, "voir:call", () => mtSay("judge", "The Court", `The court calls ${t.panel.length} prospective jurors. Each side may strike up to ${MockTrial.STRIKES}.`));
  mtFullProgress("Jury selection: each side picks its strikes…");
  const pool = t.panel.slice();
  const picks = f.picks || (f.picks = {});
  const ai = ["PLAINTIFF", "DEFENDANT"].filter(side => !picks[side] && !(f.you && side === mtSide()));
  await Promise.all(ai.map(async side => {
    try {
      const r = await mtAsk(MockTrial.strikeMessages(caseData, side, pool, f.size, t), "strikes", `Mock trial: ${mtSideWord(side).toLowerCase()}'s strikes`);
      picks[side] = (r && r.strikes) || [];
    } catch (err) {
      if (mockTrialUI.stop) throw err;
      picks[side] = [];
    }
  }));
  mtSave();
  if (f.you && !picks[mtSide()]) mtFullWait(t, { kind: "strikes" });
  const { panel, struck } = MockTrial.applyStrikes(pool, picks, f.size);
  f.struck = struck;
  ["PLAINTIFF", "DEFENDANT"].forEach(side => {
    const mine = struck.filter(s => s.side === side);
    mtSay(mtRoleOf(side), mtCounsel(side), mine.length ? mine.map(s => `${mtWe(side)} strike ${s.name}: ${s.reason}`).join(" ") : "No strikes, Your Honor.");
  });
  t.panel = panel.map((j, i) => MockTrial.normalizeJuror({ ...j, id: `j${i + 1}` }, i));
  mockTrialUI.status = {};
  mtSay("judge", "The Court", `The jury is seated: ${t.panel.map(j => j.name).join(", ")}. Please rise and be sworn.`);
}

window.mtFullPreliminary = function mtFullPreliminary(t) {
  mtSay("judge", "The Court", `Members of the jury, you will hear opening statements, then the evidence: testimony and the exhibits I admit. What the lawyers say is not evidence. ${MockTrial.instructions(caseData).split("\n")[0]} At the end I will instruct you on the law, and you will decide ${MockTrial.claims(caseData).map(c => c.label).join(", ")}.`);
}

window.mtFullSpeech = async function mtFullSpeech(t, kind) {
  for (const side of ["PLAINTIFF", "DEFENDANT"]) {
    if (mockTrialUI.stop) throw new Error("Stopped.");
    const key = `${kind}:${side}`;
    if ((t.full.doneSteps || []).includes(key)) continue;
    const own = side === mtSide() ? String(t.full.ours[kind] || "").trim() : "";
    if (side === mtSide() && t.full.you && !own) mtFullWait(t, { kind: "speech", speech: kind });
    let text = own;
    if (!text) {
      mtFullProgress(`${mtCounsel(side)}: ${kind === "opening" ? "opening statement" : "closing argument"}…`);
      const r = await mtAsk(MockTrial.speechMessages(caseData, { trial: t, side: mtSpeechSide(side), kind, record: kind === "closing" ? MockTrial.recordText(t) : "", admitted: kind === "closing" ? t.admitted : null, admittedPages: t.admittedPages, thorough: t.full.thorough !== false }), "speech", `Mock trial: ${mtSideWord(side).toLowerCase()}'s ${kind}`);
      text = String((r && r.speech) || "").trim();
    }
    mtSay(mtRoleOf(side), mtCounsel(side), text, own ? {} : { drafted: side === mtSide() });
    if (kind === "closing") {
      t.closings[mtSpeechSide(side)] = text;
      if (side === mtSide()) t.oursDrafted = !own;
    } else t.openings[mtSpeechSide(side)] = text;
    mtFullOnce(t, key, () => {});
    mtSave();
    renderMockTrial();
  }
}

window.mtFullExamine = async function mtFullExamine(t, person, by, calledBy, stage = "") {
  const step = stage || (by === calledBy ? "direct" : "cross");
  const direct = step === "direct";
  const own = step === "direct" || step === "redirect";
  const other = by === "PLAINTIFF" ? "DEFENDANT" : "PLAINTIFF";
  const thorough = t.full.thorough !== false;
  const key = `${calledBy}:${person.id}:${step}`;
  // A thorough examination runs in rounds; where it stands is saved, so Stop and Resume carry on mid-examination
  let exam = t.full.exam && t.full.exam.key === key ? t.full.exam : null;
  if (!exam) {
    if (step === "cross") mtSay("judge", "The Court", "Cross-examination.");
    if (step === "redirect") mtSay("judge", "The Court", "Any redirect?");
    if (step === "recross") mtSay("judge", "The Court", "Any recross?");
    exam = t.full.exam = { key, from: t.transcript.length, round: 0, asked: [] };
  }
  t.witness = person;
  t.witnessSide = mtSpeechSide(calledBy);
  const label = `${person.name}: ${step} by the ${mtSideWord(by).toLowerCase()}`;
  const maxRounds = thorough ? MockTrial.MAX_ROUNDS : 1;
  while (exam.round < maxRounds) {
    if (mockTrialUI.stop) throw new Error("Stopped.");
    exam.round++;
    mtFullProgress(`${label}${thorough ? `, round ${exam.round}` : ""}…`);
    const exhibits = CaseDocs.exhibits(caseData).filter(ex => MockTrial.offerable(t, ex));
    const r = await mtAsk(MockTrial.examinationMessages(caseData, t, person, { by, calledBy, exhibits, stage: step, thorough, round: exam.round, from: exam.from }), "examination", `Mock trial: ${step} of ${person.name}${thorough ? ` (round ${exam.round})` : ""}`);
    const counts = Object.fromEntries(exhibits.map(e => [e.id, (e.pages || []).length]));
    const ex = MockTrial.normalizeExamination(r, exhibits.map(e => e.id), counts);
    if (!direct) ex.offers = [];   // exhibits are offered through a witness on direct
    if (MockTrial.repeatsOnly(ex.exchanges, exam.asked)) break;   // only questions already asked: it has run dry
    ex.exchanges.forEach(e => {
      exam.asked.push(e.question);
      mtSay(mtRoleOf(by), mtCounsel(by), e.question);
      if (e.objected) {
        mtSay(mtRoleOf(other), mtCounsel(other), `Objection${e.objection ? `: ${e.objection}` : ""}.`);
        const said = /^\s*(sustained|overruled)\b/i.test(e.ruling) ? "" : `${e.sustained ? "Sustained." : "Overruled."} `;
        mtSay("judge", "The Court", `${said}${e.ruling}`.trim() || (e.sustained ? "Sustained." : "Overruled."));
      }
      if (!e.sustained) mtSay("witness", person.name, e.answer || "I don't know.");
    });
    ex.offers.forEach(o => {
      const pages = o.pages.length ? ` page${o.pages.length === 1 ? "" : "s"} ${MockTrial.pagesLabel(o.pages)} of` : "";
      mtSay(mtRoleOf(by), mtCounsel(by), `${mtWe(by)} offer${pages} ${o.exhibit} into evidence.`);
      const named = MockTrial.recordOffer(t, o, counts[o.exhibit] || 0);
      mtSay("judge", "The Court", `${named} ${o.admitted ? "is admitted" : "is not admitted"}. ${o.ruling}`.trim());
    });
    mtSave();
    renderMockTrial();
    if (ex.done || (!ex.exchanges.length && !ex.offers.length)) break;
  }
  const asked = exam.asked.length;
  t.full.exam = null;
  if (!asked && (step === "redirect" || step === "recross")) mtSay(mtRoleOf(by), mtCounsel(by), "Nothing further, Your Honor.");
  else mtSay(mtRoleOf(by), mtCounsel(by), own ? (step === "direct" ? "Pass the witness." : "Nothing further.") : "Nothing further.");
  renderMockTrial();
  return asked;
}

/** One side's case: each witness it calls, direct then cross. Resumes after the last examination finished. */
window.mtFullCase = async function mtFullCase(t, side) {
  const all = MockTrial.witnesses(caseData);
  const called = t.full.plan.filter(p => p.side === side).map(p => all.find(w => w.id === p.id)).filter(Boolean);
  const key = `${side}:start`;
  if (!t.full.doneSteps) t.full.doneSteps = [];
  if (!t.full.doneSteps.includes(key)) {
    mtSay("judge", "The Court", called.length ? `The ${mtSideWord(side).toLowerCase()} may call their first witness.` : `Does the ${mtSideWord(side).toLowerCase()} have any witnesses?`);
    t.full.doneSteps.push(key);
  }
  for (const person of called) {
    const other = side === "PLAINTIFF" ? "DEFENDANT" : "PLAINTIFF";
    // Thorough (and the AI arguing both sides): redirect and recross too, each skipped when the step before asked nothing
    const steps = [[side, "direct"], [other, "cross"], ...(t.full.thorough !== false && !t.full.you ? [[side, "redirect"], [other, "recross"]] : [])];
    for (const [by, step] of steps) {
      const k = `${side}:${person.id}:${step}`;
      if (t.full.doneSteps.includes(k)) continue;
      if (mockTrialUI.stop) throw new Error("Stopped.");
      if (t.full.you) {
        // You ask the questions, or you object to theirs: the turn handlers finish this step and resume the run
        mtFullOnce(t, `${k}:open`, () => {
          mtSay("judge", "The Court", step === "direct" ? `The ${mtSideWord(side).toLowerCase()} calls ${person.name}. The witness is sworn.` : "Cross-examination.");
          t.witness = person;
          t.witnessSide = mtSpeechSide(side);
          t.examining = by === mtSide() ? "ours" : "theirs";
        });
        mtSave();
        mtFullWait(t, { kind: by === mtSide() ? "ask" : "their", key: k, by, calledBy: side, direct: step === "direct", asked: 0 });
      }
      if ((step === "redirect" || step === "recross") && t.full.asked && t.full.asked[`${side}:${person.id}:${step === "redirect" ? "cross" : "redirect"}`] === 0) { t.full.doneSteps.push(k); continue; }
      if (step === "direct" && !(t.full.exam && t.full.exam.key === k)) mtSay("judge", "The Court", `The ${mtSideWord(side).toLowerCase()} calls ${person.name}. The witness is sworn.`);
      const asked = await mtFullExamine(t, person, by, side, step);
      t.full.asked = { ...(t.full.asked || {}), [k]: asked };
      t.full.doneSteps.push(k);
      mtSave();
    }
    mtFullOnce(t, `${side}:${person.id}:excused`, () => mtSay("judge", "The Court", `${person.name} is excused.`));
  }
  t.witness = null;
  mtSay(mtRoleOf(side), mtCounsel(side), `The ${mtSideWord(side).toLowerCase()} rests.`);
}

window.mtFullDirected = async function mtFullDirected(t) {
  const theirs = MockTrial.claims(caseData).filter(c => c.side === "PLAINTIFF");
  if (!theirs.length) return;
  if (t.full.you && mtSide() === "DEFENDANT") {
    if (!t.full.directedChoice) mtFullWait(t, { kind: "directed" });
    if (t.full.directedChoice === "none") return;   // you said so in the record already
  } else mtSay(mtRoleOf("DEFENDANT"), mtCounsel("DEFENDANT"), `The defense moves for a directed verdict on ${theirs.map(c => c.label).join(", ")}: the plaintiff has not offered evidence on every element.`);
  mtFullProgress("The judge rules on the motion for directed verdict…");
  const r = await mtAsk(MockTrial.directedMessages(caseData, t), "directed", "Mock trial: directed verdict");
  const { rulings, dismissed } = MockTrial.directedClaims(caseData, r);
  t.full.rulings = rulings;
  t.full.dismissed = dismissed;
  theirs.forEach(c => {
    const rr = rulings.find(x => x.claim === c.label);
    mtSay("judge", "The Court", `${c.label}: ${rr && rr.granted ? "the motion is granted. That claim will not go to the jury." : "the motion is denied."} ${rr ? rr.reason : ""}`.trim());
  });
}

window.mtFullCharge = function mtFullCharge(t) {
  mtSay("judge", "The Court", `Members of the jury, here is the law you must follow.\n${MockTrial.instructions(caseData, t.full.dismissed)}`);
}

window.mtFullDeliberate = async function mtFullDeliberate(t) {
  const dismissed = t.full.dismissed || [];
  if (!MockTrial.claims(caseData, dismissed).length) {
    // The judge took every claim from the jury
    t.verdicts = MockTrial.tally(caseData, [], t.rule, dismissed);
    t.debrief = MockTrial.debrief(caseData, [], t.verdicts);
    t.done = true;
    mtSay("judge", "The Court", "No claim remains for the jury. The jury is discharged.");
    return;
  }
  mtSay("judge", "The Court", "The jury will now retire to deliberate.");
  await mtDeliberate(t, { record: MockTrial.recordText(t), admitted: t.admitted, dismissed, lookups: t.full.juryLookups !== false, byClaim: t.full.juryByCount !== false });
  if (!t.done) throw new Error(mockTrialUI.stop ? "Stopped." : "The jury couldn't reach a verdict.");
  mockTrialUI.running = true;
  mtSay("judge", "The Court", `The jury has returned its verdict: ${MockTrial.verdictLine(t.verdicts)}.`);
}

const MT_FULL_RUN = {
  voir_dire: mtFullVoirDire,
  preliminary: mtFullPreliminary,
  openings: t => mtFullSpeech(t, "opening"),
  plaintiff_case: t => mtFullCase(t, "PLAINTIFF"),
  directed: mtFullDirected,
  defense_case: t => mtFullCase(t, "DEFENDANT"),
  closings: t => mtFullSpeech(t, "closing"),
  charge: mtFullCharge,
  deliberation: mtFullDeliberate
};

/** Runs stages from where the trial is, until the end, a pause (if asked for) or Stop */
window.mockTrialFullRun = async function mockTrialFullRun() {
  if (mockTrialUI.running) return;
  await checkAiAvailability();
  if (!aiAvailable) { notify("No AI model is connected. Choose a provider in AI settings first.", "error"); return; }
  if (!MockTrial.claims(caseData).length) { notify("Add at least one claim (count) first, so the jury has something to decide.", "error"); return; }
  const t = mtFullTrial();
  const opening = document.getElementById("mtFullOpening");
  const closing = document.getElementById("mtFullClosing");
  if (opening) t.full.ours.opening = opening.value;
  if (closing) t.full.ours.closing = closing.value;
  mockTrialUI.running = true;
  mockTrialUI.stop = false;
  renderMockTrial();
  const stages = MockTrial.FULL_STAGES;
  try {
    while (t.full.stage < stages.length && !t.done) {
      if (mockTrialUI.stop) throw new Error("Stopped.");
      const stage = stages[t.full.stage];
      mtFullProgress(`${stage.label}…`);
      await MT_FULL_RUN[stage.id](t);
      t.full.stage++;
      mtSave();
      renderMockTrial();
      if (t.full.pause && t.full.stage < stages.length && !t.done) break;
    }
    if (t.done) {
      t.full.stage = stages.length;
      MockTrial.save(caseData, t);
      saveCaseState();
      logAI("Mock trial", `Full trial verdict: ${MockTrial.verdictLine(t.verdicts)}`);
    }
  } catch (err) {
    if (err === MT_YOUR_TURN) return;   // waiting for you; finally renders your turn
    notify(`The trial stopped: ${err.message || err}. Press Resume to carry on from ${stages[t.full.stage] ? stages[t.full.stage].label.toLowerCase() : "here"}.`, mockTrialUI.stop ? "info" : "error");
  } finally {
    mockTrialUI.running = false;
    mtSave();
    renderMockTrial();
  }
};

window.mockTrialFullPlan = function mockTrialFullPlan(id, side) {
  const t = mtFullTrial();
  t.full.plan = t.full.plan.filter(p => p.id !== id);
  if (side === "PLAINTIFF" || side === "DEFENDANT") t.full.plan.push({ id, side });
  renderMockTrial();
};

window.mockTrialFullYou = function mockTrialFullYou(you) {
  mtFullTrial().full.you = Boolean(you);
  renderMockTrial();
};

window.mockTrialFullNew = function mockTrialFullNew() {
  const t = mtFullTrial();
  const ours = t.full.ours;
  mockTrialUI.trial = null;
  const next = MockTrial.newFullTrial(caseData, { size: t.full.size, rule: t.rule, plan: t.full.plan });
  next.panel = next.full.venire.map((j, i) => MockTrial.normalizeJuror({ ...j, id: `j${i + 1}` }, i));
  next.full.ours = { ...ours };
  next.full.pause = t.full.pause;
  next.full.thorough = t.full.thorough;
  next.full.proSe = t.full.proSe;
  next.full.you = t.full.you;
  mockTrialUI.trial = next;
  mockTrialUI.status = {};
  renderMockTrial();
};

// --- The tab ----------------------------------------------------------------------------------------------------

window.mtFullHtml = function mtFullHtml(t) {
  const f = t.full;
  const busy = mockTrialUI.running ? "disabled" : "";
  const stages = MockTrial.FULL_STAGES;
  const started = f.stage > 0 || t.transcript.length > 0;
  const stageBar = `<ol class="mt-phases mt-full-stages">${stages.map((s, i) => `<li class="${t.done || i < f.stage ? "is-done" : i === f.stage && started ? "is-current" : ""}">${mtEsc(s.label)}</li>`).join("")}</ol>`;
  const claims = MockTrial.claims(caseData);
  if (!started) {
    const people = MockTrial.witnesses(caseData);
    const planOf = id => (f.plan.find(p => p.id === id) || {}).side || "";
    const rows = people.map(p => `<tr><td>${mtEsc(p.name)} <span class="muted">${mtEsc(p.role || "")}</span></td><td>
      <select class="field-input" aria-label="Who calls ${mtEsc(p.name)}" onchange="mockTrialFullPlan('${mtEsc(p.id)}', this.value)" ${busy}>
        <option value="" ${!planOf(p.id) ? "selected" : ""}>Not called</option>
        <option value="PLAINTIFF" ${planOf(p.id) === "PLAINTIFF" ? "selected" : ""}>Plaintiff calls</option>
        <option value="DEFENDANT" ${planOf(p.id) === "DEFENDANT" ? "selected" : ""}>Defendant calls</option>
      </select></td></tr>`).join("");
    const nWitnesses = f.plan.length;
    const written = (f.ours.opening.trim() ? 1 : 0) + (f.ours.closing.trim() ? 1 : 0);
    return `<div class="mt-full">
      ${stageBar}
      <p>The whole trial, start to finish: jury selection, openings, each side's witnesses on direct and cross with objections and exhibits, the motion for directed verdict, closings, the judge's charge and deliberation. The AI plays the judge, both lawyers and the witnesses. ${claims.length ? `The jury decides ${claims.map(c => mtEsc(c.label)).join(", ")}.` : `<strong>Add a claim (count) first.</strong>`}</p>
      <h3>Witnesses</h3>
      ${people.length ? `<table class="mt-plan"><tbody>${rows}</tbody></table>` : `<p class="muted">No witnesses yet. Add people under People, or the parties in the case details.</p>`}
      <h3>Who argues your side</h3>
      <div class="mt-who" role="radiogroup" aria-label="Who argues your side">
        <label class="mt-check"><input type="radio" name="mtYou" value="ai" ${!f.you ? "checked" : ""} onchange="mockTrialFullYou(false)" ${busy}> <span><strong>The AI</strong>: watch the whole trial played out</span></label>
        <label class="mt-check"><input type="radio" name="mtYou" value="you" ${f.you ? "checked" : ""} onchange="mockTrialFullYou(true)" ${busy}> <span><strong>You</strong>: practice being the attorney. You pick your strikes, give your opening and closing, question the witnesses, offer exhibits and object to theirs; the AI plays the judge, the other side and the witnesses.</span></label>
      </div>
      <h3>${f.you ? "Prepared in advance (optional)" : "Your side (optional)"}</h3>
      ${typeof Speeches !== "undefined" && (Speeches.state(caseData).opening.text.trim() || Speeches.state(caseData).closing.text.trim()) ? `<p><button type="button" class="btn" onclick="mockTrialUseSpeeches()" ${busy}>Use my saved opening and closing</button></p>` : ""}
      <label class="mt-label" for="mtFullOpening">Your opening statement <span class="muted">(leave empty and ${f.you ? "you give it when your turn comes" : "the AI gives it"})</span></label>
      <textarea id="mtFullOpening" class="field-input" rows="3" oninput="mockTrialUI.trial.full.ours.opening = this.value" ${busy}>${mtEsc(f.ours.opening)}</textarea>
      <label class="mt-label" for="mtFullClosing">Your closing argument <span class="muted">(leave empty and ${f.you ? "you give it when your turn comes" : "the AI argues it from the trial record"})</span></label>
      <textarea id="mtFullClosing" class="field-input" rows="3" oninput="mockTrialUI.trial.full.ours.closing = this.value" ${busy}>${mtEsc(f.ours.closing)}</textarea>
      <label class="mt-check"><input type="checkbox" id="mtFullThorough" ${f.thorough !== false ? "checked" : ""} onchange="mockTrialUI.trial.full.thorough = this.checked; renderMockTrial()" ${busy}> <span><strong>Thorough</strong>: the lawyers question each witness until they have covered everything that matters, with redirect and recross, and argue from the whole case file. There is no limit on AI calls, so this suits a model on your own computer; the count shows as it runs.</span></label>
      <label class="mt-check"><input type="checkbox" id="mtFullProSe" ${f.proSe ? "checked" : ""} onchange="mockTrialUI.trial.full.proSe = this.checked; renderMockTrial()" ${busy}> <span><strong>${mtEsc(MockTrial.partyName(caseData, mtSide()))} represents themselves (pro se)</strong>: your side is argued by you as the party, in plain words, the way you would do it in court. Untick it to have your side argued by a lawyer (${mtEsc(MockTrial.advocate(caseData, { full: { ...f, proSe: false } }, mtSide()).name)}, a made-up name). The other side always has a lawyer (${mtEsc(MockTrial.advocate(caseData, t, MockTrial.otherSide(mtSide())).name)}).</span></label>
      <label class="mt-check"><input type="checkbox" id="mtFullJuryLookups" ${f.juryLookups !== false ? "checked" : ""} onchange="mockTrialUI.trial.full.juryLookups = this.checked" ${busy}> <span><strong>Jurors can look things up</strong>: in the jury room each juror can search the testimony, have it read back, and read the admitted exhibits before voting, like asking the judge for a read-back. Needs a model that can use tools; without one they vote from what fits.</span></label>
      <label class="mt-check"><input type="checkbox" id="mtFullJuryByCount" ${f.juryByCount !== false ? "checked" : ""} onchange="mockTrialUI.trial.full.juryByCount = this.checked" ${busy}> <span><strong>Jurors decide count by count</strong>: each juror votes on each count in its own request, going through that count's elements, so one count's verdict doesn't carry over to the others. Takes one AI call per count for each juror.</span></label>
      <label class="mt-check"><input type="checkbox" ${f.pause ? "checked" : ""} onchange="mockTrialUI.trial.full.pause = this.checked" ${busy}> Pause after each stage</label>
      <div class="mt-actions">
        <button type="button" class="btn btn-primary" onclick="mockTrialFullRun()" ${busy || !claims.length ? "disabled" : ""}>Start the trial</button>
        <span class="muted">${f.you ? "About one AI call per question, objection and exhibit, plus the jury." : (f.thorough !== false ? `At least ${MockTrial.estimateFullCalls({ jurors: f.size, witnesses: nWitnesses, oursWritten: written, thorough: true })} AI calls; as many more as the examinations need.` : `About ${MockTrial.estimateFullCalls({ jurors: f.size, witnesses: nWitnesses, oursWritten: written })} AI calls.`)}${aiUsageEstimateText("Mock trial", MockTrial.estimateFullCalls({ jurors: f.size, witnesses: nWitnesses, oursWritten: written, thorough: f.thorough !== false }))}</span>
      </div>
    </div>`;
  }
  const log = t.transcript.map((e, i) => `<div class="mt-line mt-line-${mtEsc(e.role)} ${e.stricken ? "is-stricken" : ""}" data-line="${i}">
      <span class="mt-speaker">${mtEsc(e.speaker)}</span>
      <span class="mt-text">${mtEsc(e.text)}</span>
    </div>`).join("");
  const next = stages[f.stage];
  let controls = "";
  if (!t.done && f.turn && !mockTrialUI.running) controls = `${mtYouTurnHtml(t)}<div class="mt-actions"><button type="button" class="btn-action" onclick="mockTrialFullNew()">Start over</button></div>`;
  else if (f.turn) controls = mtYouTurnHtml(t);
  else if (t.done) controls = `<button type="button" class="btn-action" onclick="mockTrialFullNew()" ${busy}>New trial</button>`;
  else if (!mockTrialUI.running && next) controls = `<button type="button" class="btn btn-primary" onclick="mockTrialFullRun()">${f.pause ? "Continue" : "Resume"}: ${mtEsc(next.label.toLowerCase())}</button>
    <label class="mt-check"><input type="checkbox" ${f.pause ? "checked" : ""} onchange="mockTrialUI.trial.full.pause = this.checked; renderMockTrial()"> Pause after each stage</label>
    <button type="button" class="btn-action" onclick="mockTrialFullNew()">Start over</button>`;
  return `<div class="mt-full mt-court">
    ${stageBar}
    ${t.calls && !mockTrialUI.running ? `<p class="muted mt-calls-total">${t.calls} AI call${t.calls === 1 ? "" : "s"} in this trial.</p>` : ""}
    <div class="mt-transcript" aria-live="polite">${log}</div>
    <div class="mt-controls"><div class="mt-actions">${controls}</div>
      <p class="muted">Admitted: ${t.admitted.length ? mtEsc(MockTrial.admittedLabel(t)) : "none yet"}${MockTrial.excludedLabel(t) ? ` · Excluded: ${mtEsc(MockTrial.excludedLabel(t))}` : ""}${f.struck.length ? ` · Struck from the jury: ${mtEsc(f.struck.map(s => s.name).join(", "))}` : ""}</p>
    </div>
    ${mtResultsHtml(t)}
  </div>`;
}

/** Fill the full trial's opening and closing from the ones written in Opening and closing (#543) */
window.mockTrialUseSpeeches = function mockTrialUseSpeeches() {
  const t = mockTrialUI.trial;
  if (!t || !t.full) return;
  const s = Speeches.state(caseData);
  if (s.opening.text.trim()) t.full.ours.opening = s.opening.text;
  if (s.closing.text.trim()) t.full.ours.closing = s.closing.text;
  renderMockTrial();
};
