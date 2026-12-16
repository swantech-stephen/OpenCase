// Motion builder (issue #270): drafts a motion (to compel, to dismiss, in limine, for summary judgment) from the case
// file. Facts come only from the chronology and the record, each cited with a #[…] tag that resolves in the case;
// law comes only from the authorities offered (the motion's rule for the court's jurisdiction, and statutes saved
// in the case's law library); elements come from the proof chart. Pure logic shared by the browser and the tests;
// the screen is open-motion-builder.js, which also runs the citation check on the finished draft.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MotionBuilder = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (name, global) => (isNode ? require(`./${name}`) : self[global]);
  const refs = () => need("exhibit-ref", "ExhibitRef");
  const board = () => need("case-board", "CaseBoard");
  const law = () => need("law-references", "LawReferences");
  const caseDocs = () => need("case-documents", "CaseDocs");

  /** The text of their motion for a protective order, from the case documents ("" if none is in the case) */
  function theirMotionText(caseData, max = 8000) {
    let docs = [];
    try { docs = caseDocs().entries(caseData).map(e => e.doc); } catch { docs = []; }
    const d = docs.find(x => /protective\s+order/i.test([x.name, x.id, x.description, x.userDescription, ...(x.tags || [])].join(" ")));
    if (!d) return "";
    const text = (d.pages || []).map(p => str(p.rawText || p.text)).join("\n").replace(/[ \t]+/g, " ").trim();
    return text.length > max ? `${text.slice(0, max)}…` : text;
  }
  const str = v => (v == null ? "" : String(v));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const TAG = /#\[([^\]]+)\]/g;
  const CORNELL = "https://www.law.cornell.edu/rules/";

  // The motion's own rules, per jurisdiction. Georgia and federal citations are in the law library
  // (ga-law-library.js, law-references.js) or the Federal Rules of Evidence on Cornell LII.
  const MOTIONS = {
    compel: {
      title: "Motion to Compel Discovery", short: "to compel",
      rules: { GA: ["O.C.G.A. § 9-11-37", "O.C.G.A. § 9-11-26"], US: ["Fed. R. Civ. P. 37", "Fed. R. Civ. P. 26"] },
      ask: "an order compelling complete answers and responses, and reasonable expenses as the rule allows",
      focus: "Each request we served that the other side didn't answer, answered incompletely or only objected to, quoted with their response."
    },
    protective: {
      title: "Response to Motion for Protective Order and Motion to Compel", short: "answering their protective order motion and asking for production",
      rules: { GA: ["O.C.G.A. § 9-11-26", "O.C.G.A. § 9-11-37"], US: ["Fed. R. Civ. P. 26", "Fed. R. Civ. P. 37"] },
      ask: "denial of the protective order (or, at most, a narrower order such as a confidentiality order) and an order compelling the responses and production, with reasonable expenses as the rule allows",
      focus: "Answer each reason THEIR MOTION gives, one by one. Show why the withheld discovery is relevant to the claims and proportional to the case, that good cause needs specific facts rather than general statements, and offer a less drastic option where their worry is privacy or confidentiality. Then list each of our requests they refuse, quoted with their response."
    },
    dismiss: {
      title: "Motion to Dismiss for Failure to State a Claim", short: "to dismiss",
      rules: { GA: ["O.C.G.A. § 9-11-12"], US: ["Fed. R. Civ. P. 12(b)(6)", "Fed. R. Civ. P. 8"] },
      ask: "dismissal of the claims that fail to state a claim",
      focus: "Each claim in the complaint and which required element its allegations leave out. Argue only from what the complaint says."
    },
    limine: {
      title: "Motion in Limine", short: "in limine",
      rules: { GA: ["O.C.G.A. § 24-4-401", "O.C.G.A. § 24-4-403", "O.C.G.A. § 24-8-801", "O.C.G.A. § 24-9-901"], US: ["Fed. R. Evid. 401", "Fed. R. Evid. 403", "Fed. R. Evid. 801", "Fed. R. Evid. 901"] },
      ask: "an order excluding the evidence before trial",
      focus: "The evidence to keep out (or let in), why it is irrelevant, unfairly prejudicial, hearsay or not authenticated."
    },
    summary: {
      title: "Motion for Summary Judgment", short: "for summary judgment",
      rules: { GA: ["O.C.G.A. § 9-11-56"], US: ["Fed. R. Civ. P. 56"] },
      ask: "summary judgment on the claims where no genuine dispute of material fact remains",
      focus: "Each element of each claim and the undisputed facts (admissions first) that prove it."
    }
  };
  const FRE = { "401": "Test for Relevant Evidence", "403": "Excluding Relevant Evidence for Prejudice, Confusion, Waste of Time, or Other Reasons", "801": "Definitions That Apply to This Article; Exclusions from Hearsay", "901": "Authenticating or Identifying Evidence" };

  /** The authorities the draft may cite: [{ citation, title, source }] */
  function authorities(caseData, kind, jurisdictionId) {
    const m = MOTIONS[kind];
    if (!m) return [];
    const all = law().listStatutes(caseData);
    const find = cite => {
      const fre = /^Fed\. R\. Evid\. (\d+)$/.exec(cite);
      if (fre) return { citation: cite, title: FRE[fre[1]] || "", source: `${CORNELL}fre/rule_${fre[1]}` };
      const e = all.find(x => x.citation === cite || str(x.citation).startsWith(`${cite} `));
      return e ? { citation: e.citation, title: e.title || "", source: e.source || "" } : null;
    };
    const out = ((m.rules[jurisdictionId] || [])).map(find).filter(Boolean);
    // Statutes the user saved to the case's law library are offered too (they chose them for this case)
    (Array.isArray(caseData.statutes) ? caseData.statutes : []).forEach(s => {
      if (s && s.citation && !out.some(a => a.citation === s.citation)) out.push({ citation: s.citation, title: s.title || "", source: s.source || "" });
    });
    return out;
  }

  const resolves = (caseData, tag) => { try { return !!refs().resolve(caseData, str(tag).trim()); } catch (_) { return false; } };

  /** Chronology facts that carry at least one citation that resolves, as "[n] text (status)" */
  function citedFacts(caseData, { max = 60 } = {}) {
    return (caseData.timeline || []).map((t, i) => ({ t, i })).filter(({ t }) => t && t.event)
      .filter(({ t }) => [...str(t.event).matchAll(TAG)].some(m => resolves(caseData, m[1])))
      .slice(0, max)
      .map(({ t, i }) => `F${i + 1}. ${t.date ? `${t.date}: ` : ""}${clip(t.event, 400)}${t.status ? ` (${t.status}${t.response ? `: ${clip(t.response, 120)}` : ""})` : ""}`);
  }

  /** Our requests the other side hasn't answered well, quoted with their response */
  function discoveryProblems(caseData, { ours = "PLAINTIFF", max = 30 } = {}) {
    const sets = [["interrogatories", "Interrogatory"], ["documentRequests", "Request for Production"], ["admissions", "Request for Admission"]];
    const out = [];
    sets.forEach(([k, label]) => (caseData[k] || []).forEach((r, i) => {
      if (!r || (r.servedBy && str(r.servedBy).toUpperCase() !== ours)) return;
      const resp = str(r.response || r.answer).trim();
      const weak = !resp || /\bobject/i.test(resp) && !/\b(subject to|without waiving)\b[\s\S]*\b(see|attached|produced|produces|answers?|answered|states?|responds?|yes|no|admits?|deny|denies|denied)\b/i.test(resp) || /\b(will supplement|to be produced|investigation continues|unknown at this time)\b/i.test(resp);
      if (weak && out.length < max) out.push(`${label} No. ${r.number || i + 1}: ${clip(r.request || r.text || r.question, 300)}\n  Response: ${resp ? clip(resp, 300) : "(no response)"}`);
    }));
    return out;
  }

  /** The proof chart, one line per element */
  function elements(caseData) {
    try {
      if (!caseData.board || !(caseData.board.elements || []).length) return [];
      return board().proofChart(caseData).flatMap(c => c.elements.map(e => `${c.label}: ${clip(e.text, 200)} [${e.status}]${e.admissions.length ? ` Admitted: ${e.admissions.slice(0, 3).join("; ")}` : ""}${e.exhibits.length ? ` Exhibits: ${e.exhibits.slice(0, 3).join("; ")}` : ""}`));
    } catch (_) { return []; }
  }

  function exhibitsList(caseData, docs) {
    return (docs || []).slice(0, 40).map(ex => `${ex.id}: ${clip(ex.userDescription || ex.description, 200)}`);
  }

  const SCHEMA = {
    type: "object", additionalProperties: false,
    required: ["introduction", "facts", "argument", "relief"],
    properties: {
      introduction: { type: "string", description: "One paragraph: who moves, for what, under which rule." },
      facts: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "cites"],
        properties: { text: { type: "string" }, cites: { type: "array", items: { type: "string", description: "A #[…] tag copied from the facts given, e.g. #[Exhibit 1, Pg 2]" } } } } },
      argument: { type: "array", items: { type: "object", additionalProperties: false, required: ["heading", "paragraphs"],
        properties: { heading: { type: "string" }, paragraphs: { type: "array", items: { type: "string" } } } } },
      relief: { type: "string", description: "What the movant asks the Court to order." }
    }
  };

  function buildMessages(caseData, kind, { jurisdiction = { id: "US", name: "Federal" }, role = "plaintiff", focus = "", exhibits = [], caseTitle = "" } = {}) {
    const m = MOTIONS[kind];
    const auth = authorities(caseData, kind, jurisdiction.id);
    const facts = citedFacts(caseData);
    const parts = [
      `MOTION: ${m.title}. Court: ${jurisdiction.name}. We are the ${role}.${caseTitle ? ` Case: ${caseTitle}.` : ""}`,
      focus ? `WHAT THE USER WANTS IT TO COVER: ${clip(focus, 800)}` : "",
      `AUTHORITIES YOU MAY CITE (cite nothing else: no case law, no other statutes or rules):\n${auth.length ? auth.map(a => `- ${a.citation}${a.title ? `: ${a.title}` : ""}`).join("\n") : "- (none: argue from the facts and say the rule is to be added)"}`,
      `FACTS FROM THE RECORD (cite only these tags):\n${facts.join("\n") || "(none with citations)"}`,
      kind === "protective" ? `THEIR MOTION (for a protective order):\n${theirMotionText(caseData) || "(not in the case yet: argue from the discovery problems below and say their reasons are to be answered once their motion is added)"}` : "",
      kind === "compel" || kind === "protective" ? `DISCOVERY PROBLEMS:\n${discoveryProblems(caseData, { ours: role.toUpperCase() }).join("\n") || "(none found)"}` : "",
      kind === "summary" || kind === "dismiss" ? `PROOF CHART:\n${elements(caseData).join("\n") || "(no elements yet)"}` : "",
      kind === "limine" ? `EXHIBITS:\n${exhibitsList(caseData, exhibits).join("\n") || "(none)"}` : ""
    ].filter(Boolean);
    return [
      { role: "system", content: `You draft a ${m.title.toLowerCase()} for a self-represented ${role}. Write plain, formal court English. ${m.focus} ` +
        "Every fact you state must carry a #[…] citation copied exactly from FACTS FROM THE RECORD; leave out any fact you can't cite. " +
        "Cite law only from AUTHORITIES YOU MAY CITE, written exactly as listed. Never invent case names, quotes, dates or amounts. " +
        `Ask for ${m.ask}.` },
      { role: "user", content: parts.join("\n\n") }
    ];
  }

  // A legal citation in prose: a statute or rule, or a reported case ("123 Ga. App. 456")
  const LAW_CITE = /(O\.C\.G\.A\.\s*§+\s*[\d-]+(?:\([a-z0-9]+\))*|Fed\.\s*R\.\s*(?:Civ\.\s*P\.|Evid\.)\s*\d+(?:\([a-z0-9]+\))*|\d+\s*U\.S\.C\.\s*§+\s*[\d\w-]+|[A-Z][a-z]+\.\s*Stat\.\s*§+\s*[\d.-]+|\b\d{1,4}\s+(?:U\.S\.|S\.\s?Ct\.|F\.\s?(?:2d|3d|4th|Supp\.(?:\s?\dd)?)|Ga\.(?:\s?App\.)?|S\.E\.2d|So\.\s?(?:2d|3d)|N\.E\.2d)\s+\d{1,5})/g;

  /**
   * Cleans the reply: fact citations that don't resolve are dropped (a fact left with none is dropped), inline
   * #[…] tags that don't resolve are unwrapped, and legal citations not in the offered authorities are listed in
   * `unoffered` for the user to check.
   */
  function normalize(raw, caseData, offered = []) {
    const allowed = offered.map(a => a.citation.replace(/\s+/g, " "));
    let dropped = 0, droppedFacts = 0;
    const unoffered = new Set();
    const okTag = tag => resolves(caseData, tag.replace(/^#\[|\]$/g, ""));
    const clean = text => {
      const t = str(text).replace(TAG, (m, tag) => (resolves(caseData, tag) ? m : (dropped++, ""))).replace(/\s+([.,;:])/g, "$1").replace(/\s{2,}/g, " ").trim();
      (t.match(LAW_CITE) || []).forEach(c => { const n = c.replace(/\s+/g, " ").trim(); if (!allowed.some(a => n.startsWith(a) || a.startsWith(n))) unoffered.add(n); });
      return t;
    };
    const facts = (Array.isArray(raw && raw.facts) ? raw.facts : []).map(f => {
      const cites = (Array.isArray(f.cites) ? f.cites : []).map(c => str(c).trim()).map(c => (c.startsWith("#[") ? c : `#[${c}]`)).filter(c => (okTag(c) ? true : (dropped++, false)));
      const inline = [...str(f.text).matchAll(TAG)].filter(m => resolves(caseData, m[1])).length;
      return { text: clean(f.text), cites: [...new Set(cites)], cited: cites.length + inline > 0 };
    }).filter(f => f.text && (f.cited || (droppedFacts++, false))).map(({ text, cites }) => ({ text, cites }));
    const argument = (Array.isArray(raw && raw.argument) ? raw.argument : []).map(a => ({
      heading: clean(a.heading), paragraphs: (Array.isArray(a.paragraphs) ? a.paragraphs : []).map(clean).filter(Boolean)
    })).filter(a => a.heading || a.paragraphs.length);
    return { introduction: clean(raw && raw.introduction), facts, argument, relief: clean(raw && raw.relief), dropped, droppedFacts, unoffered: [...unoffered] };
  }

  /** The body of the motion as HTML (caption, signature and certificate are added by the screen) */
  function bodyHtml(motion, { esc = s => str(s) } = {}) {
    const p = t => `<p style="text-indent:0.5in">${esc(t)}</p>`;
    const cites = list => (list.length ? ` ${list.map(esc).join(" ")}` : "");
    return [
      motion.introduction ? p(motion.introduction) : "",
      motion.history || "",
      motion.facts.length ? `<h3 style="text-align:center">STATEMENT OF FACTS</h3>${motion.facts.map((f, i) => `<p style="text-indent:0.5in">${i + 1}. ${esc(f.text)}${cites(f.cites)}</p>`).join("")}` : "",
      motion.argument.length ? `<h3 style="text-align:center">ARGUMENT AND CITATION OF AUTHORITY</h3>${motion.argument.map((a, i) => `${a.heading ? `<h4>${String.fromCharCode(65 + (i % 26))}. ${esc(a.heading)}</h4>` : ""}${a.paragraphs.map(p).join("")}`).join("")}` : "",
      motion.relief ? `<h3 style="text-align:center">CONCLUSION</h3>${p(motion.relief)}` : ""
    ].join("\n");
  }

  return { MOTIONS, SCHEMA, theirMotionText, authorities, citedFacts, discoveryProblems, elements, buildMessages, normalize, bodyHtml, LAW_CITE };
});
