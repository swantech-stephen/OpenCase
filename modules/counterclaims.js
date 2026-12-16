// Counterclaims (#578): when we are the defendant, the claims we might bring back against the plaintiff (or a
// third party), each with its usual elements and the chronology facts that may support them; adding one makes it a
// Count of ours (so the proof chart, discovery and trial tools use it), and the counterclaim section is drafted with
// numbered paragraphs. Possibilities to look into, not legal advice. Pure logic shared by the browser and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Counterclaims = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const req = name => (typeof module === "object" && module.exports ? require(`./${name}`) : null);
  const Board = () => (typeof CaseBoard !== "undefined" ? CaseBoard : req("case-board"));
  const J = () => (typeof Jurisdictions !== "undefined" ? Jurisdictions : req("jurisdictions"));

  const str = v => (v == null ? "" : String(v));
  const clean1 = t => str(t).replace(/#\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  const newId = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  // Claims a defendant commonly brings back, with words in our facts that point to each. The elements come from
  // the case board's library so the proof chart matches.
  const CLAIMS = [
    { id: "contract", title: "Breach of Contract", words: /\b(contract|agree(?:d|ment)|lease|promis|invoice|unpaid|owe[sd]?|paid|deposit|refund)\w*/i },
    { id: "unjust", title: "Unjust Enrichment", words: /\b(paid|work|labor|services?|benefit|kept|improve)\w*/i },
    { id: "conversion", title: "Conversion", words: /\b(took|taken|kept|keep|refused to return|belongings|property|tools?|car|vehicle)\b/i },
    { id: "property", title: "Damage to Property", words: /\b(damag|broke|broken|destroy|smash|scratch|dent)\w*/i },
    { id: "nuisance", title: "Nuisance", words: /\b(noise|loud|smell|odor|smoke|flood|runoff|party|music|barking)\w*/i },
    { id: "trespass", title: "Trespass", words: /\b(entered|came onto|on my (?:land|property|yard)|without permission|trespass)\w*/i },
    { id: "defamation", title: "Defamation", words: /\b(told (?:everyone|people|others)|posted|said (?:I|that I)|lied about|rumou?r|facebook|review)\b/i },
    { id: "fraud", title: "Fraud", words: /\b(lied|false|misrepresent|told me .* would|tricked|fake)\w*/i },
    { id: "fees", title: "Expenses of Litigation (bad faith)", words: /\b(bad faith|stubborn|harass|frivolous|no basis)\b/i }
  ];

  // The rule that makes a counterclaim compulsory: one arising from the same transaction or occurrence as the
  // plaintiff's claim must be raised in the answer, or it is lost. Virginia has no such rule. Entered from memory:
  // check each against the rule text before relying on it.
  const COMPULSORY = {
    GA: { cite: "O.C.G.A. § 9-11-13(a)", thirdParty: "O.C.G.A. § 9-11-14" },
    FL: { cite: "Fla. R. Civ. P. 1.170(a)", thirdParty: "Fla. R. Civ. P. 1.180" },
    AL: { cite: "Ala. R. Civ. P. 13(a)", thirdParty: "Ala. R. Civ. P. 14" },
    SC: { cite: "Rule 13(a), SCRCP", thirdParty: "Rule 14, SCRCP" },
    TN: { cite: "Tenn. R. Civ. P. 13.01", thirdParty: "Tenn. R. Civ. P. 14.01" },
    CA: { cite: "Cal. Civ. Proc. Code § 426.30", thirdParty: "Cal. Civ. Proc. Code § 428.10", name: "cross-complaint" },
    NC: { cite: "N.C. R. Civ. P. 13(a)", thirdParty: "N.C. R. Civ. P. 14" },
    VA: { cite: "", permissive: "Va. Sup. Ct. R. 3:9", thirdParty: "Va. Sup. Ct. R. 3:13" },
    TX: { cite: "Tex. R. Civ. P. 97(a)", thirdParty: "Tex. R. Civ. P. 38" },
    US: { cite: "Fed. R. Civ. P. 13(a)", thirdParty: "Fed. R. Civ. P. 14" }
  };

  const weDefend = caseData => str(caseData && caseData.partyRole).toUpperCase() === "DEFENDANT";
  const ours = caseData => (caseData.counts || []).filter(c => c && str(c.servedBy).toUpperCase() === "DEFENDANT");

  /** When to raise a counterclaim and whether it is compulsory here, with the rule and where to check it */
  function timing(caseData) {
    const Jur = J();
    const j = Jur.forCase(caseData);
    const rule = COMPULSORY[j.id] || null;
    const days = Jur.answerDays(j);
    const answerCite = (j.rules.answer && j.rules.answer.cite) || "";
    const word = (rule && rule.name) || "counterclaim";
    const source = Jur.ruleSource(j, "answer");
    let note;
    if (!rule) note = `Whether a ${word} must be raised with the answer isn't on record for ${j.name}. Check the court's rules.`;
    else if (!rule.cite) note = `In ${j.name}, a counterclaim is permissive (${rule.permissive}): it may be brought with the answer or separately. Check the rule text.`;
    else note = `A ${word} that arises from the same transaction or occurrence as the plaintiff's claim is generally compulsory (${rule.cite}): if it isn't raised with the answer, it may be lost. Others are permissive. Check the rule text before relying on this.`;
    const due = days ? `File it with the answer, due ${days} days after service${answerCite ? ` (${answerCite})` : ""}.` : "File it with the answer; the answer period for this court isn't on record here.";
    return { compulsory: !!(rule && rule.cite), cite: (rule && rule.cite) || (rule && rule.permissive) || "", thirdParty: (rule && rule.thirdParty) || "", word, note, due, days, source, unchecked: true };
  }

  /** Facts in our chronology (not theirs): [{ n, date, text }], numbered as in the chronology */
  function ourFacts(caseData) {
    return (caseData.timeline || []).map((t, i) => ({ t, n: i + 1 }))
      .filter(({ t }) => t && clean1(t.event) && str(t.servedBy || "DEFENDANT").toUpperCase() !== "PLAINTIFF")
      .map(({ t, n }) => ({ n, date: str(t.date), text: clean1(t.event) }));
  }

  /**
   * Possible counterclaims from our facts by the words in them, best first: [{ id, title, elements, facts, why }].
   * Claims we already brought are left out. Possibilities, not advice.
   */
  function candidates(caseData, { max = 5 } = {}) {
    const have = new Set(ours(caseData).map(c => str(c.title).toLowerCase().replace(/^counter-?claim:\s*/, "")));
    const facts = ourFacts(caseData);
    return CLAIMS.filter(c => !have.has(c.title.toLowerCase()))
      .map(c => ({ c, hits: facts.filter(f => c.words.test(f.text)) }))
      .filter(x => x.hits.length)
      .sort((a, b) => b.hits.length - a.hits.length)
      .slice(0, max)
      .map(({ c, hits }) => ({ id: c.id, title: c.title, elements: Board().suggestedElements({ title: c.title }),
        facts: hits.slice(0, 6).map(f => f.n), why: `${hits.length} of your facts mention ${c.title.toLowerCase()}-type events.` }));
  }

  const SCHEMA = { type: "json_schema", json_schema: { name: "counterclaims", strict: true, schema: {
    type: "object", additionalProperties: false, required: ["claims"],
    properties: { claims: { type: "array", maxItems: 5, items: { type: "object", additionalProperties: false, required: ["title", "against", "elements", "facts", "why"],
      properties: {
        title: { type: "string" },
        against: { type: "string" },
        elements: { type: "array", maxItems: 6, items: { type: "string" } },
        facts: { type: "array", maxItems: 8, items: { type: "integer" } },
        why: { type: "string" } } } } } } } };

  /** The request for the model: possible claims from our facts, citing fact numbers */
  function messages(caseData, { plaintiff = "Plaintiff" } = {}) {
    const facts = ourFacts(caseData).slice(-80);
    const theirs = (caseData.counts || []).filter(c => c && str(c.servedBy || "PLAINTIFF").toUpperCase() !== "DEFENDANT").map(c => clean1(c.title)).filter(Boolean);
    return [
      { role: "system", content: [
        "You help a self-represented defendant see which claims of their own the facts might support against the plaintiff (or someone else), so they can look into them. This is general information, not legal advice.",
        "Only suggest a claim the numbered facts give some support for. Cite those fact numbers in facts. List the claim's usual elements as short plain statements.",
        "against: who the claim would be against (\"Plaintiff\" or a named third party from the facts).",
        "why: one plain sentence on how the facts fit. Don't overstate; say \"may\".",
        "Don't repeat claims already brought. Reply with JSON only."
      ].join("\n") },
      { role: "user", content: `Plaintiff: ${plaintiff}\nThe plaintiff's claims: ${theirs.join("; ") || "(none listed)"}\nClaims we already brought: ${ours(caseData).map(c => clean1(c.title)).join("; ") || "(none)"}\n\nOur facts:\n${facts.map(f => `${f.n}. ${f.date ? f.date + ": " : ""}${f.text}`).join("\n") || "(none)"}` }
    ];
  }

  /** Checks the model's claims: facts must exist and be ours, titles new, elements present */
  function clean(reply, caseData) {
    const valid = new Set(ourFacts(caseData).map(f => f.n));
    const have = new Set(ours(caseData).map(c => str(c.title).toLowerCase().replace(/^counter-?claim:\s*/, "")));
    const out = [];
    (reply && Array.isArray(reply.claims) ? reply.claims : []).forEach(c => {
      const title = clean1(c && c.title).replace(/^counter-?claim:\s*/i, "").replace(/[.:;]+$/, "").slice(0, 120);
      if (title.length < 4 || have.has(title.toLowerCase())) return;
      const facts = [...new Set((Array.isArray(c.facts) ? c.facts : []).map(Number).filter(n => valid.has(n)))];
      if (!facts.length) return;
      let elements = (Array.isArray(c.elements) ? c.elements : []).map(clean1).filter(e => e.length > 3).slice(0, 6);
      if (!elements.length) elements = Board().suggestedElements({ title });
      have.add(title.toLowerCase());
      out.push({ id: newId("ccs"), title, against: clean1(c.against).slice(0, 120) || "Plaintiff", elements, facts, why: clean1(c.why).slice(0, 300) });
    });
    return out;
  }

  /**
   * Brings a counterclaim: adds it to the case's Counts as ours, puts its elements on the board and links the
   * supporting facts to the claim as suggestions to check. Returns { count } or { error }.
   */
  function add(caseData, claim, { newCountId } = {}) {
    if (!weDefend(caseData)) return { error: "Counterclaims are for the defendant's side. Set Our side to Defendant first." };
    const title = clean1(claim && claim.title).replace(/^counter-?claim:\s*/i, "");
    if (!title) return { error: "Name the claim." };
    if (ours(caseData).some(c => str(c.title).toLowerCase().replace(/^counter-?claim:\s*/, "") === title.toLowerCase())) return { error: `You already have a counterclaim for ${title}.` };
    const against = clean1(claim.against) || "Plaintiff";
    const facts = (claim.facts || []).map(Number).filter(n => caseData.timeline && caseData.timeline[n - 1]);
    const description = clean1(claim.description) || facts.map(n => clean1(caseData.timeline[n - 1].event)).join(" ").slice(0, 2000);
    if (!Array.isArray(caseData.counts)) caseData.counts = [];
    const count = { id: newCountId ? newCountId() : newId("cnt"), title: `Counterclaim: ${title}`, description, answer: "", servedBy: "DEFENDANT", against, facts };
    caseData.counts.push(count);
    const B = Board();
    const elements = (claim.elements && claim.elements.length ? claim.elements : B.suggestedElements({ title })).slice(0, 8);
    const added = elements.map(text => B.addElement(caseData, count.id, text)).filter(Boolean);
    const countCard = B.addCard(caseData, "count", count.id);
    facts.forEach(n => {
      const card = B.addCard(caseData, "event", B.uidOf(caseData.timeline[n - 1], "ev"));
      B.connect(caseData, card.id, countCard.id, "supports", { proposed: true, note: "Suggested with the counterclaim; check which element it proves" });
    });
    return { count, elements: added.length };
  }

  /** The counterclaim section, as numbered paragraphs, for the counts named (default: all of ours) */
  function section(caseData, { ids = null, start = 1, ourName = "Defendant", theirName = "Plaintiff" } = {}) {
    const list = ours(caseData).filter(c => !ids || ids.includes(c.id));
    if (!list.length) return null;
    const board = Board().boardOf(caseData);
    let n = start;
    const paras = [];
    const p = text => paras.push({ n: n++, text });
    const heads = [];
    p(`${ourName} brings these counterclaims against ${theirName} under ${timing(caseData).cite || "the applicable rules"}.`);
    const factNums = [...new Set(list.flatMap(c => c.facts || []))].sort((a, b) => a - b);
    const factsStart = n;
    factNums.forEach(k => { const t = caseData.timeline[k - 1]; if (t) p(`${t.date ? `On or about ${t.date}, ` : ""}${clean1(t.event).replace(/^./, ch => (t.date ? ch.toLowerCase() : ch))}`.replace(/([^.!?])$/, "$1.")); });
    const factsEnd = n - 1;
    list.forEach((c, i) => {
      heads.push({ at: n, title: `COUNTERCLAIM ${i + 1}: ${clean1(c.title).replace(/^counter-?claim:\s*/i, "").toUpperCase()}${c.against && c.against !== "Plaintiff" ? ` (against ${c.against})` : ""}` });
      p(factsEnd >= factsStart ? `${ourName} incorporates paragraphs ${factsStart} through ${factsEnd} above.` : `${ourName} incorporates the paragraphs above.`);
      board.elements.filter(e => e.countKey === c.id).forEach(e => p(`${clean1(e.text).replace(/\bwe\b/gi, ourName).replace(/\bus\b/gi, ourName).replace(/\bour\b/gi, `${ourName}'s`).replace(/\bthey\b/gi, theirName).replace(/\btheir\b/gi, `${theirName}'s`).replace(/\bthem\b/gi, theirName).replace(/\bwere excused\b/, "was excused")}.`.replace(/\.\.$/, ".")));
    });
    return { paragraphs: paras, heads, next: n };
  }

  return { CLAIMS, COMPULSORY, weDefend, ours, timing, ourFacts, candidates, SCHEMA, messages, clean, add, section };
});
