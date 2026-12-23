// Respond to their motion for summary judgment, fact by fact (#745). The response usually has to answer each of their
// numbered statements of undisputed material fact: admit it, or deny it with a cite to the record showing a genuine
// dispute (Fed. R. Civ. P. 56(c)(1), (e); local rules such as N.D. Ga. LR 56.1(B)(2); Uniform Superior Court Rule 6.5).
// A fact not properly disputed may be treated as admitted. This splits their statement into numbered facts, keeps our
// answer, cites and reason for each, suggests record support from the case's facts, checks that each cite names a
// document in the case, keeps our additional facts, and drafts both. The served date and deadline are shared with
// Need more discovery (sj-discovery.js). Pure logic shared with the tests; the window is open-respond-msj.js.
//   caseData.msjResponse = { facts: [{ id "F1", no, text, answer, cites, reason }], additional: [{ id "A1", text, cites }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RespondMSJ = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (n, g) => { try { return isNode ? require(`./${n}`) : self[g]; } catch { return null; } };
  const browser = () => mod("doc-browser", "DocBrowser");
  const cites = () => mod("record-cites", "RecordCites");
  const board = () => mod("case-board", "CaseBoard");
  const side = () => mod("party-side", "PartySide");
  const sjd = () => mod("sj-discovery", "SjDiscovery");
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isGA = law => str(law).toUpperCase() === "GA";
  const clause = v => str(v).replace(/[.\s]+$/, "");

  const ANSWERS = { "": "Not answered yet", admit: "Admit", deny: "Deny", partial: "Admit in part, deny in part", immaterial: "Admit, but not material" };
  const rule = law => (isGA(law) ? "Uniform Superior Court Rule 6.5" : "Fed. R. Civ. P. 56(c), (e) and the local rule");

  /** Splits a pasted statement of facts into [{ no, text }]: "1.", "1)", "¶ 1", "No. 1", or one paragraph each. */
  function splitFacts(text) {
    const src = str(text).replace(/\r/g, "");
    if (!src) return [];
    const re = /(?:^|\n)\s*(?:¶\s*|No\.\s*|Fact\s+)?(\d{1,3})\s*[.):]\s+/g;
    const marks = [];
    let m;
    while ((m = re.exec(src))) marks.push({ no: Number(m[1]), at: m.index, start: re.lastIndex });
    const seq = marks.filter((x, i) => i === 0 ? true : x.no > marks[i - 1].no);
    if (seq.length >= 2 || (seq.length === 1 && !src.slice(0, seq[0].at).trim())) return seq.map((x, i) => ({ no: x.no, text: src.slice(x.start, i + 1 < seq.length ? seq[i + 1].at : src.length).replace(/\s+/g, " ").trim() })).filter(f => f.text);
    return src.split(/\n\s*\n/).map(t => t.replace(/\s+/g, " ").trim()).filter(Boolean).map((t, i) => ({ no: i + 1, text: t }));
  }

  const raw = c => (c && c.msjResponse && typeof c.msjResponse === "object" ? c.msjResponse : {});
  const cleanF = f => ({ id: str(f.id), no: Number(f.no) > 0 ? Math.round(Number(f.no)) : 0, text: str(f.text).slice(0, 6000), answer: ANSWERS[f.answer] != null ? str(f.answer) : "",
    cites: str(f.cites).slice(0, 1000), reason: str(f.reason).slice(0, 4000) });
  const cleanA = a => ({ id: str(a.id), text: str(a.text).slice(0, 4000), cites: str(a.cites).slice(0, 1000) });
  /** Read-only: their facts in number order and our additional facts. */
  function state(caseData) {
    const r = raw(caseData);
    return {
      facts: (Array.isArray(r.facts) ? r.facts : []).filter(f => f && f.id).map(cleanF).sort((a, b) => a.no - b.no),
      additional: (Array.isArray(r.additional) ? r.additional : []).filter(a => a && a.id).map(cleanA)
    };
  }
  const nextId = (items, p) => `${p}${items.reduce((n, x) => Math.max(n, Number(String(x.id).replace(/\D/g, "")) || 0), 0) + 1}`;
  const save = (caseData, st) => { caseData.msjResponse = { facts: st.facts, additional: st.additional }; return st; };

  /** Adds their facts from pasted text; a number already listed is skipped. */
  function importFacts(caseData, text) {
    const st = state(caseData), have = new Set(st.facts.map(f => f.no));
    let added = 0;
    for (const f of splitFacts(text)) {
      if (have.has(f.no)) continue;
      st.facts.push(cleanF({ id: nextId(st.facts, "F"), no: f.no, text: f.text }));
      have.add(f.no);
      added++;
    }
    if (!added && !st.facts.length) return { error: "No numbered facts found. Paste their statement of undisputed facts." };
    save(caseData, st);
    return { added, total: st.facts.length };
  }
  function setFact(caseData, idOrNo, fields = {}) {
    const st = state(caseData), i = st.facts.findIndex(f => f.id === idOrNo || f.no === Number(idOrNo));
    if (i < 0) return { error: `No fact ${idOrNo} in their statement.` };
    st.facts[i] = cleanF({ ...st.facts[i], ...fields, id: st.facts[i].id, no: st.facts[i].no });
    save(caseData, st);
    return { fact: st.facts[i] };
  }
  function removeFact(caseData, id) { const st = state(caseData); st.facts = st.facts.filter(f => f.id !== id); return save(caseData, st); }
  function addAdditional(caseData, fields = {}) {
    if (!str(fields.text)) return { error: "Write the additional fact." };
    const st = state(caseData), a = cleanA({ ...fields, id: nextId(st.additional, "A") });
    st.additional.push(a);
    save(caseData, st);
    return { fact: a };
  }
  function setAdditional(caseData, id, fields = {}) {
    const st = state(caseData), i = st.additional.findIndex(a => a.id === id);
    if (i < 0) return { error: `No additional fact ${id}.` };
    st.additional[i] = cleanA({ ...st.additional[i], ...fields, id });
    save(caseData, st);
    return { fact: st.additional[i] };
  }
  function removeAdditional(caseData, id) { const st = state(caseData); st.additional = st.additional.filter(a => a.id !== id); return save(caseData, st); }

  const citeList = t => str(t).split(/;|\n/).map(s => s.trim()).filter(Boolean);
  /** Cites that don't name a document in the case (a deposition or declaration not yet added counts as missing). */
  function badCites(caseData, text) {
    const B = browser(), C = cites();
    if (!B) return [];
    return citeList(text).filter(c => { const ref = C ? C.refOf(c) : c; return !B.find(caseData, ref); });
  }

  const STOP = new Set("that this with from have were they their there which what when would about into than then them been your does said also only other these those defendant plaintiff".split(" "));
  const words = t => str(t).toLowerCase().replace(/#\[[^\]]*\]/g, " ").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 3 && !STOP.has(w));
  /** Facts from the case's chronology that look like support for an answer, with their cites: [{ text, cites }]. */
  function suggestSupport(caseData, idOrNo, { limit = 4 } = {}) {
    const f = state(caseData).facts.find(x => x.id === idOrNo || x.no === Number(idOrNo));
    if (!f) return [];
    const want = new Set(words(f.text));
    if (!want.size) return [];
    return (Array.isArray(caseData.timeline) ? caseData.timeline : []).map(t => {
      const text = str(t && t.text), tags = [...text.matchAll(/#\[([^\]]+)\]/g)].map(m => m[1].trim());
      const w = new Set(words(text)), hit = [...want].filter(x => w.has(x)).length;
      return { text: text.replace(/\s*#\[[^\]]*\]/g, "").trim(), cites: tags.join("; "), date: str(t && t.date), score: hit / Math.max(3, want.size) };
    }).filter(s => s.score >= 0.25 && s.text).sort((a, b) => b.score - a.score).slice(0, limit).map(({ score, ...s }) => s);
  }

  /** Each of their facts with what it still needs. */
  function review(caseData) {
    return state(caseData).facts.map(f => {
      const flags = [], bad = badCites(caseData, f.cites);
      if (!f.answer) flags.push("Answer it: a fact you don't respond to may be treated as admitted.");
      if ((f.answer === "deny" || f.answer === "partial") && !f.cites) flags.push("A denial needs a cite to the record (exhibit and page, deposition page and line, or a declaration).");
      if ((f.answer === "deny" || f.answer === "partial") && !f.reason) flags.push("Say briefly what the record shows instead.");
      if (f.answer === "partial" && !/admit/i.test(f.reason)) flags.push("Say which part you admit and which you deny.");
      for (const b of bad) flags.push(`"${b}" doesn't match a document in the case. Add it (a deposition, a declaration) or fix the cite.`);
      if (f.answer === "immaterial" && !f.reason) flags.push("Say why it doesn't matter to any element.");
      return { id: f.id, no: f.no, status: !f.answer ? "open" : flags.length ? "needs-work" : "done", flags };
    });
  }
  function counts(caseData) {
    const c = { total: 0, admit: 0, deny: 0, partial: 0, immaterial: 0, open: 0, needsWork: 0 };
    const st = state(caseData), rv = new Map(review(caseData).map(r => [r.id, r]));
    for (const f of st.facts) { c.total++; if (f.answer) c[f.answer]++; else c.open++; if (rv.get(f.id).status === "needs-work") c.needsWork++; }
    return c;
  }

  /** Elements of our own claims with nothing linked on the proof chart: where they'll say we have no evidence. */
  function gaps(caseData) {
    const B = board(), P = side();
    if (!B) return [];
    const weAre = P ? str(P.ourSide(caseData && caseData.partyRole)).toLowerCase() : "plaintiff";
    const out = [];
    for (const count of B.proofChart(caseData)) {
      const claim = (caseData.counts || []).find(c => c && c.id === count.countKey);
      if (str(claim && claim.servedBy || "plaintiff").toLowerCase() !== weAre) continue;
      for (const el of count.elements) if (el.status === "none") out.push(`${count.label}${count.title ? ` (${count.title})` : ""}: ${el.text}`);
    }
    return out;
  }

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const c = counts(caseData), out = [], S = sjd(), due = S ? S.responseDue(caseData, { law }) : "";
    if (!c.total) out.push("Paste their statement of undisputed material facts to answer it fact by fact.");
    if (S && !S.state(caseData).motionServedOn) out.push("Enter when their motion was served, to see when your response is due.");
    else if (!due) out.push("Enter your response deadline from the local rule or the court's order (often 21 days in federal court).");
    else if (due < today && !(S && S.state(caseData).filedOn)) out.push(`The response was due ${due}. If it's late, ask the court for more time right away.`);
    if (c.open) out.push(`${c.open} of their ${c.total} facts ${c.open === 1 ? "isn't" : "aren't"} answered yet.`);
    const g = gaps(caseData);
    if (g.length) out.push(`They may say you have no evidence for: ${g.join("; ")}. Cite evidence for each, or ask for more discovery first (Need more discovery).`);
    out.push(`Answer each numbered fact in a separate numbered paragraph, quoting theirs, as ${rule(law)} require${isGA(law) ? "s" : ""}. Evidence you cite must be filed with the response (declarations, deposition pages, exhibits).`);
    out.push("This is information, not legal advice.");
    return out;
  }

  const answerText = f => ({ admit: "Admitted.", deny: "Denied.", partial: "Admitted in part and denied in part.", immaterial: "Admitted, but not material to any issue on the motion.", "": "[Response]" }[f.answer]);
  function responseHtml(caseData, { law = "US", party = "Plaintiff", other = "Defendant" } = {}) {
    const st = state(caseData);
    const parts = [`<p style="text-indent: 0.5in;">${esc(party)} responds to ${esc(other)}'s Statement of Undisputed Material Facts under ${esc(rule(law))} as follows.</p>`];
    for (const f of st.facts) {
      parts.push(`<p><strong>${f.no}.</strong> ${esc(f.text)}</p>`);
      parts.push(`<p style="margin-left: 0.5in;"><strong>Response:</strong> ${esc(answerText(f))}${f.reason ? ` ${esc(clause(f.reason))}.` : ""}${f.cites ? ` (${esc(citeList(f.cites).join("; "))}.)` : ""}</p>`);
    }
    return parts.join("");
  }
  function additionalHtml(caseData, { party = "Plaintiff" } = {}) {
    const st = state(caseData);
    const parts = [`<p style="text-indent: 0.5in;">${esc(party)} submits the following additional material facts, which present a genuine issue for trial.</p>`];
    st.additional.forEach((a, i) => parts.push(`<p><strong>${i + 1}.</strong> ${esc(clause(a.text))}.${a.cites ? ` (${esc(citeList(a.cites).join("; "))}.)` : " [Record cite]"}</p>`));
    return parts.join("");
  }

  return { ANSWERS, rule, splitFacts, state, importFacts, setFact, removeFact, addAdditional, setAdditional, removeAdditional, badCites, suggestSupport, review, counts, gaps, warnings, responseHtml, additionalHtml };
});
