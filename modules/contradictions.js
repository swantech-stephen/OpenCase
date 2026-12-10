// Contradiction finder (issue #214): their statements (discovery answers, admissions and denials, their answer,
// deposition testimony) set against the evidence (exhibit pages, the chronology), for impeachment. The AI
// proposes pairs; only pairs whose citations exist in the case and whose quotes appear word for word in the cited
// text are kept. Pure logic shared by the browser and the tests.
//
//   Contradictions.statements(caseData)        -> [{ cite, who, side: "theirs" | "evidence", text }]
//   Contradictions.batches(caseData, opts)     -> [{ theirs, evidence }] sized for one AI call each
//   Contradictions.messages(caseData, batch)   -> chat messages asking for { findings: [...] }
//   Contradictions.accept(caseData, reply, statements) -> { added: [finding], dropped: [reason] } (stored in caseData.contradictions)
//   Contradictions.toBoard(caseData, finding)  -> puts both statements on the case board, linked "contradicts"
//   Contradictions.outlineTopics(caseData, person) -> deposition outline topics from the findings sent to that person
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Contradictions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const pageText = p => str(p && (p.rawText || p.textExtract || p.extractedText));
  const stripRefs = s => str(s).replace(/#\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").replace(/\s+/g, " ").trim();
  // Quotes are compared without case, punctuation, curly quotes or spacing
  const norm = s => str(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9']+/g, " ").trim();
  const key = c => str(c).trim().toLowerCase().replace(/\s+/g, " ");
  const newId = () => `con-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  const KINDS = [
    ["interrogatories", "Interrogatory"],
    ["documentRequests", "Request"],
    ["admissions", "RFA"]
  ];

  /** Every statement that can take part in a contradiction, with the citation the AI must use */
  function statements(caseData) {
    const out = [];
    const role = caseData.partyRole;
    // Their answers to our discovery
    KINDS.forEach(([list, word]) => {
      const seen = { n: 0 };
      (Array.isArray(caseData[list]) ? caseData[list] : []).forEach(item => {
        if (!item || typeof item !== "object" || !side().isOurs(item, role)) return;
        const n = Number(item.number) > 0 ? Number(item.number) : seen.n + 1;
        seen.n = n;
        const status = str(item.status);
        const response = str(item.response).trim();
        if (!response && !/^(Admitted|Denied)$/i.test(status)) return;
        const said = list === "admissions" && status ? `${status}${response ? `. ${response}` : ""}` : response;
        out.push({ cite: `Our ${word} ${n}`, who: "their answer", side: "theirs", text: `Request: ${clip(item.text, 300)} Their answer: ${clip(said, 1200)}` });
      });
    });
    // The chronology: a fact they denied or admitted is their statement; the rest is our account
    (Array.isArray(caseData.timeline) ? caseData.timeline : []).forEach((e, i) => {
      if (!e || typeof e !== "object") return;
      const text = stripRefs(e.event || e.description);
      if (!text) return;
      const status = str(e.status);
      const theirs = /^(Denied|Admitted)$/i.test(status);
      out.push({
        cite: `Fact ${i + 1}`, who: theirs ? `their answer: ${status.toLowerCase()}` : "the chronology", side: theirs ? "theirs" : "evidence",
        text: `${e.date ? `${e.date}: ` : ""}${clip(text, 600)}${theirs ? ` (They ${status.toLowerCase()} this${e.response ? `: ${clip(e.response, 400)}` : ""})` : ""}`
      });
    });
    // Their answer to the complaint
    const answer = docs().answer && docs().answer(caseData);
    if (answer && Array.isArray(answer.pages)) answer.pages.forEach((p, i) => {
      const text = pageText(p).trim();
      if (text) out.push({ cite: `Answer, Pg ${i + 1}`, who: "their answer", side: "theirs", text: clip(text, 2500) });
    });
    // Exhibits, page by page; a deposition transcript is testimony
    docs().exhibits(caseData).forEach((ex, i) => {
      const id = ex.id || `Exhibit ${i + 1}`;
      const depo = ex.deposition && ex.deposition.witness;
      (ex.pages || []).forEach((p, pi) => {
        const text = pageText(p).trim();
        if (!text) return;
        out.push({ cite: `${id}, Pg ${pi + 1}`, who: depo ? `${ex.deposition.witness}, deposition` : clip(ex.userDescription || ex.description || ex.sourceFile || id, 80), side: depo ? "theirs" : "evidence", text: clip(text, 2500) });
      });
    });
    return out;
  }

  /**
   * Batches for the AI: every batch has all of their statements (up to half the budget) and as many evidence
   * statements as fit in the rest, so each piece of evidence is compared with everything they said.
   */
  function batches(caseData, { budget = 24000, list = statements(caseData) } = {}) {
    const theirs = [], evidence = [];
    let used = 0;
    list.filter(s => s.side === "theirs").forEach(s => { if (used + s.text.length <= budget / 2) { theirs.push(s); used += s.text.length; } });
    const room = Math.max(2000, budget - used);
    const out = [];
    let cur = [], size = 0;
    list.filter(s => s.side === "evidence").forEach(s => {
      if (cur.length && size + s.text.length > room) { out.push(cur); cur = []; size = 0; }
      cur.push(s); size += s.text.length;
    });
    if (cur.length) out.push(cur);
    // Their statements can contradict each other too, so one batch even without evidence
    if (!out.length) out.push([]);
    return theirs.length ? out.map(ev => ({ theirs, evidence: ev })) : [];
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "contradictions",
      schema: {
        type: "object",
        properties: {
          findings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                a: { type: "object", properties: { cite: { type: "string" }, quote: { type: "string" } }, required: ["cite", "quote"] },
                b: { type: "object", properties: { cite: { type: "string" }, quote: { type: "string" } }, required: ["cite", "quote"] },
                why: { type: "string" },
                witness: { type: "string" }
              },
              required: ["a", "b", "why"]
            }
          }
        },
        required: ["findings"]
      }
    }
  };

  function messages(caseData, batch) {
    const line = s => `[${s.cite}] (${s.who}) ${s.text}`;
    return [
      {
        role: "system",
        content:
          "You find contradictions for impeachment in a lawsuit. A contradiction is two statements about the same fact that cannot both be true: " +
          "a date, amount, who did what, whether something happened or was received. Differences in wording, detail or opinion are not contradictions. " +
          "Statement a is always one of THEIR STATEMENTS; statement b is evidence or another of their statements. " +
          "Use each citation exactly as written in the square brackets, and quote the conflicting words exactly as they appear in that statement (a short phrase, not the whole text). " +
          "why is one plain sentence on how they conflict. witness is who made statement a, if known. " +
          "Return only real contradictions; an empty list is a good answer. Reply with JSON: {\"findings\": [{\"a\": {\"cite\", \"quote\"}, \"b\": {\"cite\", \"quote\"}, \"why\", \"witness\"}]}."
      },
      {
        role: "user",
        content: `THEIR STATEMENTS\n${batch.theirs.map(line).join("\n")}\n\nEVIDENCE\n${batch.evidence.length ? batch.evidence.map(line).join("\n") : "(none in this batch: compare their statements with each other)"}`
      }
    ];
  }

  /** Is the quote really in the statement? */
  function quoted(statement, quote) {
    const q = norm(quote);
    return q.length >= 3 && norm(statement.text).includes(q);
  }

  const pairKey = f => [key(f.a.cite), key(f.b.cite)].sort().join("|");

  /**
   * Keeps the AI's findings that cite real statements and quote them word for word, and that aren't already
   * stored. Adds them to caseData.contradictions; returns { added, dropped }.
   */
  function accept(caseData, reply, list = statements(caseData)) {
    const byCite = new Map(list.map(s => [key(s.cite), s]));
    const raw = reply && Array.isArray(reply.findings) ? reply.findings : Array.isArray(reply) ? reply : [];
    if (!Array.isArray(caseData.contradictions)) caseData.contradictions = [];
    const have = new Set(caseData.contradictions.map(pairKey));
    const added = [], dropped = [];
    raw.forEach(f => {
      const a = f && f.a && byCite.get(key(f.a.cite));
      const b = f && f.b && byCite.get(key(f.b.cite));
      if (!a || !b) return dropped.push(`Unknown citation: ${str(f && f.a && f.a.cite)} / ${str(f && f.b && f.b.cite)}`);
      if (a === b) return dropped.push(`Same statement twice: ${a.cite}`);
      if (!quoted(a, f.a.quote) || !quoted(b, f.b.quote)) return dropped.push(`Quote not found word for word in ${quoted(a, f.a.quote) ? b.cite : a.cite}`);
      const finding = {
        id: newId(),
        a: { cite: a.cite, quote: clip(f.a.quote, 400), who: a.who },
        b: { cite: b.cite, quote: clip(f.b.quote, 400), who: b.who },
        why: clip(f.why, 400),
        witness: clip(f.witness, 80),
        found: new Date().toISOString(),
        status: "open"
      };
      if (have.has(pairKey(finding))) return dropped.push(`Already found: ${a.cite} / ${b.cite}`);
      have.add(pairKey(finding));
      caseData.contradictions.push(finding);
      added.push(finding);
    });
    return { added, dropped };
  }

  const open = caseData => (Array.isArray(caseData.contradictions) ? caseData.contradictions : []).filter(f => f && f.status !== "dismissed");

  /**
   * Both statements on the case board, linked "contradicts" with the reason. A statement that isn't a board item
   * (an RFA, a page of their answer) goes on as a note with its quote. Returns { from, to, link } or { error }.
   */
  function toBoard(caseData, finding) {
    const B = board();
    const cardFor = s => {
      const hit = B.cardForRef(caseData, s.cite);
      if (!hit.error) return hit;
      const { card } = B.addNote(caseData, `${s.cite}: “${s.quote}”`);
      return { card, pages: [] };
    };
    const a = cardFor(finding.a), b = cardFor(finding.b);
    if (!a.card || !b.card) return { error: "Couldn't put them on the board." };
    const link = B.connect(caseData, b.card.id, a.card.id, "contradicts", { note: finding.why, pages: b.pages && b.pages.length ? b.pages : null });
    finding.onBoard = true;
    return { from: b.card, to: a.card, link };
  }

  /** The questions a finding becomes in a deposition outline */
  function outlineTopic(finding) {
    return {
      topic: finding.why || `${finding.a.cite} and ${finding.b.cite} conflict`,
      source: `${finding.a.cite}; ${finding.b.cite}`,
      questions: [
        `You said “${finding.a.quote}” (${finding.a.cite}). Is that true?`,
        `${finding.b.cite} says “${finding.b.quote}”. Is that accurate?`,
        "Which one is true, and why are they different?"
      ]
    };
  }

  function outlineTopics(caseData, person) {
    return open(caseData).filter(f => person && f.outlinePerson === person.id).map(outlineTopic);
  }

  return { statements, batches, messages, SCHEMA, quoted, accept, open, toBoard, outlineTopic, outlineTopics };
});
