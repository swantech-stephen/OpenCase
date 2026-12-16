// Questions for you (#545). When the record doesn't say something only the person knows (whose handwriting it is,
// which number was theirs, when a meeting happened), an agent or subagent asks instead of guessing: the question
// goes on a list and the agent carries on with other work. The same question asked twice is merged. A question
// already answered gets its answer back at once, and every answer is in later requests, so nobody asks again.
// No DOM code: the list window is open-user-questions.js.
//
//   caseData.userQuestions = [{ id: "Q1", text, about, choices: [], askedBy: [], asks, at, status: "open"|"answered"|"dismissed",
//                              answer, answeredAt, resume }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UserQuestions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const STOP = new Set("a an and are as at be did do does for from has have i in is it of on or the their them this to was were what when where which who whose why with you your".split(" "));
  const words = s => new Set(norm(s).split(" ").filter(w => w.length > 1 && !STOP.has(w)));
  const MAX_OPEN = 200, MAX_ALL = 1000;

  /** How alike two questions are (shared words over all words), 0–1 */
  function similarity(a, b) {
    const A = words(a), B = words(b);
    if (!A.size || !B.size) return norm(a) === norm(b) ? 1 : 0;
    let both = 0;
    A.forEach(w => { if (B.has(w)) both += 1; });
    return both / (A.size + B.size - both);
  }
  const SAME = 0.6;

  // Reading never adds an empty list to the case
  const list = caseData => (Array.isArray(caseData && caseData.userQuestions) ? caseData.userQuestions : []);
  const ensure = caseData => (Array.isArray(caseData.userQuestions) ? caseData.userQuestions : (caseData.userQuestions = []));
  const open = caseData => list(caseData).filter(q => q.status === "open");
  const answered = caseData => list(caseData).filter(q => q.status === "answered");
  const get = (caseData, id) => list(caseData).find(q => q.id === id) || null;

  // The same question about another item ("Who wrote this note?" on two exhibits) is a different question
  const sameAs = (q, text, about) => (!about || !q.about || norm(q.about) === norm(about)) && (norm(q.text) === norm(text) || similarity(q.text, text) >= SAME);

  /** An answer already given to the same question: the question, or null */
  function priorAnswer(caseData, text, about = "") {
    return answered(caseData).filter(q => sameAs(q, text, about)).sort((a, b) => (b.answeredAt || 0) - (a.answeredAt || 0))[0] || null;
  }

  /**
   * Asks the person something: { text, about, choices, by, resume } →
   *   { answered: question } when they already answered it, { question, merged } when it's on the list, or { error }
   * resume is what to do with the answer: { prompt } to continue in the chat.
   */
  function ask(caseData, { text, about = "", choices = [], by = "", resume = null } = {}, now = Date.now()) {
    const t = clip(text, 500);
    if (t.length < 8) return { error: "Write the question in a full sentence." };
    const prior = priorAnswer(caseData, t, about);
    if (prior) return { answered: prior };
    const ch = [...new Set((Array.isArray(choices) ? choices : []).map(c => clip(c, 160)).filter(Boolean))].slice(0, 8);
    const who = clip(by, 80);
    const same = open(caseData).find(q => sameAs(q, t, about));
    if (same) {
      same.asks = (same.asks || 1) + 1;
      if (who && !same.askedBy.includes(who)) same.askedBy.push(who);
      ch.forEach(c => { if (!same.choices.includes(c) && same.choices.length < 8) same.choices.push(c); });
      if (resume && resume.prompt && !same.resume) same.resume = { prompt: clip(resume.prompt, 2000) };
      return { question: same, merged: true };
    }
    if (open(caseData).length >= MAX_OPEN) return { error: "There are already many questions waiting. Ask the person to answer some first." };
    const all = ensure(caseData);
    const n = all.reduce((m, q) => Math.max(m, Number(str(q.id).slice(1)) || 0), 0) + 1;
    const q = { id: `Q${n}`, text: t, about: clip(about, 160), choices: ch, askedBy: who ? [who] : [], asks: 1, at: now, status: "open", answer: "", answeredAt: 0,
      ...(resume && resume.prompt ? { resume: { prompt: clip(resume.prompt, 2000) } } : {}) };
    all.push(q);
    if (all.length > MAX_ALL) {
      const drop = all.findIndex(x => x.status !== "open");
      if (drop >= 0) all.splice(drop, 1);
    }
    return { question: q, merged: false };
  }

  function answer(caseData, id, text, now = Date.now()) {
    const q = get(caseData, id);
    if (!q) return { error: `No question ${id}.` };
    const a = str(text).trim().slice(0, 4000);
    if (!a) return { error: "Write an answer, or dismiss the question." };
    q.answer = a; q.status = "answered"; q.answeredAt = now;
    return { question: q };
  }

  function dismiss(caseData, id) {
    const q = get(caseData, id);
    if (!q) return { error: `No question ${id}.` };
    q.status = "dismissed";
    return { question: q };
  }

  /** Reopens an answered or dismissed question (to change the answer) */
  function reopen(caseData, id) {
    const q = get(caseData, id);
    if (!q) return { error: `No question ${id}.` };
    q.status = "open";
    return { question: q };
  }

  const counts = caseData => ({ open: open(caseData).length, answered: answered(caseData).length });

  /** The person's answers for a request, newest first, under a size budget in characters */
  function contextBlock(caseData, { budget = 3000 } = {}) {
    const lines = [];
    let used = 0;
    answered(caseData).slice().sort((a, b) => (b.answeredAt || 0) - (a.answeredAt || 0)).some(q => {
      const line = `- Q: ${q.text}${q.about ? ` (about ${q.about})` : ""}\n  A: ${clip(q.answer, 800)}`;
      if (used + line.length > budget) return true;
      lines.push(line); used += line.length;
      return false;
    });
    return lines.join("\n");
  }

  /** The statement saved on My statements when a question is answered */
  const statementOf = q => `${q.text}${q.about ? ` (about ${q.about})` : ""}\n${q.answer}`;

  return { SAME, similarity, list, open, answered, get, priorAnswer, ask, answer, dismiss, reopen, counts, contextBlock, statementOf };
});
