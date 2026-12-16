// Depositions (issue #128): transcripts kept with their page:line references, searchable and quotable as
// "Smith Dep. 42:7–19", and outlines for deposing a person built from the case. Pure logic shared by the
// browser and the tests.
//
//   An exhibit is a transcript when ex.deposition = { witness, date }.
//   Depositions.lines(ex)                  -> [{ page, line, text, pdfPage }] parsed from the page text
//   Depositions.search(caseData, query)    -> line hits with their citation
//   Depositions.quote(caseData, id, from, to) -> { text, cite } for "42:7" .. "42:19"
//   Depositions.outlineHtml(caseData, person) -> a deposition outline drawn from the chronology, exhibits and discovery
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Depositions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const people = () => (isNode ? require("./people") : self.People);
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const clip = (v, n) => { const s = str(v).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const pageText = p => str(p && (p.rawText || p.textExtract || p.extractedText));

  const transcripts = caseData => docs().exhibits(caseData).filter(ex => ex.deposition && ex.deposition.witness);
  const find = (caseData, id) => transcripts(caseData).find(ex => str(ex.id).toLowerCase() === str(id).trim().toLowerCase());

  /**
   * The transcript's numbered lines. Each sheet's page number is a lone number (or "Page N") before its line 1;
   * without one, pages count on from the previous. Lines are the ones that start with their line number, in order.
   */
  function lines(ex) {
    const out = [];
    let page = 0, expected = 1, pending = null;
    (ex.pages || []).forEach((p, i) => {
      expected = 1;                                     // each sheet starts a transcript page
      for (const raw of pageText(p).split(/\r?\n/)) {
        const row = raw.trim();
        if (!row) continue;
        const pageWord = row.match(/^Page\s+(\d{1,4})$/i);
        const m = row.match(/^(\d{1,4})(?:\s+(.*))?$/);
        const n = m ? Number(m[1]) : NaN, text = m ? (m[2] || "").trim() : "";
        // OCR can drop a line or two (or their numbers): a slightly higher number with text is still the next line
        const skipped = m && text && expected > 1 && n > expected && n - expected <= 3 && n <= 30;
        if (!pageWord && m && (n === expected || skipped) && (expected > 1 || text)) {
          if (expected === 1) { page = pending != null ? pending : page + 1; pending = null; }
          out.push({ page, line: n, text, pdfPage: i + 1 });
          expected = n + 1;
        } else if (!pageWord && m && n === 1 && text) {   // line 1 again: the next transcript page on the same sheet
          page = pending != null ? pending : page + 1; pending = null;
          out.push({ page, line: 1, text, pdfPage: i + 1 });
          expected = 2;
        } else if (pageWord || (m && !text)) {
          pending = Number((pageWord || m)[1]);          // a page number, for the line 1 that follows
        } else if (out.length && out[out.length - 1].pdfPage === i + 1) {
          out[out.length - 1].text += ` ${row}`;         // a wrapped line
        }
      }
    });
    return out;
  }

  // "Smith" from "John Smith", "John Smith Jr.", "Smith, John" or "Dr. John Smith III"
  const SUFFIX = /^(jr|sr|ii|iii|iv|v|esq|md|phd|dds|cpa)\.?$/i;
  function lastName(witness) {
    const commaParts = str(witness).split(",").map(x => x.trim()).filter(Boolean);
    while (commaParts.length > 1 && SUFFIX.test(commaParts[commaParts.length - 1])) commaParts.pop();
    const words = s => s.split(/\s+/).filter(w => !SUFFIX.test(w));
    // "Smith, John" (or "Smith, Jr., John"): the surname comes first
    const name = commaParts.length > 1 ? words(commaParts[0]) : words(commaParts[0] || "");
    return (commaParts.length > 1 ? name.join(" ") : name[name.length - 1]) || "Witness";
  }

  /** "Smith Dep. 42:7–19", "Smith Dep. 42:7–43:2" or "Smith Dep. 42:7" */
  function cite(witness, from, to = from) {
    const a = `${from.page}:${from.line}`;
    const b = to.page === from.page ? (to.line === from.line ? "" : `–${to.line}`) : `–${to.page}:${to.line}`;
    // A hearing transcript is cited by its own name ("Mar. 2, 2026 Hr'g Tr."), a deposition by the witness
    const name = /\b(Tr|Dep)\.$/.test(str(witness).trim()) ? str(witness).trim() : `${lastName(witness)} Dep.`;
    return `${name} ${a}${b}`;
  }
  const citeName = ex => str(ex.deposition.citeAs || ex.deposition.witness);

  /** Lines that contain every word of the query, across all transcripts (or one) */
  function search(caseData, query, { exhibit, limit = 40 } = {}) {
    const words = str(query).toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const ex of transcripts(caseData)) {
      if (exhibit && str(ex.id).toLowerCase() !== str(exhibit).toLowerCase()) continue;
      const ls = lines(ex);
      ls.forEach((l, i) => {
        // A phrase can wrap onto the next line, so each line is searched together with the one after it
        const text = `${l.text} ${(ls[i + 1] && ls[i + 1].page === l.page ? ls[i + 1].text : "")}`.toLowerCase();
        if (words.every(w => l.text.toLowerCase().includes(w)) || (words.length > 1 && words.every(w => text.includes(w)) && !words.every(w => str(ls[i + 1] && ls[i + 1].text).toLowerCase().includes(w)))) {
          hits.push({ exhibit: ex.id, witness: ex.deposition.witness, page: l.page, line: l.line, pdfPage: l.pdfPage, text: l.text, cite: cite(citeName(ex), l) });
        }
      });
    }
    return hits.slice(0, limit);
  }

  const parseRef = s => { const m = str(s).match(/^\s*(\d+)\s*:\s*(\d+)\s*$/); return m ? { page: Number(m[1]), line: Number(m[2]) } : null; };
  const key = r => r.page * 1000 + r.line;

  /** The lines from "42:7" to "42:19" of a transcript: { text, cite, pdfPages } or { error } */
  function quote(caseData, exhibitId, from, to) {
    const ex = find(caseData, exhibitId);
    if (!ex) return { error: `${exhibitId} isn't marked as a deposition transcript.` };
    const a = parseRef(from), b = parseRef(to || from);
    if (!a || !b) return { error: "Give the lines as page:line, e.g. 42:7." };
    const [lo, hi] = key(a) <= key(b) ? [a, b] : [b, a];
    const picked = lines(ex).filter(l => key(l) >= key(lo) && key(l) <= key(hi));
    if (!picked.length) return { error: `${ex.id} has no lines ${from}${to ? `–${to}` : ""}.` };
    return {
      text: picked.map(l => l.text).join(" ").replace(/\s+/g, " ").trim(),
      cite: cite(citeName(ex), picked[0], picked[picked.length - 1]),
      exhibit: ex.id,
      pdfPages: [...new Set(picked.map(l => l.pdfPage))]
    };
  }

  /** A chronology fact for a quote: the quoted words with their citation, linked to the transcript's pages */
  function chronologyFact(q, { date = "" } = {}) {
    const pages = q.pdfPages.length ? `, Pg ${q.pdfPages.join(", ")}` : "";
    return { date, event: `“${q.text}” (${q.cite}) #[${q.exhibit}${pages}]`, status: "Pending", response: "" };
  }

  /**
   * An outline for deposing a person, from what the case already holds: the chronology facts that mention them
   * (denied ones first, to pin down), the exhibits to mark, their discovery answers and their earlier testimony.
   */
  function outlineSections(caseData, person) {
    const P = people();
    const m = P.mentions(caseData, person);
    const facts = m.events.map(e => ({ ...e, status: str((caseData.timeline || [])[e.number - 1] && caseData.timeline[e.number - 1].status) }));
    const rank = s => (s === "Denied" ? 0 : s === "Objection" ? 1 : s === "Pending" || !s ? 2 : 3);
    facts.sort((a, b) => rank(a.status) - rank(b.status) || a.number - b.number);
    const words = P.needles(person, caseData);
    const testimony = [];
    transcripts(caseData).forEach(ex => {
      const own = words.some(w => ` ${str(ex.deposition.witness).toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(` ${w} `));
      if (own) testimony.push({ exhibit: ex.id, own: true, cite: `${lastName(ex.deposition.witness)} Dep.`, date: ex.deposition.date });
      else words.forEach(w => search(caseData, w, { exhibit: ex.id, limit: 5 }).forEach(h => testimony.push({ exhibit: ex.id, own: false, cite: h.cite, text: h.text })));
    });
    return { person, facts, exhibits: m.exhibits, discovery: m.discovery, testimony };
  }

  /** extraTopics: [{ topic, questions: [], source }] the agent drafted, placed before the closing */
  function outlineHtml(caseData, person, extraTopics = []) {
    const s = outlineSections(caseData, person);
    const li = items => items.length ? `<ol>${items.join("")}</ol>` : `<p><em>Nothing in the case yet.</em></p>`;
    const factItem = f => {
      const lead = f.status === "Denied" ? "<strong>Pin down (denied):</strong> " : f.status === "Admitted" ? "Confirm (admitted): " : "";
      return `<li>${lead}${esc(f.text)} <em>(Fact ${f.number}${f.date ? `, ${esc(f.date)}` : ""})</em><br>Ask: what they saw or did, when, who else was there, and what documents show it.</li>`;
    };
    return [
      `<h3>Background</h3>`,
      `<p><strong>${esc(person.name)}</strong>${person.role ? `, ${esc(person.role.toLowerCase())}` : ""}${person.organization ? `, ${esc(person.organization)}` : ""}${person.contact ? `. ${esc(person.contact)}` : ""}</p>`,
      `<ol><li>Name, address, employment and education.</li><li>What they reviewed or who they spoke with to prepare for today.</li><li>Their relationship to the parties.</li>${person.notes ? `<li>What they know: ${esc(person.notes)}</li>` : ""}</ol>`,
      `<h3>Topics from the chronology</h3>`,
      li(s.facts.map(factItem)),
      `<h3>Exhibits to mark and ask about</h3>`,
      li(s.exhibits.map(e => `<li>${esc(e.label)}${e.pages.length ? `, page ${e.pages.join(", ")}` : ""}: identify it, who made it, when, and whether it is accurate.</li>`)),
      `<h3>Their discovery answers</h3>`,
      li(s.discovery.map(d => `<li>${esc(d.label)}: ${esc(d.text)}<br>Ask: confirm the answer, the basis for it and who helped prepare it.</li>`)),
      `<h3>Earlier testimony</h3>`,
      li(s.testimony.map(t => t.own ? `<li>Their own deposition (${esc(t.exhibit)}${t.date ? `, ${esc(t.date)}` : ""}): compare today's answers.</li>` : `<li>${esc(t.cite)}: “${esc(clip(t.text, 160))}”</li>`)),
      ...(extraTopics.length ? [`<h3>Further topics</h3>`, `<ol>${extraTopics.map(t => `<li><strong>${esc(t.topic)}</strong>${t.source ? ` <em>(${esc(t.source)})</em>` : ""}${(t.questions || []).length ? `<ul>${t.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ol>`] : []),
      `<h3>Closing</h3>`,
      `<ol><li>Anyone else with knowledge of these events?</li><li>Any other documents we haven't seen?</li><li>Anything they would change in today's answers?</li></ol>`
    ].join("\n");
  }

  return { transcripts, find, lines, cite, search, quote, chronologyFact, outlineSections, outlineHtml };
});
