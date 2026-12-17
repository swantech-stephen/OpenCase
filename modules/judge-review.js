// Shared module: JudgeReview (#630). Reads a draft motion or brief the way a busy, skeptical judge would, and the way
// the other side will. Plain checks first (is relief asked for, is any law cited, which paragraphs state facts with no
// record cite), then the draft in short numbered pieces for subagents, and one request for their likely opposition,
// answered only from numbered facts in the case so nothing is made up. Pure logic; the browser runs the requests
// (open-judge-review.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JudgeReview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const cites = () => (isNode ? require("./record-cites") : self.RecordCites);
  const str = v => (v == null ? "" : String(v));
  const squash = s => str(s).replace(/\s+/g, " ").trim();
  const decode = s => str(s).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");

  const KINDS = {
    relief: "Relief asked for",
    rule: "Rule or law",
    cite: "Record cite",
    fact: "Facts",
    concession: "Left unanswered",
    clarity: "Hard to follow",
    other: "Other"
  };
  const STRENGTHS = ["strong", "moderate", "weak"];
  const CHUNK = 3000;

  /** The draft's paragraphs in order: [{ n, text, heading }] (n counts from 1) */
  function paragraphs(html) {
    const out = [];
    const re = /<(p|li|h[1-6]|div)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let m;
    const src = str(html);
    while ((m = re.exec(src))) {
      if (m[1].toLowerCase() === "div" && /<(p|li|h[1-6]|div)\b/i.test(m[2])) continue;
      const text = squash(decode(m[2].replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ")));
      if (!text) continue;
      const heading = /^h[1-6]$/i.test(m[1]) || (text.length < 90 && (/^[IVX]+\.\s|^[A-Z]\.\s/.test(text) || (text === text.toUpperCase() && /[A-Z]{3}/.test(text))));
      out.push({ n: out.length + 1, text, heading });
    }
    if (!out.length) squash(decode(src.replace(/<[^>]+>/g, "\n"))).split(/\n+/).filter(Boolean).forEach(t => out.push({ n: out.length + 1, text: t, heading: false }));
    return out;
  }

  const RELIEF = /\bWHEREFORE\b|respectfully\s+(?:requests?|asks?|moves?|prays?)|\basks?\s+the\s+court\s+to\b|\bmoves?\s+(?:the\s+court\s+)?(?:for|to)\b|\bprays?\s+(?:that|for)\b/i;
  const LAW = /§|\bRule\s+\d|\bO\.?C\.?G\.?A\.?|\bU\.?S\.?C\.?|\bFed\.?\s*R\.?|\bR\.\s*Civ\.?\s*P\.?|\bCode\b|\bStat(?:ute)?s?\.?\s|\s v\.?\s+[A-Z]/;
  const FACTY = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\$\s?\d|\b(?:said|told|wrote|emailed|texted|signed|paid|refused|admitted|denied|received|sent)\b/i;

  /**
   * The checks that need no AI: { issues: [{ paragraph, kind, problem, fix, source: "check" }] }.
   * A paragraph is "facty" when it has a date, an amount or a reported act; it should cite the record.
   */
  function plainChecks(paras) {
    const issues = [];
    const body = paras.filter(p => !p.heading);
    const all = body.map(p => p.text).join("\n");
    if (!RELIEF.test(all)) issues.push({ paragraph: 0, kind: "relief", problem: "The draft never clearly says what it asks the court to do.", fix: "End with a paragraph that starts \"WHEREFORE\" or \"Plaintiff respectfully asks the Court to…\" and lists each order wanted.", source: "check" });
    if (!LAW.test(all)) issues.push({ paragraph: 0, kind: "rule", problem: "No rule, statute or case is cited.", fix: "Name the rule that lets the court grant this (for example the civil procedure rule for this motion), from your law library.", source: "check" });
    let uncited = 0;
    body.forEach(p => {
      if (uncited >= 10 || p.text.length < 40 || !FACTY.test(p.text)) return;
      if (cites().claims(p.text).length) return;
      if (RELIEF.test(p.text) && !/\b(?:on|in)\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(p.text)) return;
      uncited++;
      issues.push({ paragraph: p.n, kind: "cite", problem: "States facts with no record cite.", fix: "Add the exhibit page that shows this, for example (Ex. 3 at 2), or cut what the record doesn't show.", source: "check" });
    });
    return { issues };
  }

  /** The paragraphs in pieces of about CHUNK characters, never splitting a paragraph */
  function chunks(paras, size = CHUNK) {
    const out = [];
    let cur = [], len = 0;
    paras.forEach(p => {
      if (cur.length && len + p.text.length > size) { out.push(cur); cur = []; len = 0; }
      cur.push(p); len += p.text.length + 8;
    });
    if (cur.length) out.push(cur);
    return out;
  }

  const SCHEMA = {
    type: "object", additionalProperties: false, required: ["issues"],
    properties: { issues: { type: "array", maxItems: 8, items: {
      type: "object", additionalProperties: false, required: ["paragraph", "kind", "problem", "fix"],
      properties: {
        paragraph: { type: "integer", description: "The paragraph's number, from the brackets." },
        kind: { type: "string", enum: Object.keys(KINDS) },
        problem: { type: "string", description: "What a skeptical judge would object to, in one sentence." },
        fix: { type: "string", description: "How to fix it, in one sentence." }
      } } } }
  };

  /** The request for one piece of the draft */
  function messages(piece, { title = "", relief = "", side = "" } = {}) {
    const text = piece.map(p => `[${p.n}]${p.heading ? " (heading)" : ""} ${p.text}`).join("\n");
    return [
      { role: "system", content: `You are a busy, skeptical trial judge reading part of a filing${title ? ` titled "${title}"` : ""}${side ? ` by the ${side}` : ""}. Point out only real weaknesses: a legal claim with no rule or case cited, a fact with no record cite, a fact that doesn't support the point made, an argument the other side made that is left unanswered, an unclear request, or a confusing passage. Use the paragraph numbers in brackets. Say nothing about paragraphs that are fine. If nothing is wrong, return an empty list.` },
      { role: "user", content: `${relief ? `The filing asks for: ${relief}\n\n` : ""}${text}` }
    ];
  }

  /** A subagent's reply for one piece, kept only where it names a paragraph in that piece */
  function normalize(reply, piece) {
    const nums = new Set(piece.map(p => p.n));
    const list = reply && Array.isArray(reply.issues) ? reply.issues : [];
    return list.filter(i => i && nums.has(Number(i.paragraph)) && squash(i.problem))
      .map(i => ({ paragraph: Number(i.paragraph), kind: KINDS[i.kind] ? i.kind : "other", problem: squash(i.problem).slice(0, 300), fix: squash(i.fix).slice(0, 300), source: "ai" }));
  }

  const OPP_SCHEMA = {
    type: "object", additionalProperties: false, required: ["arguments"],
    properties: { arguments: { type: "array", maxItems: 5, items: {
      type: "object", additionalProperties: false, required: ["argument", "strength", "answer", "fact"],
      properties: {
        argument: { type: "string", description: "What the other side will argue back, in one or two sentences." },
        strength: { type: "string", enum: STRENGTHS },
        answer: { type: "string", description: "How our side answers it, from the facts listed. Empty if nothing in them does." },
        fact: { type: "integer", description: "The number of the listed fact that answers it, or 0 if none does." }
      } } } }
  };

  /** Up to `max` chronology facts, numbered from 1, for the opposition request to answer from */
  function factList(caseData, max = 40) {
    return ((caseData && caseData.timeline) || []).filter(f => f && squash(f.event)).slice(0, max)
      .map((f, i) => ({ n: i + 1, text: squash(`${f.date ? `${f.date}: ` : ""}${f.event}`).slice(0, 220) }));
  }

  function oppMessages(paras, facts, { title = "", side = "" } = {}) {
    let text = "";
    for (const p of paras) { if (text.length > 6000) break; text += `${p.text}\n`; }
    return [
      { role: "system", content: `You are the lawyer for the other side reading a filing${side ? ` by the ${side}` : ""}${title ? ` titled "${title}"` : ""}. List the strongest responses you would make in opposition, strongest first. For each, say how the filer could answer it using only the numbered facts given, and give that fact's number; if none of them answers it, leave the answer empty and give 0. Don't invent facts.` },
      { role: "user", content: `FILING:\n${text.trim()}\n\nFACTS IN THE CASE:\n${facts.map(f => `${f.n}. ${f.text}`).join("\n") || "(none)"}` }
    ];
  }

  function normalizeOpposition(reply, facts) {
    const byN = new Map(facts.map(f => [f.n, f.text]));
    const list = reply && Array.isArray(reply.arguments) ? reply.arguments : [];
    return list.filter(a => a && squash(a.argument)).slice(0, 5).map(a => {
      const fact = byN.get(Number(a.fact)) || "";
      return { argument: squash(a.argument).slice(0, 400), strength: STRENGTHS.includes(a.strength) ? a.strength : "moderate", answer: fact ? squash(a.answer).slice(0, 400) : "", fact };
    });
  }

  /** Puts the pieces together, plain checks first, then by paragraph; drops repeats */
  function merge(plain, aiIssues, opposition, { at = new Date().toISOString(), model = "" } = {}) {
    const seen = new Set();
    const issues = [...plain, ...aiIssues.sort((a, b) => a.paragraph - b.paragraph)].filter(i => {
      const k = `${i.paragraph}|${i.kind}|${i.problem.toLowerCase().slice(0, 60)}`;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    }).map((i, idx) => ({ id: `jr${idx + 1}`, status: "open", ...i }));
    return { at, model, issues, opposition: opposition || [] };
  }

  /** Open issues and unanswered arguments, for a one-line summary */
  function counts(review) {
    if (!review) return { open: 0, unanswered: 0 };
    return { open: review.issues.filter(i => i.status === "open").length, unanswered: review.opposition.filter(a => !a.fact).length };
  }

  return { KINDS, STRENGTHS, paragraphs, plainChecks, chunks, SCHEMA, messages, normalize, OPP_SCHEMA, factList, oppMessages, normalizeOpposition, merge, counts };
});
