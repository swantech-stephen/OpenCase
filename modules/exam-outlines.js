// Examination outlines (#542): a direct or cross outline for each witness, built from the record. A direct outline
// asks open questions topic by topic, in date order, and lays the foundation for the exhibits the witness can
// identify; a cross outline asks short leading questions, one fact each, every one citing the exhibit page,
// chronology entry or discovery answer it comes from, and adds impeachment steps from contradictions found in the
// record. It also shows which case-board elements the witness can help prove. Pure logic shared by the browser and
// the tests; the window is in open-exam-outlines.js.
//
//   caseData.examOutlines = { [personId]: { kind: "direct"|"cross", checked: [qid], hidden: [qid],
//                                          added: [{ id, topic, text, source }], notes: { [qid]: text } } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExamOutlines = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => {
    if (!isNode) return self[name] || null;
    try { return require(`./${file}`); } catch (e) { return null; }
  };
  const str = v => (v == null ? "" : String(v));
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const norm = s => str(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const KINDS = ["direct", "cross"];
  const TESTIFY = new Set(["Party", "Witness", "Expert"]);
  const MAX_ADDED = 200;

  const CHECK = "An outline is a plan, not a script. The rules of evidence decide which questions are allowed: leading questions are usually allowed on cross but not on direct, and an exhibit has to be shown to be what it is before it is used. Check your court's rules and the judge's practices.";

  function hash(s) {
    let h = 5381;
    const t = str(s);
    for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  const copyOf = caseData => JSON.parse(JSON.stringify(caseData || {}));

  /** The saved state for one witness (never creates anything) */
  function saved(caseData, personId) {
    const all = caseData && caseData.examOutlines && typeof caseData.examOutlines === "object" ? caseData.examOutlines : {};
    const s = all[personId] && typeof all[personId] === "object" ? all[personId] : {};
    return {
      kind: KINDS.includes(s.kind) ? s.kind : "",
      checked: Array.isArray(s.checked) ? s.checked.map(str) : [],
      hidden: Array.isArray(s.hidden) ? s.hidden.map(str) : [],
      added: Array.isArray(s.added) ? s.added.filter(a => a && a.text) : [],
      notes: s.notes && typeof s.notes === "object" ? s.notes : {}
    };
  }

  function ensure(caseData, personId) {
    if (!caseData.examOutlines || typeof caseData.examOutlines !== "object") caseData.examOutlines = {};
    const next = saved(caseData, personId);
    caseData.examOutlines[personId] = next;
    return next;
  }

  /** The people who may testify (a copy; reading the case never changes it) */
  function witnesses(caseData) {
    const people = mod("people", "People");
    if (!people) return [];
    const copy = copyOf(caseData);
    const all = people.kept(copy);
    const likely = all.filter(p => TESTIFY.has(p.role));
    return likely.map(p => ({ id: p.id, name: p.name, role: p.role, kind: kindOf(caseData, p) }));
  }

  /** Cross for a party on the other side, direct for everyone else, unless the person chose */
  function defaultKind(caseData, person) {
    const sides = mod("party-side", "PartySide");
    const theirs = sides ? sides.theirSide(caseData.partyRole) : "Defendant";
    const word = norm(theirs);
    const info = caseData.caseInfo || {};
    const theirNames = str(info[word] || "").split(/\s*(?:[;,]|\band\b|&)\s*/).map(norm).filter(Boolean);
    const tags = [person.contact, person.organization, ...(person.aliases || [])].map(norm);
    if (person.role === "Party" && (tags.includes(word) || theirNames.includes(norm(person.name)))) return "cross";
    return "direct";
  }

  function kindOf(caseData, person) {
    return saved(caseData, person.id).kind || defaultKind(caseData, person);
  }


  /** A question with a stable id (its topic and text), so check-offs survive rebuilding the outline */
  const q = (topic, text, source = "") => ({ id: `q${hash(`${topic}\u0000${text}`)}`, topic, text, source });

  function directTopics(person, m, exhibits) {
    const out = [];
    out.push({ topic: "Who the witness is", questions: [
      q("Who the witness is", "Please tell the court your name."),
      q("Who the witness is", "How do you know the parties in this case?"),
      q("Who the witness is", "What do you do for a living?")
    ] });
    m.events.forEach(e => {
      const topic = `${e.date ? `${e.date}: ` : ""}${clip(e.text, 80)}`;
      const source = `Chronology ${e.number}`;
      out.push({ topic, source, questions: [
        q(topic, `${e.date ? `Directing your attention to ${e.date}, w` : "W"}here were you?`, source),
        q(topic, "What happened?", source),
        q(topic, "What did you see or hear?", source),
        q(topic, "What happened next?", source)
      ] });
    });
    exhibits.forEach(ex => {
      const topic = `Foundation: ${ex.label}`;
      const source = `${ex.label}${ex.pages.length ? `, pg ${ex.pages.slice(0, 6).join(", ")}` : ""}`;
      out.push({ topic, source, questions: [
        q(topic, `I'm showing you what has been marked ${ex.label}. Do you recognize it?`, source),
        q(topic, "What is it?", source),
        q(topic, "How do you recognize it?", source),
        q(topic, "Is it a fair and accurate copy of what it shows?", source)
      ] });
    });
    return out;
  }

  function crossTopics(person, m, exhibits, impeach) {
    const out = [];
    const facts = m.events.map(e => q("The facts", `${e.date ? `On ${e.date}, ` : ""}${clip(e.text, 160).replace(/[.!?…]+$/, "")}, correct?`, `Chronology ${e.number}`));
    if (facts.length) out.push({ topic: "The facts", questions: facts });
    const docs = [];
    exhibits.forEach(ex => {
      const pages = ex.pages.length ? ex.pages.slice(0, 4) : [0];
      pages.forEach(pg => {
        const where = pg ? `${ex.label}, page ${pg}` : ex.label;
        docs.push(q("The documents", `Please look at ${where}. You've seen this before, correct?`, where));
        docs.push(q("The documents", `And ${where} says what it says, correct?`, where));
      });
    });
    if (docs.length) out.push({ topic: "The documents", questions: docs });
    // Their sworn answers are the answers to what we served
    const answers = m.discovery.filter(d => /^Our /.test(d.label)).map(d => q("Their sworn answers", `In ${d.label}, the answer was “${clip(d.text, 140)}”. That was given under oath, correct?`, d.label));
    if (answers.length) out.push({ topic: "Their sworn answers", questions: answers });
    impeach.forEach(t => out.push({ topic: `Impeachment: ${clip(t.topic, 80)}`, source: t.source, impeachment: true,
      questions: [
        q(`Impeachment: ${t.topic}`, "Commit: you told this court the facts as you remember them, correct?", t.source),
        ...t.questions.map(text => q(`Impeachment: ${t.topic}`, text, t.source))
      ] }));
    return out;
  }

  /** The case-board elements this witness can help prove: [{ claim, element, status, covered }] */
  function coverage(copy, m) {
    const board = mod("case-board", "CaseBoard");
    if (!board || !board.proofChart) return [];
    let chart = [];
    try { chart = board.proofChart(copy); } catch (e) { return []; }
    const exLabels = m.exhibits.map(e => norm(e.label)).filter(Boolean);
    const evTexts = m.events.map(e => norm(e.text).slice(0, 40)).filter(t => t.length >= 8);
    const out = [];
    chart.forEach(c => (c.elements || []).forEach(el => {
      const support = [...(el.admissions || []), ...(el.exhibits || []), ...(el.facts || []), ...(el.discovery || [])].map(s => ` ${norm(s)} `);
      const covered = support.some(s => exLabels.some(l => s.includes(` ${l} `)) || evTexts.some(t => s.includes(t)));
      out.push({ claim: c.title || c.label || "", element: el.text, status: el.status, covered });
    }));
    return out;
  }

  /**
   * The outline for one witness, read from a copy:
   *   { person, kind, topics: [{ topic, source, impeachment, questions: [{ id, topic, text, source, done, note, added }] }],
   *     elements: [{ claim, element, status, covered }], counts: { questions, done } } | { error }
   */
  function build(caseData, personId, opts = {}) {
    const people = mod("people", "People");
    if (!people) return { error: "People isn't loaded." };
    const copy = copyOf(caseData);
    const person = people.kept(copy).find(p => p.id === personId || norm(p.name) === norm(personId));
    if (!person) return { error: `No witness "${personId}" in People.` };
    const kind = KINDS.includes(opts.kind) ? opts.kind : kindOf(copy, person);
    const m = people.mentions(copy, person);
    const exhibits = m.exhibits.filter(e => e.label);
    const contra = mod("contradictions", "Contradictions");
    let impeach = [];
    try { impeach = contra ? contra.outlineTopics(copy, person) : []; } catch (e) { impeach = []; }
    const topics = kind === "cross" ? crossTopics(person, m, exhibits, impeach) : directTopics(person, m, exhibits);
    if (kind === "direct" && impeach.length) {
      topics.push({ topic: "Draw the sting", impeachment: true, questions: impeach.map(t => q("Draw the sting", `Explain the difference: ${clip(t.topic, 140)}`, t.source)) });
    }
    const s = saved(copy, person.id);
    const hidden = new Set(s.hidden), done = new Set(s.checked);
    s.added.forEach(a => {
      let t = topics.find(x => x.topic === a.topic);
      if (!t) { t = { topic: a.topic || "Added", questions: [] }; topics.push(t); }
      t.questions.push({ id: str(a.id), topic: t.topic, text: str(a.text), source: str(a.source), added: true });
    });
    topics.forEach(t => {
      const seen = new Set();
      t.questions = t.questions.filter(x => !hidden.has(x.id) && !seen.has(x.id) && seen.add(x.id))
        .map(x => ({ ...x, done: done.has(x.id), note: str(s.notes[x.id]) }));
    });
    const kept = topics.filter(t => t.questions.length);
    const all = kept.flatMap(t => t.questions);
    return {
      person: { id: person.id, name: person.name, role: person.role },
      kind, topics: kept,
      elements: coverage(copy, m),
      counts: { questions: all.length, done: all.filter(x => x.done).length }
    };
  }

  function setKind(caseData, personId, kind) {
    if (!KINDS.includes(kind)) return { error: `The kind is "direct" or "cross".` };
    ensure(caseData, personId).kind = kind;
    return { kind };
  }

  function check(caseData, personId, qid, done = true) {
    const s = ensure(caseData, personId);
    s.checked = s.checked.filter(x => x !== qid);
    if (done) s.checked.push(str(qid));
    return { done: Boolean(done) };
  }

  function note(caseData, personId, qid, text) {
    const s = ensure(caseData, personId);
    const t = str(text).trim().slice(0, 1000);
    if (t) s.notes[qid] = t; else delete s.notes[qid];
    return { note: t };
  }

  function addQuestion(caseData, personId, { topic, text, source } = {}) {
    const t = str(text).trim().slice(0, 600);
    if (!t) return { error: "The question is empty." };
    const s = ensure(caseData, personId);
    if (s.added.length >= MAX_ADDED) return { error: `An outline holds at most ${MAX_ADDED} added questions.` };
    const top = str(topic).trim().slice(0, 120) || "Added";
    const id = `a${hash(`${top}\u0000${t}`)}`;
    if (s.added.some(a => a.id === id)) return { question: s.added.find(a => a.id === id), duplicate: true };
    const added = { id, topic: top, text: t, source: str(source).trim().slice(0, 200) };
    s.added.push(added);
    s.hidden = s.hidden.filter(x => x !== id);
    return { question: added };
  }

  /** Remove a question: an added one is deleted, a built one is hidden (rebuilding won't bring it back) */
  function removeQuestion(caseData, personId, qid) {
    const s = ensure(caseData, personId);
    const before = s.added.length;
    s.added = s.added.filter(a => a.id !== qid);
    if (s.added.length === before && !s.hidden.includes(qid)) s.hidden.push(str(qid));
    s.checked = s.checked.filter(x => x !== qid);
    delete s.notes[qid];
    return { removed: qid };
  }

  function restoreAll(caseData, personId) {
    ensure(caseData, personId).hidden = [];
    return { restored: true };
  }

  /** Plain text for the agent or a copy */
  function text(outline) {
    if (!outline || outline.error) return outline ? outline.error : "";
    const lines = [`${outline.kind === "cross" ? "Cross" : "Direct"} examination of ${outline.person.name}`];
    outline.topics.forEach(t => {
      lines.push("", `${t.topic}${t.source ? ` (${t.source})` : ""}`);
      t.questions.forEach(x => lines.push(`- [${x.id}] ${x.done ? "(asked) " : ""}${x.text}${x.source && x.source !== t.source ? ` [${x.source}]` : ""}${x.note ? ` Note: ${x.note}` : ""}`));
    });
    const els = outline.elements.filter(e => e.covered);
    if (els.length) lines.push("", "Helps prove:", ...els.map(e => `- ${e.claim ? `${e.claim}: ` : ""}${e.element}`));
    return lines.join("\n");
  }

  /** A printable outline */
  function html(outline, caseTitle = "") {
    if (!outline || outline.error) return "";
    const kind = outline.kind === "cross" ? "Cross examination" : "Direct examination";
    const topics = outline.topics.map(t => `<h2>${esc(t.topic)}${t.source ? ` <small>(${esc(t.source)})</small>` : ""}</h2>
<ol>${t.questions.map(x => `<li>${x.done ? "☑" : "☐"} ${esc(x.text)}${x.source && x.source !== t.source ? ` <small>[${esc(x.source)}]</small>` : ""}${x.note ? `<br><em>${esc(x.note)}</em>` : ""}</li>`).join("")}</ol>`).join("\n");
    const els = outline.elements.filter(e => e.covered);
    return `<h1>${esc(kind)} of ${esc(outline.person.name)}</h1>
${caseTitle ? `<p>${esc(caseTitle)}</p>` : ""}
${topics || "<p>No questions yet.</p>"}
${els.length ? `<h2>Elements this witness helps prove</h2><ul>${els.map(e => `<li>${esc(e.claim ? `${e.claim}: ` : "")}${esc(e.element)}</li>`).join("")}</ul>` : ""}`;
  }

  return { CHECK, KINDS, witnesses, defaultKind, kindOf, saved, build, setKind, check, note, addQuestion, removeQuestion, restoreAll, text, html, hash };
});
