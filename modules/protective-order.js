// Protective orders (#502): a stipulated confidentiality order drafted from a plain-language form, a check of the
// other side's proposed order against it, the documents designated confidential in both directions, and drafts that
// cite one (which may need filing under seal). Pure logic for the page, the agent tool and the tests.
//   caseData.protectiveOrder = { status: "none" | "proposed" | "entered", enteredOn, terms: {...}, theirText }
//   Ours: ex.production.confidentiality (production-export.js). Theirs: ex.theirDesignation = { level, on }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProtectiveOrder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const production = () => (isNode ? require("./production-export") : self.ProductionExport);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  const RULES = {
    US: { cite: "Fed. R. Civ. P. 26(c)", clawback: "Fed. R. Evid. 502(d)", source: "https://www.law.cornell.edu/rules/frcp/rule_26" },
    GA: { cite: "O.C.G.A. § 9-11-26(c)", clawback: "", source: "https://law.justia.com/codes/georgia/title-9/chapter-11/article-5/section-9-11-26/" }
  };
  const rulesFor = id => RULES[id] || RULES.US;

  const CATEGORIES = {
    medical: "medical and mental health records",
    financial: "tax returns, bank and other financial records",
    personnel: "personnel and employment files",
    business: "trade secrets and confidential business information",
    identifiers: "Social Security numbers, account numbers, birth dates and home addresses",
    minors: "information about minors"
  };
  const WHO = {
    parties: "the parties, including a party who represents themselves",
    counsel: "counsel of record and their staff",
    experts: "experts and consultants who sign the acknowledgment (Exhibit A)",
    court: "the court and its staff",
    reporters: "court reporters and videographers",
    mediators: "mediators",
    witnesses: "witnesses at a deposition or trial, for the documents they wrote or received"
  };

  const DEFAULT_TERMS = {
    categories: ["medical", "financial", "identifiers"], other: "", aeo: false,
    who: ["parties", "counsel", "experts", "court", "reporters", "mediators", "witnesses"],
    challengeDays: 14, endDays: 60, endAction: "return or destroy", clawback: true
  };

  function state(caseData) {
    const p = caseData.protectiveOrder && typeof caseData.protectiveOrder === "object" ? caseData.protectiveOrder : {};
    p.status = ["none", "proposed", "entered"].includes(p.status) ? p.status : "none";
    p.terms = clean(p.terms || {});
    caseData.protectiveOrder = p;
    return p;
  }

  function clean(t = {}) {
    const d = DEFAULT_TERMS;
    const pick = (v, keys, dflt) => (Array.isArray(v) ? v.filter(k => keys.includes(k)) : dflt.slice());
    const days = (v, dflt) => { const n = Math.round(Number(v)); return n > 0 && n < 366 ? n : dflt; };
    return {
      categories: pick(t.categories, Object.keys(CATEGORIES), d.categories),
      other: str(t.other).trim(),
      aeo: !!t.aeo,
      who: pick(t.who, Object.keys(WHO), d.who),
      challengeDays: days(t.challengeDays, d.challengeDays),
      endDays: days(t.endDays, d.endDays),
      endAction: ["return or destroy", "return", "destroy"].includes(t.endAction) ? t.endAction : d.endAction,
      clawback: t.clawback == null ? d.clawback : !!t.clawback
    };
  }

  function update(caseData, fields = {}) {
    const p = state(caseData);
    if (fields.terms) p.terms = clean({ ...p.terms, ...fields.terms });
    if ("status" in fields && ["none", "proposed", "entered"].includes(fields.status)) p.status = fields.status;
    if ("enteredOn" in fields) p.enteredOn = ISO.test(str(fields.enteredOn)) ? fields.enteredOn : "";
    if ("theirText" in fields) p.theirText = str(fields.theirText);
    return p;
  }

  /** The order's numbered paragraphs and the acknowledgment, between the caption and the signatures */
  function bodyHtml(terms, { law = "US", selfRepresented = false } = {}) {
    const t = clean(terms);
    const r = rulesFor(law);
    const cats = [...t.categories.map(k => CATEGORIES[k]), ...(t.other ? [t.other] : [])];
    const who = t.who.map(k => WHO[k]);
    const paras = [
      `The parties stipulate, and the Court orders under ${r.cite}, that this order governs documents and information produced or disclosed in this action that a party designates as confidential.`,
      `<strong>What may be designated.</strong> A party may designate as CONFIDENTIAL only material it believes in good faith is ${cats.length ? cats.map(esc).join("; ") : "not public and would cause harm if disclosed"}. Public information and information the receiving party already had lawfully may not be designated. Designation is made by marking each page "CONFIDENTIAL" or, for testimony, by stating it on the record or in writing within 30 days after the transcript is received.`,
      t.aeo ? `<strong>Attorneys' eyes only.</strong> Material whose disclosure to the other party would cause serious competitive or personal harm may be designated CONFIDENTIAL – ATTORNEYS' EYES ONLY and shown only to counsel of record, experts and the Court${selfRepresented ? ", except that a party who represents themselves may see it, and the parties will confer about any special handling" : ""}.` : "",
      `<strong>Who may see it.</strong> Confidential material may be used only for this action and shown only to: ${who.map(esc).join("; ")}.`,
      `<strong>Challenging a designation.</strong> A party may challenge a designation at any time by written notice. The parties shall confer in good faith within ${t.challengeDays} days. If they cannot agree, the designating party may ask the Court to uphold the designation and bears the burden of showing good cause; the material stays protected until the Court rules.`,
      `<strong>Filing.</strong> A party who wishes to file confidential material shall either file it under seal as the Court's rules require, with a motion to seal where needed, or give the designating party enough notice to seek sealing. This order does not itself seal anything filed with the Court.`,
      t.clawback ? `<strong>Inadvertent disclosure.</strong> Producing privileged or protected material by mistake does not waive the privilege or protection${r.clawback ? ` (${r.clawback})` : ""}. On written notice, the receiving party shall return or destroy it and its copies promptly.` : "",
      `<strong>At the end of the case.</strong> Within ${t.endDays} days after the case ends, including any appeal, each receiving party shall ${t.endAction === "return or destroy" ? "return or destroy" : t.endAction} the confidential material and its copies, except that counsel may keep one archive copy of filings and correspondence. The duties in this order continue after the case ends.`,
      `Nothing in this order restricts a party's use of its own documents or information. This order does not decide whether any material is admissible, and any party may ask the Court to change it.`
    ].filter(Boolean);
    const ack = `<div style="page-break-before: always;"><p style="text-align: center;"><strong>EXHIBIT A<br>ACKNOWLEDGMENT AND AGREEMENT TO BE BOUND</strong></p>
      <p style="text-indent: 36pt;">I have read the Protective Order entered in this action, understand it, and agree to be bound by it. I will use confidential material only for this action and will not disclose it except as the order allows. I submit to the Court's jurisdiction to enforce the order.</p>
      <p>Name: ____________________________<br>Signature: ________________________<br>Date: ____________________________</p></div>`;
    return `<ol>${paras.map(p => `<li style="margin-bottom: 10px;">${p}</li>`).join("")}</ol>` + ack;
  }

  // What to look for in the other side's proposed order (a reading aid, not legal advice)
  const CHECKS = [
    { id: "aeo-self", level: "warn", test: (t, o) => o.selfRepresented && /attorneys?['’]?\s*eyes[\s-]*only|\bAEO\b/i.test(t) && !/(eyes[\s-]*only|AEO)[^.]{0,200}(represents?\s+(themselves|himself|herself)|self-represented|pro se)/i.test(t),
      text: "It has an attorneys' eyes only tier. A party who represents themselves has no attorney, so you could be kept from seeing documents in your own case. Ask for an exception that lets you see them." },
    { id: "no-challenge", level: "warn", test: t => !/challeng|dispute[sd]?\s+(a|the|any)\s+designation|object(ion)?s?\s+to\s+(a|the|any)\s+designation/i.test(t),
      text: "There is no way to challenge a designation. Ask for a procedure: written notice, a meeting to confer, then the designating party asks the court." },
    { id: "burden", level: "warn", test: t => /burden[^.]{0,80}(challeng\w*|receiving|objecting)\s+part/i.test(t) && !/burden[^.]{0,60}designating\s+part/i.test(t),
      text: "It puts the burden on the party who challenges a designation. Usually the party who designated must show good cause." },
    { id: "blanket", level: "warn", test: t => /(all|any)\s+(documents?|materials?|information)\s+(produced|disclosed)[^.]{0,60}(shall\s+be\s+)?(deemed|treated\s+as)\s+confidential/i.test(t),
      text: "It treats everything produced as confidential. Ask that only material designated in good faith be protected." },
    { id: "sealing", level: "warn", test: t => /(all|any)\s+(filings?|papers|documents|pleadings|briefs)[^.]{0,80}(shall|must|will)\s+be\s+(filed\s+)?(under\s+seal|sealed)|automatically\s+(be\s+)?sealed/i.test(t),
      text: "It seals filings broadly. Courts require a reason to seal each document; ask that only confidential material be filed under seal, as the court's rules provide." },
    { id: "no-end", level: "info", test: t => !/(return|destroy|destruction)/i.test(t),
      text: "It doesn't say what happens to the documents when the case ends. Usually they are returned or destroyed within a set time." },
    { id: "penalty", level: "warn", test: t => /liquidated\s+damages|penalt(y|ies)\s+of\s+\$/i.test(t),
      text: "It sets money penalties for a breach. That is unusual; ask why, or ask that the court decide any remedy." },
    { id: "no-clawback", level: "info", test: t => !/inadvertent|claw[\s-]*back|502\(d\)/i.test(t),
      text: "There is no clause for documents produced by mistake (claw-back). It protects both sides." },
    { id: "own-docs", level: "warn", test: t => !/(own|its)\s+(documents|information|material)[^.]{0,80}(not\s+(restrict|limit)|nothing)|nothing\s+in\s+this\s+order\s+restricts[^.]{0,40}own/i.test(t),
      text: "It doesn't say each side may still use its own documents freely. Ask for that sentence." }
  ];

  /** Flags in their proposed order: [{ id, level, text }] */
  function compare(text, { selfRepresented = false } = {}) {
    const t = str(text).replace(/\s+/g, " ");
    if (t.trim().length < 40) return [];
    return CHECKS.filter(c => c.test(t, { selfRepresented })).map(({ id, level, text }) => ({ id, level, text }));
  }

  const LEVELS = { confidential: "Confidential", aeo: "Attorneys' eyes only" };
  const theirsOf = ex => (ex && ex.theirDesignation && LEVELS[ex.theirDesignation.level] ? ex.theirDesignation.level : "");

  /** Marks one of their documents as designated by them (level "" clears it) */
  function setTheirs(ex, level, on = "") {
    if (LEVELS[level]) ex.theirDesignation = { level, on: ISO.test(str(on)) ? on : "" };
    else delete ex.theirDesignation;
    return theirsOf(ex);
  }

  /** Every designated document: [{ ex, id, by: "us" | "them", level }] */
  function designated(caseData) {
    const P = production();
    const out = [];
    for (const ex of docs().exhibits(caseData)) {
      const ours = P.confidentialityOf(ex);
      if (ours) out.push({ ex, id: ex.id, by: "us", level: ours });
      const theirs = theirsOf(ex);
      if (theirs) out.push({ ex, id: ex.id, by: "them", level: theirs });
    }
    return out;
  }

  const textOf = html => str(html).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const mentions = (text, id) => new RegExp(`(^|[^\\w])${str(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/^Exhibit\s+/i, "Ex(?:h(?:ibit)?)?\\.?\\s*")}(?![\\w])`, "i").test(text);

  /** Drafts that cite a designated document, which may need filing under seal: [{ draft, title, exhibits }] */
  function sealWarnings(caseData) {
    const list = designated(caseData);
    if (!list.length) return [];
    const out = [];
    for (const d of caseData.drafts || []) {
      if (d.type === "protective-order") continue;
      const text = textOf(d.html);
      const hit = [...new Set(list.filter(x => x.id && mentions(text, x.id)).map(x => x.id))];
      if (hit.length) out.push({ draft: d.id, title: d.title, exhibits: hit });
    }
    return out;
  }

  return { RULES, rulesFor, CATEGORIES, WHO, DEFAULT_TERMS, LEVELS, state, clean, update, bodyHtml, compare, theirsOf, setTheirs, designated, sealWarnings };
});
