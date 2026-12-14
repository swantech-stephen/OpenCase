// Jury selection (issue #281): a seat chart for voir dire, the questions to ask (standard ones plus ones built from
// the mock trial's weak points), notes and answers per juror, strikes with reasons, and warnings when a strike could
// draw a Batson challenge. Pure logic shared by the browser and the tests; the screen is open-jury-selection.js.
//
//   caseData.jurySelection = { seats, strikesEach, questions: [{ id, text, why, source }],
//                              jurors: [{ seat, name, notes, answers: { [questionId]: text }, strike: "" | "us" | "them" | "cause", reason }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JurySelection = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const STRIKES = { "": "Not struck", us: "Our strike", them: "Their strike", cause: "For cause" };
  // Strikes may not rest on these (Batson v. Kentucky; J.E.B. v. Alabama ex rel. T.B.), and a reason naming one
  // is the clearest sign of trouble
  const PROTECTED = /\b(race|racial|black|white|hispanic|latin[oax]|asian|african|caucasian|ethnic\w*|national origin|immigrant|accent|sex|gender|male|female|man|woman|men|women|religio\w*|church|muslim|christian|jewish|catholic|hindu)\b/i;
  // Reasons courts treat as weak or pretextual when they are the only reason
  const VAGUE = /^(gut|feeling|just a feeling|vibe|demeanor|body language|didn'?t like|don'?t like|bad feeling|instinct|hunch|no reason)\b/i;

  const STANDARD = [
    { text: "Does anyone know the parties, the lawyers or any of the witnesses in this case?", why: "Relationships the court may excuse for cause." },
    { text: "Has anyone, or anyone close to you, ever sued someone or been sued?", why: "Experience with lawsuits shapes how jurors see both sides." },
    { text: "Has anyone served on a jury before? Did that jury reach a verdict?", why: "Former jurors can carry expectations from another case." },
    { text: "In a civil case the side bringing the claim must prove it is more likely true than not. Would anyone want more proof than that?", why: "Finds jurors who would hold the plaintiff to a higher standard than the law does." },
    { text: "Is there anything about this kind of case that makes it hard for you to be fair to either side?", why: "An open question that lets jurors raise their own concerns." }
  ];

  function ensure(caseData) {
    const js = caseData.jurySelection && typeof caseData.jurySelection === "object" ? caseData.jurySelection : {};
    js.seats = Math.min(40, Math.max(1, Math.round(Number(js.seats)) || 12));
    js.strikesEach = Math.min(20, Math.max(0, Number.isFinite(Number(js.strikesEach)) && js.strikesEach !== "" && js.strikesEach != null ? Math.round(Number(js.strikesEach)) : 3));
    if (!Array.isArray(js.questions)) js.questions = [];
    if (!Array.isArray(js.jurors)) js.jurors = [];
    for (let s = 1; s <= js.seats; s++) if (!js.jurors.some(j => j && j.seat === s)) js.jurors.push({ seat: s, name: "", notes: "", answers: {}, strike: "", reason: "" });
    js.jurors = js.jurors.filter(j => j && j.seat >= 1 && (j.seat <= js.seats || str(j.name).trim() || str(j.notes).trim() || j.strike)).map(j => ({ seat: Math.round(Number(j.seat)), name: str(j.name), notes: str(j.notes),
      answers: j.answers && typeof j.answers === "object" ? j.answers : {}, strike: STRIKES[j.strike] !== undefined ? j.strike : "", reason: str(j.reason) }))
      .sort((a, b) => a.seat - b.seat);
    caseData.jurySelection = js;
    return js;
  }

  const newId = list => { let n = list.length + 1; while (list.some(q => q.id === `q${n}`)) n++; return `q${n}`; };
  /** Adds questions, skipping ones already on the list (same words). Returns the ones added. */
  function addQuestions(caseData, items, source = "you") {
    const js = ensure(caseData);
    const key = t => str(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const added = [];
    (items || []).forEach(it => {
      const text = clip(typeof it === "string" ? it : it && it.text, 400);
      if (!text || js.questions.some(q => key(q.text) === key(text))) return;
      const q = { id: newId(js.questions), text, why: clip(it && it.why, 300), source: str((it && it.source) || source) };
      js.questions.push(q); added.push(q);
    });
    return added;
  }

  /** Questions built from the latest mock trial: what the AI jurors found weak, where they were unsure, and proof gaps */
  function fromMockTrial(caseData) {
    const trial = (caseData.mockTrials || []).find(t => t && t.debrief);
    if (!trial) return [];
    const d = trial.debrief;
    const out = [];
    (d.weak || []).slice(0, 4).forEach(w => out.push({ text: `In practice, some jurors were troubled by this: "${clip(w.text, 160)}". Would that make it hard for anyone to decide this case on the evidence?`, why: `Mock trial weak point (named by ${w.n} juror${w.n === 1 ? "" : "s"}).`, source: "mock trial" }));
    (d.gaps || []).slice(0, 3).forEach(g => out.push({ text: `This case asks you to decide whether ${clip(g.element.replace(/\.$/, ""), 160).replace(/^./, c => c.toLowerCase())}. Would anyone need a particular kind of proof, such as documents, before deciding that?`, why: `${g.claim}: this element is ${g.status === "none" ? "not yet proven" : "disputed"} on the proof chart.`, source: "mock trial" }));
    const unsureClaims = [...new Set((d.unsure || []).map(u => u.claim))].slice(0, 2);
    unsureClaims.forEach(c => out.push({ text: `Has anyone had an experience that would affect how they see a claim for ${clip(c, 100).replace(/^count \d+:?\s*/i, "").toLowerCase()}?`, why: "Jurors in the mock trial were unsure on this claim.", source: "mock trial" }));
    return out;
  }

  function setJuror(caseData, seat, patch) {
    const js = ensure(caseData);
    const j = js.jurors.find(x => x.seat === Number(seat));
    if (!j) return null;
    ["name", "notes", "reason"].forEach(k => { if (patch[k] != null) j[k] = str(patch[k]); });
    if (patch.strike != null) j.strike = STRIKES[patch.strike] !== undefined ? patch.strike : j.strike;
    if (patch.answers && typeof patch.answers === "object") Object.entries(patch.answers).forEach(([q, a]) => { j.answers[q] = str(a); });
    return j;
  }

  /** Problems to fix before the strikes are made */
  function warnings(caseData) {
    const js = ensure(caseData);
    const out = [];
    const ours = js.jurors.filter(j => j.strike === "us"), theirs = js.jurors.filter(j => j.strike === "them");
    const label = j => `Seat ${j.seat}${j.name ? ` (${j.name})` : ""}`;
    if (ours.length > js.strikesEach) out.push({ level: "error", seat: null, text: `You have used ${ours.length} strikes; each side gets ${js.strikesEach}. Check the number your court allows.` });
    if (theirs.length > js.strikesEach) out.push({ level: "info", seat: null, text: `The other side has used ${theirs.length} strikes; each side gets ${js.strikesEach}. You may object.` });
    js.jurors.filter(j => j.strike === "us" || j.strike === "cause").forEach(j => {
      const reason = j.reason.trim();
      if (PROTECTED.test(reason)) out.push({ level: "error", seat: j.seat, text: `${label(j)}: the reason mentions race, sex, religion or national origin. A strike for any of those is unlawful (Batson). Strike only for a reason about how this juror would decide the case.` });
      else if (!reason) out.push({ level: "warn", seat: j.seat, text: `${label(j)}: no reason written down. If the other side raises a Batson challenge you must give a reason about the case, so record it now.` });
      else if (j.strike === "us" && VAGUE.test(reason)) out.push({ level: "warn", seat: j.seat, text: `${label(j)}: "${clip(reason, 60)}" alone is a weak reason if challenged. Tie it to an answer or something the juror said.` });
    });
    if (theirs.length >= 2) out.push({ level: "info", seat: null, text: `If the other side's strikes (${theirs.map(label).join(", ")}) seem to follow race, sex or religion, you can raise a Batson challenge before the jury is sworn and ask the judge to require their reasons.` });
    return out;
  }

  /** Seated jurors: not struck, in seat order, up to the panel size asked for */
  function seated(caseData, size = 6) { return ensure(caseData).jurors.filter(j => !j.strike).slice(0, size); }

  /** The sheet as CSV: one row per seat, a column per question */
  function csv(caseData) {
    const js = ensure(caseData);
    const cell = v => `"${str(v).replace(/"/g, '""')}"`;
    const head = ["Seat", "Name", "Notes", ...js.questions.map((q, i) => `Q${i + 1}: ${q.text}`), "Strike", "Reason"];
    const rows = js.jurors.map(j => [j.seat, j.name, j.notes, ...js.questions.map(q => j.answers[q.id] || ""), STRIKES[j.strike], j.reason]);
    return [head, ...rows].map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  /** Plain-text summary for the agent */
  function summary(caseData) {
    const js = ensure(caseData);
    return {
      seats: js.seats, strikesEach: js.strikesEach,
      questions: js.questions.map((q, i) => `Q${i + 1} (${q.id}): ${q.text}`),
      jurors: js.jurors.map(j => ({ seat: j.seat, name: j.name, notes: clip(j.notes, 200), strike: STRIKES[j.strike], reason: j.reason,
        answers: Object.fromEntries(Object.entries(j.answers).filter(([, a]) => a)) })),
      warnings: warnings(caseData).map(w => w.text)
    };
  }

  return { STRIKES, STANDARD, ensure, addQuestions, fromMockTrial, setJuror, warnings, seated, csv, summary };
});
