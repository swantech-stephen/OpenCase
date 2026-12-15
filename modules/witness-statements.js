// Witness statements (issue #364): an interview sheet per person in People, with questions drawn from the
// chronology facts and exhibits that mention them, and a declaration they can sign built from their answers in
// their own words: numbered paragraphs, the exhibits they can identify, the court's declaration wording (from the
// same rules the custody declarations use, with a note to check it where it isn't known), and sent/signed tracking.
// Each paragraph keeps the chronology facts it supports.
//   caseData.statements = [{ id, personId, questions: [{ q, a, facts: [key], exhibits: [label] }],
//                            paragraphs: [{ text, facts: [key], exhibits: [label] }], status, sentAt, signedAt, signedExhibit }]
//   A fact key is the start of the fact's text, so it survives the chronology being re-sorted.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WitnessStatements = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const People = () => need("People", "./people");
  const str = v => (v == null ? "" : String(v));
  const clean = t => str(t).replace(/\s*#\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  const STATUSES = ["draft", "sent", "signed"];
  const MAX_QUESTIONS = 40;
  let seq = 0;

  const factKey = text => clean(text).toLowerCase().slice(0, 80);

  /** The chronology fact a key points at now: { number, date, text } or null */
  function factOf(caseData, key) {
    const list = caseData.timeline || [];
    const i = list.findIndex(e => e && factKey(e.event || e.description) === key);
    return i < 0 ? null : { number: i + 1, date: str(list[i].date), text: clean(list[i].event || list[i].description) };
  }

  function all(caseData) {
    if (!Array.isArray(caseData.statements)) caseData.statements = [];
    return caseData.statements;
  }

  const personOf = (caseData, id) => People().list(caseData).find(p => p.id === id) || null;

  /** The questions to cover, from what the case file says about the person */
  function suggestedQuestions(caseData, person) {
    const m = People().mentions(caseData, person);
    const out = [
      { q: "Please state your full name, and where you live or work.", facts: [], exhibits: [] },
      { q: `How do you know the people in this case${person.role ? ` (you are listed as: ${person.role})` : ""}?`, facts: [], exhibits: [] }
    ];
    m.events.forEach(e => {
      const fact = (caseData.timeline || [])[e.number - 1];
      out.push({ q: `${e.date ? `On or about ${e.date}: ` : ""}"${clean(fact && (fact.event || fact.description)) || e.text}". What did you see, hear or do? How do you know?`, facts: [factKey(fact && (fact.event || fact.description))], exhibits: [] });
    });
    m.exhibits.forEach(x => {
      out.push({ q: `Look at ${x.label}${x.pages.length ? ` (page ${x.pages.join(", ")})` : ""}. Do you recognize it? What is it, and how do you know?`, facts: [], exhibits: [x.label] });
    });
    out.push({ q: "Is there anything else you saw or heard that matters here?", facts: [], exhibits: [] });
    return out.slice(0, MAX_QUESTIONS).map(q => ({ ...q, a: "" }));
  }

  /** This person's statement, made (with the suggested questions) on first use */
  function forPerson(caseData, personId) {
    let s = all(caseData).find(x => x.personId === personId);
    if (s) return s;
    const person = personOf(caseData, personId);
    if (!person) return null;
    s = { id: `stm-${Date.now().toString(36)}-${(seq++).toString(36)}`, personId, questions: suggestedQuestions(caseData, person), paragraphs: [], status: "draft", sentAt: "", signedAt: "", signedExhibit: "" };
    all(caseData).push(s);
    return s;
  }

  /** Adds the suggested questions the sheet doesn't have yet (after the case grows); returns how many */
  function refreshQuestions(caseData, s) {
    const person = personOf(caseData, s.personId);
    if (!person) return 0;
    const have = new Set(s.questions.map(q => q.q));
    const extra = suggestedQuestions(caseData, person).filter(q => !have.has(q.q));
    const last = s.questions.length && /anything else/i.test(s.questions[s.questions.length - 1].q) ? s.questions.pop() : null;
    s.questions.push(...extra.filter(q => !/anything else/i.test(q.q)));
    if (last) s.questions.push(last);
    return extra.filter(q => !/anything else/i.test(q.q)).length;
  }

  function addQuestion(s, q) {
    const text = clean(q);
    if (!text || s.questions.length >= MAX_QUESTIONS * 2) return null;
    const item = { q: text, a: "", facts: [], exhibits: [] };
    s.questions.push(item);
    return item;
  }

  /** One paragraph per answer, in the witness's words as given (first person), carrying the facts and exhibits */
  function paragraphsFromAnswers(s) {
    return s.questions.filter(q => str(q.a).trim()).map(q => ({ text: str(q.a).trim(), facts: q.facts.slice(), exhibits: q.exhibits.slice() }));
  }

  // --- Optional AI tidy-up: same words, numbered paragraphs, no new facts ---------------------------------------
  const SCHEMA = { type: "json_schema", json_schema: { name: "witness_paragraphs", strict: true, schema: { type: "object", additionalProperties: false, properties: {
    paragraphs: { type: "array", items: { type: "object", additionalProperties: false, properties: { text: { type: "string" }, answers: { type: "array", items: { type: "integer" } } }, required: ["text", "answers"] } }
  }, required: ["paragraphs"] } } };

  function draftMessages(caseData, s) {
    const person = personOf(caseData, s.personId) || { name: "the witness" };
    const answered = s.questions.map((q, i) => ({ n: i + 1, q: q.q, a: str(q.a).trim() })).filter(x => x.a);
    return [
      { role: "system", content: [
        `Turn ${person.name}'s interview answers into numbered paragraphs for a declaration in the first person ("I saw…").`,
        "Use their own words and facts only: do not add, strengthen, soften or guess anything, and keep their uncertainty (\"I think\", \"about\").",
        "One topic per paragraph, in time order. Fix only grammar, and say who and when where the answer makes it clear.",
        "Leave out anything they didn't see, hear or do themselves unless they say how they know it. For each paragraph list the answer numbers it came from."
      ].join(" ") },
      { role: "user", content: answered.map(x => `${x.n}. Q: ${x.q}\nA: ${x.a}`).join("\n\n") }
    ];
  }

  /** The model's paragraphs, each carrying the facts and exhibits of the answers it came from */
  function normalizeDraft(s, raw) {
    if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = need("DocBrowser", "./doc-browser").jsonIn(raw); } }
    const list = raw && Array.isArray(raw.paragraphs) ? raw.paragraphs : [];
    return list.map(p => {
      if (typeof p === "string") p = { text: p, answers: [] };
      if (!p || typeof p !== "object") return { text: "" };
      // 3, "3" or "Answer 3"; a single number instead of a list too
      const nums = (Array.isArray(p.answers) ? p.answers : [p.answers]).map(n => Number((/\d+/.exec(str(n)) || [])[0]));
      const from = [...new Set(nums)].map(n => s.questions[n - 1]).filter(Boolean);
      return { text: str(p.text).trim(), facts: [...new Set(from.flatMap(q => q.facts))], exhibits: [...new Set(from.flatMap(q => q.exhibits))] };
    }).filter(p => p.text);
  }

  function setStatus(s, status, date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)) {
    if (!STATUSES.includes(status)) return false;
    s.status = status;
    if (status === "sent" && !s.sentAt) s.sentAt = date;
    if (status === "signed") { s.signedAt = date; if (!s.sentAt) s.sentAt = date; }
    return true;
  }

  /** The declaration's parts: { name, opening, paragraphs: [text], exhibits: [label], sworn, notary, unchecked } */
  function declaration(caseData, s) {
    const person = personOf(caseData, s.personId) || { name: "" };
    let r = null;
    try { r = need("Custody", "./custody").rules(caseData); } catch { r = null; }
    const sworn = r ? r.sworn : "I declare under penalty of perjury that the foregoing is true and correct.";
    const paragraphs = (s.paragraphs.length ? s.paragraphs : paragraphsFromAnswers(s)).map(p => p.text);
    const exhibits = [...new Set((s.paragraphs.length ? s.paragraphs : paragraphsFromAnswers(s)).flatMap(p => p.exhibits))];
    return {
      name: person.name,
      opening: `I, ${person.name || "[name]"}, declare as follows:`,
      first: "I am over eighteen years old. I have personal knowledge of the facts in this declaration, and if called as a witness I could and would testify to them.",
      paragraphs, exhibits, sworn,
      notary: !!(r && r.notary),
      unchecked: !r || /\[check/i.test(sworn)
    };
  }

  /** Which statements back a chronology fact: [{ personId, paragraph number }] */
  function supporting(caseData, factText) {
    const key = factKey(factText);
    const out = [];
    // the same paragraphs the declaration prints: the tidied ones, else one per answer
    all(caseData).forEach(s => (s.paragraphs.length ? s.paragraphs : paragraphsFromAnswers(s)).forEach((p, i) => { if (p.facts.includes(key)) out.push({ personId: s.personId, paragraph: i + 2, status: s.status }); }));
    return out;
  }

  return { STATUSES, factKey, factOf, all, forPerson, suggestedQuestions, refreshQuestions, addQuestion, paragraphsFromAnswers, SCHEMA, draftMessages, normalizeDraft, setStatus, declaration, supporting };
});
