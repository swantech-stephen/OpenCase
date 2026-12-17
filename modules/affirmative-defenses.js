// Affirmative defenses (#614): reads the defenses in the Answer and, for each, shows what facts (if any) were pled
// behind it. It flags a defense stated as a bare label, a "reservation of the right to add defenses" (not a
// defense), a denial dressed up as a defense, and a contract defense raised against tort counts only. From there a
// person can add contention discovery aimed at a defense, or draft a motion to strike the flagged ones.
// Reading aid only: courts differ on how much a defense must plead. Dual-format, no DOM code.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AffirmativeDefenses = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const str = v => (v == null ? "" : String(v));
  const clip = (s, n) => (str(s).length > n ? `${str(s).slice(0, n - 1)}…` : str(s));
  const pageText = pg => str(pg && (pg.rawText || pg.textExtract || pg.extractedText || pg.text));

  // Common defenses: what each needs, and whether it answers contract claims, tort claims or any claim
  const CATALOG = [
    { id: "limitations", name: "Statute of limitations", re: /statute\s+of\s+limitations?|time[-\s]barred|limitations\s+period/i, fit: "any",
      elements: ["When the claim accrued", "The limitations period that applies", "That suit was filed after it ran"] },
    { id: "repose", name: "Statute of repose", re: /statute\s+of\s+repose/i, fit: "any", elements: ["The triggering event and its date", "The repose period", "That suit was filed after it ran"] },
    { id: "laches", name: "Laches", re: /\blaches\b/i, fit: "any", elements: ["Unreasonable delay in bringing the claim", "Prejudice to the defendant from the delay"] },
    { id: "waiver", name: "Waiver", re: /\bwaive[rd]?\b/i, fit: "any", elements: ["A known right", "An intentional giving up of that right (words or conduct)"] },
    { id: "estoppel", name: "Estoppel", re: /\bestopp(el|ed)\b(?!.*collateral)/i, fit: "any", elements: ["A representation or conduct by the plaintiff", "Reasonable reliance on it", "Harm from that reliance"] },
    { id: "unclean", name: "Unclean hands", re: /unclean\s+hands/i, fit: "any", elements: ["Inequitable conduct by the plaintiff", "Directly related to the claim"] },
    { id: "mitigate", name: "Failure to mitigate damages", re: /mitigat/i, fit: "any", elements: ["Steps the plaintiff reasonably could have taken", "That they would have reduced the damages, and by how much"] },
    { id: "comparative", name: "Comparative or contributory negligence", re: /(comparative|contributory)\s+(negligence|fault)|own\s+negligence/i, fit: "tort", elements: ["A duty of care the plaintiff owed to themselves", "The plaintiff's careless act", "That it caused part of the harm"] },
    { id: "assumption", name: "Assumption of risk", re: /assum(ed|ption\s+of)\s+(the\s+)?risks?/i, fit: "tort", elements: ["The plaintiff knew of the specific risk", "And voluntarily chose to face it"] },
    { id: "accord", name: "Accord and satisfaction", re: /accord\s+and\s+satisfaction/i, fit: "contract", elements: ["A disputed claim", "An agreement to accept something else in its place", "Performance of that agreement"] },
    { id: "payment", name: "Payment", re: /\bpayment\b|\bpaid\s+in\s+full\b/i, fit: "contract", elements: ["The amount owed", "When and how it was paid"] },
    { id: "release", name: "Release", re: /\breleased?\b/i, fit: "any", elements: ["A signed release", "That covers this claim"] },
    { id: "frauds", name: "Statute of frauds", re: /statute\s+of\s+frauds/i, fit: "contract", elements: ["A kind of contract the statute covers", "No signed writing"] },
    { id: "consideration", name: "Failure of consideration", re: /(failure|lack|want)\s+of\s+consideration/i, fit: "contract", elements: ["What was promised in exchange", "That it was never given"] },
    { id: "setoff", name: "Set-off or recoupment", re: /set[-\s]?off|recoupment/i, fit: "any", elements: ["A debt the plaintiff owes the defendant", "Its amount"] },
    { id: "consent", name: "Consent", re: /\bconsent(ed)?\b/i, fit: "tort", elements: ["The plaintiff agreed to the act", "The act stayed within what was agreed"] },
    { id: "justification", name: "Justification or privilege", re: /\bjustif(ied|ication)\b|\bprivileged?\b/i, fit: "tort", elements: ["The legal right or duty relied on", "The facts that brought it into play"] },
    { id: "goodfaith", name: "Good faith", re: /good\s+faith/i, fit: "any", elements: ["What the defendant believed", "Why that belief was reasonable"] },
    { id: "resjudicata", name: "Res judicata or collateral estoppel", re: /res\s+judicata|collateral\s+estoppel|claim\s+preclusion|issue\s+preclusion/i, fit: "any", elements: ["An earlier case and its final judgment", "The same parties (or those in privity)", "The same claim or issue"] },
    { id: "arbitration", name: "Arbitration agreement", re: /arbitrat/i, fit: "any", elements: ["A signed agreement to arbitrate", "That covers this dispute"] },
    { id: "illegality", name: "Illegality", re: /illegal(ity)?|against\s+public\s+policy/i, fit: "contract", elements: ["The law or policy violated", "How the agreement violates it"] },
    { id: "fraud", name: "Fraud or duress", re: /\bfraud(ulent)?\b|\bduress\b|undue\s+influence/i, fit: "contract", elements: ["The false statement or pressure, with who, what, when and where (fraud must be pled with particularity)", "That it induced the agreement"] },
    { id: "standing", name: "Lack of standing", re: /\bstanding\b|real\s+party\s+in\s+interest/i, fit: "any", elements: ["Why the plaintiff isn't the right person to bring the claim"] },
    { id: "service", name: "Insufficient process or service", re: /insufficien(t|cy)\s+(of\s+)?(process|service)|improper\s+service/i, fit: "any", elements: ["What was wrong with the papers or how they were served"] },
    { id: "jurisdiction", name: "Lack of jurisdiction or venue", re: /jurisdiction|improper\s+venue|\bvenue\b/i, fit: "any", elements: ["Why this court can't hear the case or isn't the right place"] }
  ];

  // Not defenses at all
  const RESERVATION = /reserves?\s+the\s+right|right\s+to\s+(assert|add|amend|supplement)\s+(additional|further|other)|additional\s+defenses\s+(as|that)\s+(they|it)\s+(become|may)/i;
  const FAILURE_TO_STATE = /fail(s|ed|ure)?\s+(of\s+the\s+complaint\s+)?to\s+state\s+a\s+claim/i;
  const DENIAL = /^(defendants?\s+)?(den(y|ies)|generally\s+den)/i;

  const CONTRACT_WORDS = /contract|agreement|lease|warranty|promissory|account|breach\s+of\s+(the\s+)?(contract|agreement|lease)|quantum\s+meruit|unjust\s+enrichment|note\b/i;
  const TORT_WORDS = /negligen|conversion|trespass|fraud|defamation|libel|slander|battery|assault|infliction|nuisance|tortious|interference|bailment|wrongful|malicious|false\s+imprisonment|strict\s+liability/i;

  // Sentences that state facts: dates, money, people doing things, "because"/"in that"
  const FACT = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\$\s?\d|\b(because|in\s+that|specifically|namely|including\s+(but\s+not\s+limited\s+to\s+)?(by|when))\b|\b(signed|paid|received|sent|told|agreed|delivered|failed\s+to\s+(pay|return|notify|inspect|repair|deliver)|waited|knew|filed|accepted|cashed|refused)\b/i;
  const BOILER = /^(defendants?|plaintiffs?|the\s+(complaint|claims?)|plaintiff'?s?\s+claims?)\b.{0,60}\b(barred|fail|limited|reduced|subject)\b/i;

  const ORD = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
  const ITEM_HEAD = new RegExp(`^\\s*(?:(?:${ORD.join("|")}|\\d{1,2}(?:st|nd|rd|th)?)\\s+(?:separate\\s+|additional\\s+|affirmative\\s+)*defen[sc]e\\b|(?:affirmative\\s+|additional\\s+)?defen[sc]e\\s+(?:no\\.?\\s*)?\\d{1,2}\\b)[^\\n]*`, "i");
  const SECTION = /^\s*(?:affirmative\s+(?:and\s+other\s+)?defen[sc]es|additional\s+defen[sc]es|defen[sc]es(?:\s+and\s+affirmative\s+defen[sc]es)?)\s*:?\s*$/i;
  const END = /^\s*(wherefore|prayer\s+for\s+relief|respectfully\s+submitted|certificate\s+of\s+service|counterclaims?\b|jury\s+demand|verification)/i;
  const NUMBERED = /^\s*(\d{1,2})\.\s+(.*)$/;

  /** The Answer's lines, each with its page number */
  function linesOf(pages) {
    const out = [];
    (pages || []).forEach((pg, i) => pageText(pg).split(/\r?\n/).forEach(l => out.push({ text: l, page: i + 1 })));
    return out;
  }

  /** The defenses written in the Answer: [{ n, heading, text, page }] */
  function parse(pages) {
    const lines = linesOf(pages);
    const items = [];
    let inSection = false, cur = null, numberedOnly = false;
    const close = () => { if (cur) { cur.text = cur.text.replace(/\s+/g, " ").trim(); if (cur.text || cur.heading) items.push(cur); cur = null; } };
    for (const l of lines) {
      const t = l.text.trim();
      if (!t) continue;
      if (SECTION.test(t)) { close(); inSection = true; numberedOnly = true; continue; }
      const head = t.match(ITEM_HEAD);
      if (head) {
        close();
        inSection = true; numberedOnly = false;
        const rest = t.slice(head[0].length).replace(/^[\s:.—-]+/, "");
        const name = head[0].replace(/^[^:—-]*?defen[sc]e\b(?:\s+(?:no\.?\s*)?\d{1,2})?[\s:.—-]*/i, "").trim();
        cur = { heading: head[0].trim(), name, text: rest, page: l.page };
        continue;
      }
      if (!inSection) continue;
      if (END.test(t)) { close(); inSection = false; continue; }
      const num = numberedOnly && t.match(NUMBERED);
      if (num) { close(); cur = { heading: `Defense ${num[1]}`, name: "", text: num[2], page: l.page }; continue; }
      if (cur) cur.text += ` ${t}`;
      else if (numberedOnly && t.length > 25) cur = { heading: `Defense ${items.length + 1}`, name: "", text: t, page: l.page };
    }
    close();
    return items.map((d, i) => ({ n: i + 1, heading: d.heading, name: d.name, text: d.text, page: d.page }));
  }

  /** What kinds of claims the case has: { contract, tort } */
  function claimKinds(caseData) {
    const counts = (caseData && caseData.counts) || [];
    const titles = counts.map(c => `${str(c.title)} ${str(c.description).slice(0, 200)}`);
    return { contract: titles.some(t => CONTRACT_WORDS.test(t)), tort: titles.some(t => TORT_WORDS.test(t)), any: titles.length > 0 };
  }

  const sentencesOf = text => str(text).split(/(?<=[.;])\s+(?=[A-Z(])/).map(s => s.trim()).filter(Boolean);

  /** One defense, read: { ...defense, kind, elements, facts, flags: [{ id, text }] } */
  function review(d, kinds) {
    const label = `${d.name} ${d.text}`;
    const kind = CATALOG.find(c => c.re.test(d.name)) || CATALOG.find(c => c.re.test(d.text.slice(0, 260))) || null;
    const facts = sentencesOf(d.text).filter(s => FACT.test(s) && !BOILER.test(s));
    const words = d.text.split(/\s+/).filter(Boolean).length;
    const flags = [];
    if (RESERVATION.test(label)) flags.push({ id: "reservation", text: "Reserves the right to add defenses later. That isn't a defense; many courts strike it, and new defenses need leave to amend." });
    else if (FAILURE_TO_STATE.test(label) && !kind) flags.push({ id: "not-defense", text: "Failure to state a claim attacks the complaint itself; many courts say it isn't an affirmative defense." });
    else if (DENIAL.test(d.text) && !kind) flags.push({ id: "not-defense", text: "This denies the claim rather than raising a new reason to defeat it, so it isn't an affirmative defense." });
    if (!flags.length && !facts.length && words < 60) flags.push({ id: "bare", text: "Stated as a label with no facts behind it: it doesn't say who did what, or when." });
    if (kind && kinds.any) {
      if (kind.fit === "contract" && kinds.tort && !kinds.contract) flags.push({ id: "mismatch", text: `${kind.name} answers contract claims, but the counts here sound in tort.` });
      if (kind.fit === "tort" && kinds.contract && !kinds.tort) flags.push({ id: "mismatch", text: `${kind.name} answers tort claims, but the counts here are about a contract.` });
    }
    return {
      ...d,
      kind: kind ? kind.id : "",
      kindName: kind ? kind.name : (d.name || clip(d.text, 60)),
      elements: kind ? kind.elements.slice() : [],
      facts: facts.map(s => clip(s, 300)),
      flags
    };
  }

  /** Every defense in the Answer, reviewed: { defenses, flagged, source, error? } */
  function analyze(caseData) {
    const answer = Docs() && Docs().answer ? Docs().answer(caseData) : null;
    const pages = answer && Array.isArray(answer.pages) ? answer.pages : [];
    if (!pages.length) return { defenses: [], flagged: 0, error: "There is no Answer in the case yet. Upload it under Documents first." };
    const kinds = claimKinds(caseData);
    const defenses = parse(pages).map(d => review(d, kinds));
    return { defenses, flagged: defenses.filter(d => d.flags.length).length, kinds, ...(defenses.length ? {} : { error: "No affirmative defenses section was found in the Answer." }) };
  }

  const describe = d => `${d.heading}${d.kindName && !d.heading.toLowerCase().includes(d.kindName.toLowerCase()) ? ` (${d.kindName})` : ""}`;

  /** Contention discovery aimed at one defense */
  function discoveryFor(d) {
    const what = `the ${describe(d)} in your Answer${d.text ? ` ("${clip(d.text, 140)}")` : ""}`;
    return {
      interrogatory: `State every fact that supports ${what}, identify each person with knowledge of those facts, and identify each document that supports it.`,
      rfp: `Produce every document that supports or relates to ${what}.`
    };
  }

  const LAW = {
    US: { cite: "Fed. R. Civ. P. 12(f)", time: "within 21 days after being served with the Answer", source: "https://www.law.cornell.edu/rules/frcp/rule_12" },
    GA: { cite: "O.C.G.A. § 9-11-12(f)", time: "within 30 days after being served with the Answer", source: "https://law.justia.com/codes/georgia/title-9/chapter-11/article-3/section-9-11-12/" }
  };
  const lawOf = id => LAW[id] || LAW.US;

  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /** The body of a motion to strike the given defenses (HTML paragraphs) */
  function motionBody(defenses, { law = "US", filer = "Plaintiff", other = "Defendant" } = {}) {
    const L = lawOf(law);
    const list = defenses.map(d => `<li><strong>${esc(describe(d))}</strong> (Answer, Pg ${d.page}): “${esc(clip(d.text, 400))}” ${esc(d.flags.map(f => f.text).join(" "))}</li>`).join("");
    return `<p>${esc(filer)} moves the Court under ${esc(L.cite)} to strike the following defenses from ${esc(other)}'s Answer as insufficient.</p>
      <p><strong>Standard.</strong> The court may strike an insufficient defense from a pleading. A defense that is only a label, with no facts showing how it applies, gives no fair notice of what it is based on. This motion is made ${esc(L.time)}.</p>
      <p><strong>The defenses.</strong></p><ol>${list}</ol>
      <p>Each of these defenses is stated as a conclusion without facts, is not an affirmative defense, or does not apply to the claims pled. Keeping them in the case would require discovery into defenses that have no stated basis.</p>
      <p>WHEREFORE, ${esc(filer)} asks the Court to strike the defenses listed above, or in the alternative to order ${esc(other)} to replead them with the facts on which they rest.</p>`;
  }

  return { CATALOG, LAW, lawOf, parse, claimKinds, review, analyze, discoveryFor, motionBody, describe };
});
