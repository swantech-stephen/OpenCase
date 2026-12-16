// Shared logic: Questions for you (issue #545). When the record doesn't say something only the person knows
// (whose handwriting it is, which phone number was theirs, when a meeting really happened), an agent asks
// instead of guessing: ask() puts a short question in caseData.userQuestions, with what it is about and the
// choices the agent sees, and the agent carries on with other work. The same question asked again (by another
// subagent, or the night shift) is merged into the first: one more asker, the choices and the work to resume
// added to it. answer() closes it and returns what to save (a My statements entry with its question, and a
// Case memory note) and the work to resume: a task for the chat agent, or a night-shift job to run again.
// No DOM code: the list is open-user-questions.js, the tool agent-tool-user-questions.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UserQuestions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const newId = () => `uq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  // Who, when, which and the like stay in: they are what tells "who sent it" from "when was it sent"
  const STOP = new Set("a an and are as at be been by did do does for from had has have i in is it its me my of on or the their them this to was were will with you your".split(" "));
  const WH = new Set(["who", "whose", "whom", "when", "where", "which", "why", "how"]);
  const words = s => new Set(norm(s).split(" ").filter(w => w.length > 2 && !STOP.has(w)));

  const MAX_QUESTION = 300;
  const MAX_CHOICES = 6;
  const MAX_RESUME = 5;
  const MAX_OPEN = 200;
  const MAX_KEPT = 500;

  function list(caseData) {
    if (!caseData) return [];
    if (!Array.isArray(caseData.userQuestions)) caseData.userQuestions = [];
    return caseData.userQuestions;
  }
  const open = caseData => list(caseData).filter(q => q.status === "open");
  const answered = caseData => list(caseData).filter(q => q.status === "answered");
  const get = (caseData, id) => list(caseData).find(q => q.id === id) || null;

  /** Two questions are the same when they're about the same item and share most of their words, or word for word */
  function sameQuestion(a, b) {
    if (norm(a.question) === norm(b.question)) return true;
    const aboutA = norm(a.about && a.about.ref), aboutB = norm(b.about && b.about.ref);
    if (aboutA !== aboutB) return false;
    // The item's own words ("exhibit", "4") don't count: they are the same in both by now
    const skip = words(aboutA);
    const wa = new Set([...words(a.question)].filter(w => !skip.has(w))), wb = new Set([...words(b.question)].filter(w => !skip.has(w)));
    if (!wa.size || !wb.size) return false;
    // "Who sent it" and "when was it sent" share their other words but aren't the same question
    const wh = set => [...set].filter(w => WH.has(w));
    const qa = wh(wa), qb = wh(wb);
    if (qa.length && qb.length && !qa.some(w => qb.includes(w))) return false;
    let shared = 0;
    wa.forEach(w => { if (wb.has(w)) shared += 1; });
    return shared / Math.min(wa.size, wb.size) >= 0.6;
  }

  const cleanChoices = choices => (Array.isArray(choices) ? choices : [])
    .map(c => clip(c, 120)).filter(Boolean)
    .filter((c, i, all) => all.findIndex(o => norm(o) === norm(c)) === i)
    .slice(0, MAX_CHOICES);

  function cleanResume(resume) {
    if (!resume || typeof resume !== "object") return null;
    if (resume.nightShift) return { nightShift: clip(resume.nightShift, 60) };
    if (resume.task) return { task: clip(resume.task, 600) };
    return null;
  }
  const resumeKey = r => r.nightShift ? `ns:${r.nightShift}` : `t:${norm(r.task)}`;

  /**
   * Queue a question. `about` is { kind, ref, label } (such as { kind: "exhibit", ref: "Exhibit 4", label:
   * "Exhibit 4, Pg 2" }), `why` one line on why it matters, `choices` what the agent sees as possible answers,
   * `resume` the work to pick up with the answer ({ task } for the chat agent, { nightShift: kind } to re-run).
   * Returns { question, merged } or { error }.
   */
  function ask(caseData, { question, about = null, why = "", choices = [], askedBy = "", resume = null, at = Date.now() } = {}) {
    const text = clip(question, MAX_QUESTION);
    if (text.length < 5) return { error: "Write the question first." };
    const ab = about && typeof about === "object" && (about.ref || about.label)
      ? { kind: clip(about.kind || "", 40), ref: clip(about.ref || about.label, 120), label: clip(about.label || about.ref, 160) } : null;
    const all = list(caseData);
    const r = cleanResume(resume);
    const probe = { question: text, about: ab };
    // An answered question asked again: return the answer instead of asking twice
    const done = all.find(q => q.status === "answered" && sameQuestion(q, probe));
    if (done) return { question: done, alreadyAnswered: true };
    const same = all.find(q => q.status === "open" && sameQuestion(q, probe));
    if (same) {
      same.asks = (same.asks || 1) + 1;
      same.choices = cleanChoices([...(same.choices || []), ...(Array.isArray(choices) ? choices : [])]);
      if (askedBy && !(same.askedBy || []).includes(clip(askedBy, 80))) same.askedBy = [...(same.askedBy || []), clip(askedBy, 80)].slice(-MAX_RESUME);
      if (!same.why && why) same.why = clip(why, 240);
      if (!same.about && ab) same.about = ab;
      if (r && !(same.resume || []).some(x => resumeKey(x) === resumeKey(r))) same.resume = [...(same.resume || []), r].slice(-MAX_RESUME);
      same.lastAt = Number(at) || Date.now();
      return { question: same, merged: true };
    }
    if (open(caseData).length >= MAX_OPEN) return { error: `There are already ${MAX_OPEN} questions waiting; answer some first.` };
    const q = { id: newId(), question: text, status: "open", at: Number(at) || Date.now(), asks: 1,
      choices: cleanChoices(choices), askedBy: askedBy ? [clip(askedBy, 80)] : [], resume: r ? [r] : [],
      ...(ab ? { about: ab } : {}), ...(why ? { why: clip(why, 240) } : {}) };
    all.push(q);
    // Old answered and dismissed ones go first when the list grows past its cap
    const closed = all.filter(x => x.status !== "open");
    if (closed.length > MAX_KEPT) {
      const drop = new Set(closed.slice(0, closed.length - MAX_KEPT).map(x => x.id));
      caseData.userQuestions = all.filter(x => !drop.has(x.id));
    }
    return { question: q };
  }

  /** A one-line note for Case memory: "Q? A" kept short */
  function memoryNote(q) {
    const subject = q.about && q.about.label ? `${q.about.label}: ` : "";
    return clip(`${subject}${q.question.replace(/\?*$/, "?")} ${q.answer}`, 400);
  }

  /**
   * Answer a question. Returns { question, statement, note, resume } where statement and note are what to save
   * (the caller saves them, through Testimony) and resume is the work waiting on it.
   */
  function answer(caseData, id, text, { at = Date.now() } = {}) {
    const q = get(caseData, id);
    if (!q) return { error: "That question is gone." };
    if (q.status !== "open") return { error: "That question was already settled." };
    const a = str(text).trim().slice(0, 4000);
    if (!a) return { error: "Write or pick an answer first." };
    q.status = "answered";
    q.answer = a;
    q.answeredAt = Number(at) || Date.now();
    return {
      question: q,
      statement: { text: a, question: q.question, ref: q.about ? q.about.label : "Questions for you", at: q.answeredAt },
      note: memoryNote(q),
      resume: q.resume || []
    };
  }

  function dismiss(caseData, id, { at = Date.now() } = {}) {
    const q = get(caseData, id);
    if (!q || q.status !== "open") return { error: "That question is gone." };
    q.status = "dismissed";
    q.answeredAt = Number(at) || Date.now();
    return { question: q };
  }

  /** Reopen an answered or dismissed one (to change the answer) */
  function reopen(caseData, id) {
    const q = get(caseData, id);
    if (!q) return { error: "That question is gone." };
    q.status = "open";
    delete q.answer;
    delete q.answeredAt;
    return { question: q };
  }

  /** What to tell the chat agent so it picks the work up again */
  function resumePrompt(q, task) {
    return `I answered your question "${clip(q.question, 200)}"${q.about ? ` (about ${q.about.label})` : ""}: ${clip(q.answer, 600)}\nUse that answer and pick up where you stopped: ${task}`;
  }

  /** The block for an agent's context: what is waiting, so it isn't asked again; answers are on My statements */
  function contextBlock(caseData, { budget = 1200 } = {}) {
    const waiting = open(caseData);
    if (!waiting.length) return "";
    const lines = [];
    let used = 0;
    for (const q of [...waiting].reverse()) {
      const l = `- ${q.about ? `(${q.about.label}) ` : ""}${q.question}`;
      if (used + l.length + 1 > budget) break;
      lines.push(l); used += l.length + 1;
    }
    return `QUESTIONS ALREADY WAITING FOR THE USER (don't ask these again; work on other things meanwhile${lines.length < waiting.length ? `; ${waiting.length - lines.length} more` : ""}):\n${lines.join("\n")}`;
  }

  const counts = caseData => ({ open: open(caseData).length, answered: answered(caseData).length });

  return { MAX_CHOICES, ask, answer, dismiss, reopen, open, answered, get, sameQuestion, memoryNote, resumePrompt, contextBlock, counts };
});
