// Deposition practice (issue #347): the AI plays the lawyer asking, the person answers, and a review afterwards
// points out answers that conflict with the record, volunteer, guess or don't answer. Practice sessions are kept
// apart from real testimony. Pure logic shared by the browser and the tests.
//
//   caseData.depoPractice = [{ id, personId, personName, asking: "theirs"|"ours", started, turns: [{ q, topic, a, objection }], review }]
//   DepoPractice.record(caseData, person)        -> what the case already says about the person (for the prompts)
//   DepoPractice.questionMessages(caseData, session) / QUESTION_SCHEMA -> the next question
//   DepoPractice.reviewMessages(caseData, session)   / REVIEW_SCHEMA   -> the review
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DepoPractice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const people = () => (isNode ? require("./people") : self.People);
  const depos = () => (isNode ? require("./depositions") : self.Depositions);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

  const NOTE = "Practice only. Not testimony, and never mixed with the case's real transcripts.";
  const OBJECTIONS = [
    { id: "", label: "No objection" },
    { id: "form", label: "Objection, form" },
    { id: "privilege", label: "Instruct not to answer (privilege)" }
  ];
  const KINDS = {
    conflict: "Conflicts with the record",
    volunteered: "Volunteered more than asked",
    guess: "Guess stated as fact",
    nonanswer: "Didn't answer the question",
    ok: "Good answer"
  };

  const QUESTION_SCHEMA = {
    type: "object", additionalProperties: false, required: ["question", "topic", "done"],
    properties: { question: { type: "string" }, topic: { type: "string" }, done: { type: "boolean" } }
  };
  const REVIEW_SCHEMA = {
    type: "object", additionalProperties: false, required: ["summary", "findings"],
    properties: {
      summary: { type: "string" },
      findings: {
        type: "array",
        items: {
          type: "object", additionalProperties: false, required: ["turn", "kind", "note", "earlier", "cite"],
          properties: {
            turn: { type: "integer" }, kind: { type: "string", enum: Object.keys(KINDS) },
            note: { type: "string" }, earlier: { type: "string" }, cite: { type: "string" }
          }
        }
      }
    }
  };

  const list = caseData => { if (!Array.isArray(caseData.depoPractice)) caseData.depoPractice = []; return caseData.depoPractice; };
  const personOf = (caseData, id) => people().kept(caseData).find(p => p.id === id || str(p.name).toLowerCase() === str(id).toLowerCase().trim());

  let seq = 0;
  function start(caseData, person, asking = "theirs") {
    const s = { id: `dp-${Date.now().toString(36)}-${(seq++).toString(36)}`, personId: person.id, personName: person.name, asking: asking === "ours" ? "ours" : "theirs", started: new Date().toISOString(), turns: [], review: null };
    list(caseData).push(s);
    return s;
  }
  const find = (caseData, id) => list(caseData).find(s => s.id === id);

  /** What the case already says about the person, with citations, capped so a local model can take it */
  function record(caseData, person, max = 12000) {
    const out = [];
    const m = people().mentions(caseData, person);
    m.events.forEach(e => out.push(`Fact ${e.number} (${e.date || "no date"}): ${e.text}`));
    m.discovery.forEach(d => out.push(`${d.label}: ${d.text}`));
    const exhibits = docs().exhibits(caseData);
    m.exhibits.forEach(x => {
      const ex = exhibits.find(e => e.id === x.label);
      (x.pages.length ? x.pages : [1]).slice(0, 4).forEach(n => {
        const p = ex && ex.pages && ex.pages[n - 1];
        const text = p ? clip(p.rawText || p.textExtract || p.extractedText, 600) : "";
        if (text) out.push(`#[${x.label}, Pg ${n}]: ${text}`);
      });
    });
    try {
      depos().transcripts(caseData).filter(ex => people().needles(person, caseData).some(w => str(ex.deposition.witness).toLowerCase().includes(w)))
        .forEach(ex => out.push(`Earlier deposition ${ex.id}: ${clip(depos().lines(ex).map(l => `${l.page}:${l.line} ${l.text}`).join(" | "), 3000)}`));
    } catch {}
    if (person.notes) out.push(`Notes: ${person.notes}`);
    let text = "";
    for (const line of out) { if (text.length + line.length > max) break; text += `${line}\n`; }
    return text.trim() || "(The case file says nothing about this person yet.)";
  }

  const parties = caseData => {
    const info = caseData.caseInfo || {};
    return { plaintiff: str(info.plaintiff || caseData.plaintiff) || "the plaintiff", defendant: str(info.defendant || caseData.defendant) || "the defendant", ours: String(caseData.partyRole || "").toUpperCase() === "DEFENDANT" ? "defendant" : "plaintiff" };
  };

  const transcriptText = s => s.turns.map((t, i) => `${i + 1}. Q: ${t.q}\n   ${t.objection ? `[${OBJECTIONS.find(o => o.id === t.objection)?.label || t.objection}] ` : ""}A: ${t.a || "(no answer)"}`).join("\n");

  function questionMessages(caseData, s) {
    const person = personOf(caseData, s.personId) || { name: s.personName };
    const p = parties(caseData);
    const theirs = p.ours === "plaintiff" ? "defendant" : "plaintiff";
    const asker = s.asking === "theirs" ? `counsel for the ${theirs} (${p[theirs]}), the other side` : `counsel for the ${p.ours} (${p[p.ours]}), preparing their own witness`;
    const last = s.turns[s.turns.length - 1];
    const system = [
      `You are ${asker}, taking the deposition of ${person.name} in a civil case: ${p.plaintiff} v. ${p.defendant}. This is a practice session.`,
      "Ask ONE short, clear question at a time, the way a careful deposing lawyer would: lock down facts, dates, documents and who was there; follow up on vague or evasive answers; test the answers against the record below; ask about the exhibits by their labels.",
      s.asking === "theirs" ? "You represent the other side: probe weaknesses and inconsistencies, politely and professionally." : "You are preparing your own witness: ask what the other side is likely to ask.",
      last && last.objection === "form" ? "Your last question drew a form objection: rephrase it more clearly before moving on." : "",
      last && last.objection === "privilege" ? "The witness was instructed not to answer your last question on privilege: note it and move to a different topic." : "",
      "Set done to true only when every important topic has been covered. Reply with JSON only."
    ].filter(Boolean).join("\n");
    const user = `What the case file says about ${person.name}:\n${record(caseData, person)}\n\nThe deposition so far:\n${transcriptText(s) || "(none yet: start with the usual preliminaries, then the facts)"}\n\nThe next question:`;
    return [{ role: "system", content: system }, { role: "user", content: user }];
  }

  function reviewMessages(caseData, s) {
    const person = personOf(caseData, s.personId) || { name: s.personName };
    const system = [
      `Review a practice deposition of ${person.name}. For each answer worth noting, give the turn number and one kind:`,
      "conflict (it conflicts with the record below: put the earlier statement, quoted word for word, in earlier and its citation, like #[Exhibit 3, Pg 2] or Fact 12, in cite),",
      "volunteered (said more than the question asked), guess (stated a guess or assumption as fact), nonanswer (didn't answer what was asked), or ok (a good answer worth keeping).",
      "Only flag a conflict you can quote from the record. Keep each note to a sentence or two, plain words. Leave earlier and cite empty when they don't apply.",
      "This is coaching on how to give clear, truthful answers, never on what the facts should be. Reply with JSON only."
    ].join("\n");
    const user = `The record:\n${record(caseData, person)}\n\nThe practice deposition:\n${transcriptText(s)}`;
    return [{ role: "system", content: system }, { role: "user", content: user }];
  }

  function addQuestion(s, reply) {
    const q = clip(reply && reply.question, 1000);
    if (!q) return null;
    const turn = { q, topic: clip(reply.topic, 120), a: "", objection: "" };
    s.turns.push(turn);
    return turn;
  }
  function answer(s, text, objection = "") {
    const t = s.turns[s.turns.length - 1];
    if (!t) throw new Error("There's no question to answer yet.");
    t.objection = OBJECTIONS.some(o => o.id === objection) ? objection : "";
    t.a = t.objection === "privilege" ? "" : str(text).trim();
    return t;
  }
  /** Whether the examiner said it's finished: true or "yes", never the text "false" */
  function isDone(reply) {
    const v = reply && reply.done;
    return typeof v === "boolean" ? v : /^\s*(?:true|yes|y|done)\b/i.test(String(v == null ? "" : v));
  }

  function storeReview(s, reply) {
    const n = s.turns.length;
    // A small model writes "Turn 3" and "Guess"; read them as meant
    const turnOf = v => Number((/\d+/.exec(String(v == null ? "" : v)) || [])[0]);
    const kindOf = v => Object.keys(KINDS).find(k => k === String(v == null ? "" : v).trim().toLowerCase());
    const findings = (reply && Array.isArray(reply.findings) ? reply.findings : [])
      .filter(f => f && typeof f === "object" && kindOf(f.kind) && turnOf(f.turn) >= 1 && turnOf(f.turn) <= n)
      .map(f => ({ turn: turnOf(f.turn), kind: kindOf(f.kind), note: clip(f.note, 600), earlier: clip(f.earlier, 800), cite: clip(f.cite, 120) }));
    s.review = { summary: clip(reply && reply.summary, 1200), findings, at: new Date().toISOString() };
    return s.review;
  }

  return { NOTE, OBJECTIONS, KINDS, QUESTION_SCHEMA, REVIEW_SCHEMA, list, find, start, personOf, record, questionMessages, reviewMessages, addQuestion, answer, storeReview, isDone, transcriptText };
});
