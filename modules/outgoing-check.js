// Before you send (#619): checks a letter or email to the other side for sentences that can hurt the writer later:
// admitting a fact, a threat, a settlement figure not marked as one, the other side's insurance, privileged notes,
// and venting. Each flag quotes the sentence, says why, and (when it can) offers a calmer rewrite; the person
// decides. The rules below work without AI; with a model, buildMessages/normalize add flags that need the case's
// facts (a sentence conceding something we dispute). Dual-format, no DOM code: the tests use it too.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OutgoingCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => (str(s).length > n ? `${str(s).slice(0, n - 1)}…` : str(s));

  const KINDS = {
    admission: "May admit a fact",
    threat: "Reads as a threat",
    settlement: "Settlement figure not marked",
    insurance: "Mentions insurance",
    privileged: "Shares private notes or advice",
    tone: "Heated tone"
  };
  const ORDER = Object.keys(KINDS);

  // Each rule: the kind, a pattern, why it matters, and a rewrite (a function of the sentence, or null to leave it)
  const RULES = [
    { kind: "admission", re: /\b(I|we)\s+(admit|concede|acknowledge)\b|\b(my|our)\s+(fault|mistake|bad)\b|\bI\s+(should\s+have|shouldn't\s+have|forgot\s+to|never\s+read|didn't\s+read|was\s+late|missed\s+the)\b|\b(I'm|I\s+am)\s+sorry\s+(that|for)\b/i,
      why: "It concedes a point in writing. Letters to the other side can be shown to the court, so keep to what the documents show.",
      rewrite: null },
    { kind: "threat", re: /\b(or\s+else|you('ll| will)\s+regret|report\s+you\s+to|press\s+charges|call(ing)?\s+the\s+police|criminal\s+(charges|complaint)|bar\s+complaint|go(ing)?\s+to\s+the\s+(media|press|news)|expose\s+you|ruin\s+you)\b/i,
      why: "It can read as a threat, including a threat of criminal charges to gain an advantage in a civil case, which some states forbid. State the next step in the case instead.",
      rewrite: () => "If we can't resolve this, I will ask the court to decide it." },
    { kind: "settlement", re: /(\$\s?\d[\d,]*(\.\d+)?|\b\d[\d,]*\s+dollars\b)[^.!?]*\b(settle|settlement|accept|resolve|drop|dismiss|walk\s+away|end\s+this)\b|\b(settle|settlement|accept|resolve|drop|dismiss|walk\s+away)\b[^.!?]*(\$\s?\d[\d,]*|\b\d[\d,]*\s+dollars\b)/i,
      why: "An offer with a figure is usually marked as a settlement communication so it isn't used as an admission of what the case is worth (Fed. R. Evid. 408 and state versions). Put the marking at the top.",
      rewrite: null, unless: /\b(settlement\s+communication|for\s+settlement\s+purposes|rule\s+408|FRE\s+408|without\s+prejudice)\b/i },
    { kind: "insurance", re: /\b(your|their|his|her)\s+(insurance|insurer|policy\s+limits?|coverage)\b|\binsurance\s+(company|carrier|will\s+pay)\b/i,
      why: "Talk about the other side's insurance is often kept out of court and can sour the conversation. Leave it out unless it is the point of the letter.",
      rewrite: null },
    { kind: "privileged", re: /\bmy\s+(lawyer|attorney|counsel|legal\s+aid)\s+(said|says|told|thinks|advised)\b|\b(attorney|lawyer)\s+told\s+me\b|\bmy\s+(notes|strategy|plan)\s+(say|is|are|for)\b|\bbetween\s+(you\s+and\s+me|us)\b|\boff\s+the\s+record\b/i,
      why: "It shares advice you got or your own planning. That can give up its protection and shows the other side your hand. Nothing in a letter to them is off the record.",
      rewrite: null },
    { kind: "tone", re: /\b(liars?|lying|idiots?|stupid|incompetent|pathetic|ridiculous|disgusting|a\s+joke|you\s+people|shame\s+on\s+you|how\s+dare\s+you)\b|!{2,}|\b[A-Z]{4,}(?:\s+[A-Z]{3,}){1,}\b/,
      why: "Heated words don't move the case and the judge may read this letter later. Say what happened and what you are asking for.",
      rewrite: s => calm(s),
      // An all-capitals heading ("CONFIDENTIAL SETTLEMENT COMMUNICATION") isn't shouting
      skip: s => !/[a-z]/.test(s) && s.length < 80 && !/!/.test(s) && !/\b(liars?|idiots?|stupid|incompetent|pathetic)\b/i.test(s) }
  ];

  /** The sentence with insults, shouting and extra exclamation marks taken out */
  function calm(s) {
    let t = str(s)
      .replace(/\b(liars?|idiots?|stupid|incompetent|pathetic|ridiculous|disgusting)\b\s*/gi, "")
      .replace(/\b(you\s+people|shame\s+on\s+you|how\s+dare\s+you)\b[,!.]*\s*/gi, "")
      .replace(/!+/g, ".")
      .replace(/\b[A-Z]{4,}\b/g, w => w.toLowerCase())
      .replace(/\s{2,}/g, " ").replace(/\s+([.,;])/g, "$1").replace(/\.{2,}/g, ".").trim();
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return t.length > 8 && t !== str(s).trim() ? t : null;
  }

  // Abbreviations a sentence doesn't end on
  const ABBR = /(^|\s|\.)(?:[A-Za-z]|Mr|Mrs|Ms|Dr|St|Jr|Sr|No|Ex|Inc|Co|Corp|Ltd|vs|etc)\.$/i;
  /** The letter's sentences, each with where it starts in the text (greetings and sign-offs are skipped) */
  function sentences(text) {
    const out = [];
    const t = str(text).replace(/\r/g, "");
    const re = /[^.!?\n]+(?:[.!?]+["'”’)]*|\n|$)/g;
    let m, carry = null;
    while ((m = re.exec(t))) {
      if (!m[0]) { re.lastIndex++; continue; }
      const piece = m[0];
      if (carry) { carry.text += piece; } else carry = { text: piece, at: m.index };
      if (ABBR.test(carry.text.trimEnd()) && !/\n$/.test(piece)) continue;
      const s = carry.text.replace(/\s+/g, " ").trim();
      if (s.length > 3 && !/^(dear|hi|hello|sincerely|regards|best|thanks|thank you)\b[^\n]{0,40}[,:]$|^(sincerely|regards|best|thanks|thank you)[,.!]?$/i.test(s)) out.push({ text: s, at: carry.at + carry.text.search(/\S/) });
      carry = null;
    }
    return out;
  }

  /** The flags the rules find: [{ kind, label, sentence, why, rewrite, source: "rules" }] */
  function check(text) {
    const flags = [];
    const whole = str(text);
    for (const s of sentences(whole)) {
      for (const r of RULES) {
        if (!r.re.test(s.text)) continue;
        if (r.unless && r.unless.test(whole)) continue;
        if (r.skip && r.skip(s.text)) continue;
        flags.push({ kind: r.kind, label: KINDS[r.kind], sentence: s.text, why: r.why, rewrite: r.rewrite ? r.rewrite(s.text) : null, source: "rules" });
      }
    }
    return sort(flags);
  }
  const sort = flags => flags.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

  // --- The AI pass: sentences that concede something the case disputes -----------------------------------
  const SCHEMA = {
    type: "object", additionalProperties: false, required: ["flags"],
    properties: { flags: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["sentence", "kind", "why", "rewrite"],
      properties: {
        sentence: { type: "string", description: "The sentence from the letter, copied exactly." },
        kind: { type: "string", enum: ORDER },
        why: { type: "string", description: "One or two plain sentences: what the problem is, naming the case fact it touches." },
        rewrite: { type: "string", description: "A calmer, factual version of the sentence, or \"\" to suggest leaving it out." }
      } } } }
  };

  /** What the model needs to know about the case: our side, and the facts in dispute */
  function caseFacts(caseData, max = 40) {
    const c = caseData || {};
    const info = c.caseInfo || {};
    const role = str(c.partyRole || "PLAINTIFF").toLowerCase();
    const facts = (c.timeline || []).filter(e => e && e.event).slice(0, max)
      .map(e => `- ${e.date ? `${e.date}: ` : ""}${clip(e.event, 220)}${e.status ? ` [${e.status}]` : ""}`);
    return [
      `The writer is the ${role}${info.plaintiff || info.defendant ? ` in ${info.plaintiff || "Plaintiff"} v. ${info.defendant || "Defendant"}` : ""}.`,
      c.claimSummary ? `Claims: ${clip(c.claimSummary, 600)}` : "",
      facts.length ? `Facts in the case file (status in brackets when the other side admitted or denied it):\n${facts.join("\n")}` : ""
    ].filter(Boolean).join("\n");
  }

  function buildMessages(text, caseData) {
    return [
      { role: "system", content: "You review a letter or email that a person representing themselves is about to send to the other side of their lawsuit. Point out sentences that could hurt them if the court reads the letter later: admitting a fact they dispute or that helps the other side, threats (especially of criminal charges), a settlement figure not marked as a settlement communication, the other side's insurance, sharing advice or their own strategy, and heated or insulting language. Quote each sentence exactly as written. Don't flag ordinary, factual, polite sentences. Explain in plain words; this is a reading aid, not legal advice. Reply with JSON only." },
      { role: "user", content: `${caseFacts(caseData)}\n\nThe letter:\n"""\n${clip(text, 12000)}\n"""` }
    ];
  }

  /** The model's flags, kept only when the sentence is really in the letter, merged with the rules' flags */
  function normalize(reply, text, ruleFlags = []) {
    const whole = str(text).replace(/\s+/g, " ");
    const lower = whole.toLowerCase();
    const list = reply && Array.isArray(reply.flags) ? reply.flags : [];
    const out = ruleFlags.slice();
    const seen = new Set(out.map(f => `${f.kind}|${f.sentence.toLowerCase()}`));
    for (const f of list) {
      if (!f || !KINDS[f.kind]) continue;
      let sentence = str(f.sentence).replace(/\s+/g, " ").trim().replace(/^["“]|["”]$/g, "");
      if (sentence.length < 4) continue;
      const at = lower.indexOf(sentence.toLowerCase());
      if (at < 0) continue;             // not a quote from the letter
      sentence = whole.slice(at, at + sentence.length);
      const key = `${f.kind}|${sentence.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rewrite = str(f.rewrite).trim();
      out.push({ kind: f.kind, label: KINDS[f.kind], sentence, why: clip(str(f.why).trim() || "Worth a second look before sending.", 500), rewrite: rewrite && rewrite !== sentence ? rewrite : null, source: "ai" });
    }
    return sort(out);
  }

  /** The letter with one sentence replaced (or removed when rewrite is "") */
  function applyRewrite(text, sentence, rewrite) {
    const t = str(text);
    const at = t.indexOf(sentence);
    if (at >= 0) return `${t.slice(0, at)}${str(rewrite)}${t.slice(at + sentence.length)}`.replace(/[ \t]{2,}/g, " ");
    // The sentence may span a line break in the original
    const words = sentence.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const re = new RegExp(words.join("\\s+"));
    return re.test(t) ? t.replace(re, str(rewrite)).replace(/[ \t]{2,}/g, " ") : t;
  }

  function summary(flags) {
    if (!flags.length) return "Nothing flagged. Read it once more as the judge would, then send it.";
    const counts = ORDER.map(k => [k, flags.filter(f => f.kind === k).length]).filter(([, n]) => n);
    return `${flags.length} sentence${flags.length === 1 ? "" : "s"} to look at: ${counts.map(([k, n]) => `${KINDS[k].toLowerCase()} (${n})`).join(", ")}.`;
  }

  return { KINDS, RULES, SCHEMA, check, sentences, calm, caseFacts, buildMessages, normalize, applyRewrite, summary };
});
