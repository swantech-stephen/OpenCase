// OSINT deep profile (issue #279): a person's saved findings (public records, social posts, captured pages) set
// against what they said under oath or in their answers. The AI proposes conflicts; only those citing a real
// finding and a real statement, with both quotes found word for word, are kept on the person.
//
//   RecordConflicts.testimony(caseData, person) -> their statements [{ cite, who, text }]
//   RecordConflicts.findings(caseData, person)  -> their findings as statements [{ cite, id, text }]
//   RecordConflicts.messages(caseData, person)  -> chat messages asking for { conflicts: [...] }
//   RecordConflicts.accept(caseData, person, reply) -> { added, dropped } (stored in person.recordConflicts)
//
// Pure logic with no DOM code (shared with the tests); the browser gets window.RecordConflicts.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RecordConflicts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const contra = () => (isNode ? require("./contradictions") : self.Contradictions);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const norm = s => str(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9']+/g, " ").trim();
  const key = c => str(c).trim().toLowerCase().replace(/\s+/g, " ");

  const names = person => [person.name, ...(Array.isArray(person.aliases) ? person.aliases : [])].map(n => norm(n)).filter(n => n.length > 2);

  /** What the person said: their deposition testimony, and for a party, their answers */
  function testimony(caseData, person) {
    if (!person) return [];
    const who = names(person);
    const party = person.role === "Party" || person.role === "Organization";
    return contra().statements(caseData).filter(s => s.side === "theirs" && (
      (/deposition$/.test(s.who) && who.some(n => norm(s.who).startsWith(n))) || (party && /^their answer/.test(s.who))
    )).map(s => ({ cite: s.cite, who: s.who, text: s.text }));
  }

  /** The person's findings, with the text of a captured page when there is one */
  function findings(caseData, person) {
    const list = person && Array.isArray(person.records) ? person.records : [];
    const exhibits = docs().exhibits(caseData);
    return list.map((r, i) => {
      const ex = r.exhibit && exhibits.find(e => e.id === r.exhibit);
      const page = ex && ex.pages && ex.pages[0];
      const captured = page ? clip(page.rawText || page.textExtract || "", 1500) : "";
      return { cite: `Finding ${i + 1}`, id: r.id, text: [r.title, r.summary, r.source && `(source: ${r.source}${r.at ? `, found ${str(r.at).slice(0, 10)}` : ""})`, captured && `Captured page: ${captured}`].filter(Boolean).join(" ") };
    });
  }

  const SCHEMA = {
    type: "object", additionalProperties: false, required: ["conflicts"],
    properties: { conflicts: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["finding", "findingQuote", "statement", "statementQuote", "why"],
      properties: {
        finding: { type: "string", description: "e.g. Finding 2" },
        findingQuote: { type: "string", description: "Words copied exactly from the finding" },
        statement: { type: "string", description: "The statement's citation exactly as given, e.g. Exhibit 4, Pg 12" },
        statementQuote: { type: "string", description: "Words copied exactly from the statement" },
        why: { type: "string", description: "One sentence: how they conflict" }
      } } } }
  };

  function messages(caseData, person) {
    const said = testimony(caseData, person), found = findings(caseData, person);
    return [
      { role: "system", content: `You compare what ${person.name} said under oath or in their answers with what public records and their own posts show. ` +
        "List only real conflicts: a finding that shows a statement is false or incomplete. Quote both word for word, cite them exactly as given, and add nothing that isn't in the text. " +
        "A name match in a public record isn't proof it's the same person: say so in why when it matters. An empty list is a correct answer." },
      { role: "user", content: `WHAT ${person.name.toUpperCase()} SAID:\n${said.map(s => `[${s.cite}] (${s.who}) ${s.text}`).join("\n") || "(nothing)"}\n\nFINDINGS:\n${found.map(f => `[${f.cite}] ${f.text}`).join("\n") || "(nothing)"}` }
    ];
  }

  const quoted = (text, quote) => { const q = norm(quote); return q.length >= 3 && norm(text).includes(q); };

  /** Keeps conflicts with real citations and word-for-word quotes, once each; stores them on the person */
  function accept(caseData, person, reply) {
    const said = new Map(testimony(caseData, person).map(s => [key(s.cite), s]));
    const found = new Map(findings(caseData, person).map(f => [key(f.cite), f]));
    if (!Array.isArray(person.recordConflicts)) person.recordConflicts = [];
    const have = new Set(person.recordConflicts.map(c => `${c.findingId}|${key(c.statement)}`));
    const added = [], dropped = [];
    (reply && Array.isArray(reply.conflicts) ? reply.conflicts : []).forEach(c => {
      const f = found.get(key(c.finding)), s = said.get(key(c.statement).replace(/^\[|\]$/g, ""));
      if (!f || !s) return dropped.push(`Unknown citation: ${str(c.finding)} / ${str(c.statement)}`);
      if (!quoted(f.text, c.findingQuote) || !quoted(s.text, c.statementQuote)) return dropped.push(`Quote not found word for word in ${quoted(f.text, c.findingQuote) ? s.cite : f.cite}`);
      const k = `${f.id}|${key(s.cite)}`;
      if (have.has(k)) return dropped.push(`Already found: ${f.cite} / ${s.cite}`);
      have.add(k);
      const conflict = { id: `rc-${Date.now().toString(36)}-${person.recordConflicts.length}`, findingId: f.id, findingQuote: clip(c.findingQuote, 400),
        statement: s.cite, who: s.who, statementQuote: clip(c.statementQuote, 400), why: clip(c.why, 400), found: new Date().toISOString() };
      person.recordConflicts.push(conflict);
      added.push(conflict);
    });
    return { added, dropped };
  }

  return { testimony, findings, SCHEMA, messages, accept };
});
