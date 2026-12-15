// Case interview: the person tells what happened and the AI asks follow-up questions one at a time, the way a
// careful direct examination would (when exactly, where, who was there, what was said, how do you know, what
// proves it, what happened next), finishing one event before the next. As answers come in it suggests facts,
// people, evidence to collect and money lost, in the person's own words; nothing goes into the case until they
// add it. It asks about facts only: never which claims they have, their chances, or what they should do.
//
//   caseData.interview = { turns: [{ role: "q"|"a", text, why, topic, at }], unclear: [text],
//                          suggestions: [{ id, kind: "fact"|"person"|"evidence"|"damage", status, ...fields }],
//                          toCollect: [{ id, what, whoHas, forFact }], finished }
//   CaseInterview.state / FIRST_QUESTION / SCHEMA / messages / normalize / answer / record / pending /
//   accept / dismiss / skip / restart / transcript / answersText
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseInterview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const People = () => need("People", "./people");
  const Damages = () => need("Damages", "./damages");
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  // Letters and digits of any script, accents dropped, so "Núñez" and Chinese or Arabic answers compare properly
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const KINDS = ["fact", "person", "evidence", "damage"];
  const SOURCES = ["firsthand", "told", "unsure"];
  const MAX_TURNS = 400;
  let seq = 0;
  const newId = () => `int-${Date.now().toString(36)}-${(seq++).toString(36)}`;

  const FIRST_QUESTION = "Tell me what happened, in your own words, from the beginning. Take as long as you need; I'll ask about the details afterwards.";

  function state(caseData) {
    const s = caseData.interview && typeof caseData.interview === "object" ? caseData.interview : (caseData.interview = {});
    if (!Array.isArray(s.turns)) s.turns = [];
    if (!Array.isArray(s.unclear)) s.unclear = [];
    if (!Array.isArray(s.suggestions)) s.suggestions = [];
    if (!Array.isArray(s.toCollect)) s.toCollect = [];
    s.finished = Boolean(s.finished);
    if (!s.turns.length) s.turns.push({ role: "q", text: FIRST_QUESTION, why: "", topic: "", at: Date.now() });
    return s;
  }

  const lastQuestion = s => [...s.turns].reverse().find(t => t.role === "q") || null;
  const answersText = s => s.turns.filter(t => t.role === "a").map(t => t.text).join("\n");

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "case_interview", strict: true,
      schema: {
        type: "object", additionalProperties: false,
        required: ["question", "why", "topic", "facts", "people", "evidence", "damages", "unclear", "finished"],
        properties: {
          question: { type: "string", description: "The next single question to ask; empty only when finished" },
          why: { type: "string", description: "A few words on what the question pins down, e.g. 'the exact date'" },
          topic: { type: "string", description: "The event being asked about, a few words" },
          facts: { type: "array", items: { type: "object", additionalProperties: false, required: ["date", "event", "quote", "source"], properties: {
            date: { type: "string", description: "YYYY-MM-DD, YYYY-MM or YYYY if the person gave it, else empty" },
            event: { type: "string", description: "One fact, first person, as the person told it" },
            quote: { type: "string", description: "The person's words this comes from, copied exactly from their answers" },
            source: { type: "string", enum: SOURCES, description: "firsthand if they saw or heard it themselves, told if someone told them" } } } },
          people: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "role", "how"], properties: {
            name: { type: "string" }, role: { type: "string", description: "Party, Witness, Organization or Other" },
            how: { type: "string", description: "How they are involved, in a few words" } } } },
          evidence: { type: "array", items: { type: "object", additionalProperties: false, required: ["what", "whoHas", "forFact"], properties: {
            what: { type: "string", description: "A document, message, photo, record or thing the person mentioned" },
            whoHas: { type: "string", description: "Who has it now, if said" },
            forFact: { type: "string", description: "What it would show, a few words" } } } },
          damages: { type: "array", items: { type: "object", additionalProperties: false, required: ["description", "amount", "date"], properties: {
            description: { type: "string" }, amount: { type: "string", description: "The amount as the person said it" }, date: { type: "string" } } } },
          unclear: { type: "array", items: { type: "string" }, description: "Points still vague or not lining up, to come back to (the whole list, replacing the last one)" },
          finished: { type: "boolean", description: "True only when every event has been covered in detail" }
        }
      }
    }
  };

  function messages(caseData, { today = new Date().toISOString().slice(0, 10), maxTurns = 60 } = {}) {
    const s = state(caseData);
    const info = caseData.caseInfo || {};
    const known = (Array.isArray(caseData.timeline) ? caseData.timeline : []).slice(-60)
      .map(e => `- ${str(e.date) || "no date"}: ${clip(str(e.event).replace(/#\[[^\]]*\]/g, ""), 180)}`).join("\n");
    const people = People().kept(caseData).map(p => `- ${p.name} (${p.role})`).join("\n");
    const earlier = s.turns.length > maxTurns ? s.turns.length - maxTurns : 0;
    const convo = s.turns.slice(earlier).map(t => `${t.role === "q" ? "INTERVIEWER" : "PERSON"}: ${t.text}`).join("\n\n");
    const pendingFacts = s.suggestions.filter(x => x.kind === "fact" && x.status !== "dismissed").map(x => `- ${x.event}`).join("\n");
    return [
      { role: "system", content: [
        "You interview a person about what happened to them, to get the facts of their dispute down accurately and in detail. You are not a lawyer and you give no legal advice.",
        "Ask ONE short, plain question at a time. Be patient and neutral; never lead, never suggest an answer, never judge.",
        "Go event by event, in order. For each event, pin down what a careful direct examination would: when exactly (date, time), where, who was there, what each person did, what was said (word for word if they remember), how the person knows (saw or heard it themselves, or was told, and by whom), what record or proof exists (texts, emails, photos, receipts, documents, witnesses) and who has it now, and what happened next. Then move to the next event.",
        "When an answer is vague, contradicts an earlier one, or doesn't fit the dates, ask about it plainly. Keep the list of open points in unclear.",
        "Ask about money lost or spent because of what happened, with amounts and dates, once the events are covered.",
        "Never tell the person what claims they have, whether they will win, what the law says, or what they should do. If they ask, say that's a question for a lawyer or their court's self-help center, and go on with the facts.",
        "With each question, give back what the LAST answer added: facts (each with the person's exact words in quote; only what they said), people named, evidence mentioned, money lost. Don't repeat items already suggested or already in the case.",
        "Set finished true only when every event has been covered in this detail and nothing is left in unclear; then question is a short thank-you.",
        `Today is ${today}. Relative dates count from the last date the person gave.`,
        info.plaintiff || info.defendant ? `The case: ${str(info.plaintiff) || "plaintiff"} v. ${str(info.defendant) || "defendant"}.` : ""
      ].filter(Boolean).join("\n") },
      { role: "user", content: [
        known ? `Already in the chronology:\n${known}` : "",
        people ? `People already in the case:\n${people}` : "",
        pendingFacts ? `Already suggested from this interview:\n${pendingFacts}` : "",
        s.unclear.length ? `Open points so far:\n${s.unclear.map(u => `- ${u}`).join("\n")}` : "",
        `${earlier ? `(The first ${earlier} turns are left out.)\n` : ""}The interview so far:\n${convo}`
      ].filter(Boolean).join("\n\n") }
    ];
  }

  const isoish = d => (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(str(d).trim()) ? str(d).trim() : "");

  /** The model's reply, cleaned: facts kept only when their quote is really in the person's answers */
  function normalize(caseData, reply) {
    const s = state(caseData);
    const said = norm(answersText(s));
    const r = reply && typeof reply === "object" ? reply : {};
    const have = new Set(s.suggestions.map(x => `${x.kind}:${norm(x.event || x.name || x.what || x.description)}`));
    const inCase = new Set((caseData.timeline || []).map(e => norm(e.event)));
    const fresh = (kind, key) => { const k = `${kind}:${norm(key)}`; if (!norm(key) || have.has(k)) return false; have.add(k); return true; };
    const facts = (Array.isArray(r.facts) ? r.facts : []).map(f => ({
      kind: "fact", date: isoish(f.date), event: clip(f.event, 400), quote: clip(f.quote, 600),
      source: SOURCES.includes(f.source) ? f.source : "unsure"
    })).filter(f => f.event && f.quote && said.includes(norm(f.quote)) && !inCase.has(norm(f.event)) && fresh("fact", f.event));
    const known = People().list(caseData).flatMap(p => [p.name, ...(p.aliases || [])]).map(norm);
    const people = (Array.isArray(r.people) ? r.people : []).map(p => ({
      kind: "person", name: clip(p.name, 120), role: People().ROLES.includes(p.role) ? p.role : "Witness", how: clip(p.how, 200)
    })).filter(p => p.name && said.includes(norm(p.name).split(" ")[0]) && !known.includes(norm(p.name)) && fresh("person", p.name));
    const evidence = (Array.isArray(r.evidence) ? r.evidence : []).map(e => ({
      kind: "evidence", what: clip(e.what, 200), whoHas: clip(e.whoHas, 120), forFact: clip(e.forFact, 200)
    })).filter(e => e.what && fresh("evidence", e.what));
    const damages = (Array.isArray(r.damages) ? r.damages : []).map(d => ({
      kind: "damage", description: clip(d.description, 300), amount: clip(d.amount, 40), date: isoish(d.date)
    })).filter(d => d.description && Damages().parseAmount(d.amount) && fresh("damage", d.description));
    return {
      question: clip(r.question, 600), why: clip(r.why, 120), topic: clip(r.topic, 120),
      suggestions: [...facts, ...people, ...evidence, ...damages],
      unclear: Array.isArray(r.unclear) ? r.unclear.map(u => clip(u, 240)).filter(Boolean).slice(0, 30) : null,
      finished: Boolean(r.finished)
    };
  }

  /** The person's answer to the question on screen */
  function answer(caseData, text) {
    const s = state(caseData);
    const t = str(text).trim();
    if (!t) return { error: "Type or say an answer first." };
    if (s.turns.length >= MAX_TURNS) return { error: "This interview is very long. Add what you need, then start a new one." };
    s.turns.push({ role: "a", text: t.slice(0, 20000), at: Date.now() });
    s.finished = false;
    return { ok: true };
  }

  /** The model's next question and what the last answer added */
  function record(caseData, reply) {
    const s = state(caseData);
    const n = normalize(caseData, reply);
    const added = n.suggestions.map(x => ({ id: newId(), status: "pending", ...x }));
    s.suggestions.push(...added);
    if (n.unclear) s.unclear = n.unclear;
    s.finished = n.finished;
    const q = n.question || (n.finished ? "Thank you. That covers what you've told me." : "");
    if (q) s.turns.push({ role: "q", text: q, why: n.why, topic: n.topic, at: Date.now() });
    return { question: q, why: n.why, topic: n.topic, added, finished: n.finished };
  }

  /** "Skip" or "I don't know" counts as an answer, so the interviewer moves on */
  function skip(caseData, dontKnow = false) {
    return answer(caseData, dontKnow ? "I don't know." : "(Skipped. Please ask about something else.)");
  }

  const pending = (caseData, kind) => state(caseData).suggestions.filter(x => x.status === "pending" && (!kind || x.kind === kind));

  /** Adds a suggestion to the case: fact → chronology, person → People, evidence → To collect, damage → Damages */
  function accept(caseData, id) {
    const s = state(caseData);
    const x = s.suggestions.find(y => y.id === id);
    if (!x) return { error: "That suggestion isn't in this interview." };
    if (x.status !== "pending") return { error: `That suggestion was already ${x.status}.` };
    if (x.kind === "fact") {
      if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
      const note = x.source === "told" ? " (I was told this.)" : "";
      caseData.timeline.push({ date: x.date, event: `${x.event}${note}`, status: "Pending" });
    } else if (x.kind === "person") {
      const r = People().add(caseData, { name: x.name, role: x.role, notes: x.how });
      if (r.error) return r;
    } else if (x.kind === "evidence") {
      s.toCollect.push({ id: newId(), what: x.what, whoHas: x.whoHas, forFact: x.forFact, done: false });
    } else if (x.kind === "damage") {
      const r = Damages().addLine(caseData, { description: x.description, amount: x.amount, date: x.date, category: "Other" });
      if (r.error) return r;
    }
    x.status = "added";
    return { ok: true, suggestion: x };
  }

  function dismiss(caseData, id) {
    const x = state(caseData).suggestions.find(y => y.id === id);
    if (!x || x.status !== "pending") return false;
    x.status = "dismissed";
    return true;
  }

  function setCollected(caseData, id, done = true) {
    const item = state(caseData).toCollect.find(y => y.id === id);
    if (!item) return false;
    item.done = Boolean(done);
    return true;
  }

  /** Starts over; what was already added to the case stays there */
  function restart(caseData) {
    const keep = state(caseData).toCollect;
    caseData.interview = { toCollect: keep };
    return state(caseData);
  }

  function transcript(caseData) {
    const s = state(caseData);
    return s.turns.map(t => `${t.role === "q" ? "Q" : "A"}: ${t.text}`).join("\n\n");
  }

  return { KINDS, SOURCES, FIRST_QUESTION, SCHEMA, state, lastQuestion, answersText, messages, normalize, answer, record, skip,
    pending, accept, dismiss, setCollected, restart, transcript };
});
