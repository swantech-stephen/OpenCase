// Motions in limine (#501): before trial, ask the court to rule on evidence ahead of time: keep out a prior
// conviction, unrelated bad acts, a document they never produced, a witness they never disclosed, hearsay; or let our
// evidence in. Topics are suggested from what the case holds (requests they didn't answer with documents, productions
// after discovery closed, character attacks in their filings); each motion cites the rule for its ground and only
// what's in the case. Rulings are tracked so they're at hand at trial. Information, not legal advice.
//
//   caseData.limine = { discoveryClosedOn, motions: [{ id: "ML1", ground, direction: "exclude"|"admit", what, why,
//     cites: [], source, ruling: { result: ""|"granted"|"denied"|"reserved"|"partial", date, notes } }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Limine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const node = typeof module === "object" && module.exports;
  const jurisdictions = () => (node ? require("./jurisdictions") : self.Jurisdictions);
  const theirProduction = () => (node ? require("./their-production") : self.TheirProduction);
  const caseDocs = () => (node ? require("./case-documents") : self.CaseDocs);
  const isObj = v => v && typeof v === "object" && !Array.isArray(v);
  const str = v => (v == null ? "" : String(v)).trim();
  const iso = v => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Each ground: what it's for, and the rule under federal law and Georgia's evidence code (which follows the FRE).
  const GROUNDS = {
    "not-produced": { label: "A document they never produced", US: "Fed. R. Civ. P. 37(c)(1)", GA: "O.C.G.A. § 9-11-37",
      argument: "A party that fails to provide information or documents in discovery may not use them at trial unless the failure was substantially justified or harmless." },
    "late-disclosure": { label: "Evidence disclosed after discovery closed", US: "Fed. R. Civ. P. 26(e), 37(c)(1)", GA: "O.C.G.A. § 9-11-26(e), § 9-11-37",
      argument: "Evidence produced after the close of discovery deprived the movant of any chance to test it." },
    "undisclosed-witness": { label: "A witness they never disclosed", US: "Fed. R. Civ. P. 26(a)(1), 37(c)(1)", GA: "O.C.G.A. § 9-11-26, § 9-11-37",
      argument: "A witness who was not identified in disclosures or discovery responses should not be allowed to testify." },
    "undisclosed-expert": { label: "Expert opinions not disclosed", US: "Fed. R. Civ. P. 26(a)(2), 37(c)(1); Fed. R. Evid. 702", GA: "O.C.G.A. § 24-7-702, § 9-11-26(b)(4)",
      argument: "Opinions not disclosed as required should be excluded, and any expert opinion must rest on sufficient facts and a reliable method." },
    "character": { label: "Character attacks and other bad acts", US: "Fed. R. Evid. 404(a), 404(b), 403", GA: "O.C.G.A. § 24-4-404, § 24-4-403",
      argument: "Evidence of a person's character or other acts is not admissible to show that they acted in keeping with it, and its unfair prejudice substantially outweighs any value." },
    "conviction": { label: "A prior conviction", US: "Fed. R. Evid. 609, 403", GA: "O.C.G.A. § 24-6-609, § 24-4-403",
      argument: "A prior conviction may be used, if at all, only within the limits of the rule; an old or unrelated conviction should be kept out." },
    "hearsay": { label: "Hearsay", US: "Fed. R. Evid. 801, 802", GA: "O.C.G.A. § 24-8-801, § 24-8-802",
      argument: "An out-of-court statement offered for its truth is hearsay and inadmissible unless an exception applies." },
    "settlement": { label: "Settlement offers and talks", US: "Fed. R. Evid. 408", GA: "O.C.G.A. § 24-4-408",
      argument: "Offers to compromise and statements made in settlement talks are not admissible to prove or disprove the claim." },
    "insurance": { label: "Insurance", US: "Fed. R. Evid. 411", GA: "O.C.G.A. § 24-4-411",
      argument: "Whether a person was or wasn't insured is not admissible to prove whether they acted negligently or wrongfully." },
    "remedial": { label: "Repairs or changes made afterwards", US: "Fed. R. Evid. 407", GA: "O.C.G.A. § 24-4-407",
      argument: "Measures taken after the event that would have made it less likely are not admissible to prove fault." },
    "prejudice": { label: "Unfairly prejudicial or confusing", US: "Fed. R. Evid. 403", GA: "O.C.G.A. § 24-4-403",
      argument: "Relevant evidence may be excluded when its value is substantially outweighed by unfair prejudice, confusion or wasted time." },
    "admit": { label: "Let our evidence in", US: "Fed. R. Evid. 104(a), 401, 402", GA: "O.C.G.A. § 24-1-104, § 24-4-401, § 24-4-402",
      argument: "The evidence is relevant and admissible, and a ruling before trial avoids interruptions in front of the jury." }
  };
  const RESULTS = { "": "Not ruled", granted: "Granted", denied: "Denied", partial: "Granted in part", reserved: "Reserved for trial" };
  const CHECK = "Courts set their own deadlines and forms for motions in limine (often in the pretrial order); check them. A ruling before trial may not preserve an objection: many courts still require you to object when the evidence comes up. This is information, not legal advice.";

  const lawOf = caseData => { try { return jurisdictions().forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; } };
  const ruleFor = (ground, law) => (GROUNDS[ground] ? GROUNDS[ground][law === "GA" ? "GA" : "US"] : "");

  const peek = caseData => (isObj(caseData && caseData.limine) ? caseData.limine : null);
  const list = caseData => { const s = peek(caseData); return s && Array.isArray(s.motions) ? s.motions : []; };
  function state(caseData) {
    if (!isObj(caseData.limine)) caseData.limine = {};
    const s = caseData.limine;
    if (!Array.isArray(s.motions)) s.motions = [];
    s.discoveryClosedOn = iso(s.discoveryClosedOn);
    return s;
  }
  const get = (caseData, id) => list(caseData).find(m => m.id === id) || null;
  const splitCites = v => (Array.isArray(v) ? v : String(v || "").split(/[;\n]/)).map(str).filter(Boolean);

  function add(caseData, { ground = "prejudice", direction, what = "", why = "", cites = [], source = "" } = {}) {
    if (!GROUNDS[ground]) return { error: `Unknown ground: ${ground}.` };
    if (!str(what)) return { error: "Say what evidence this is about." };
    const s = state(caseData);
    if (s.motions.some(m => m.ground === ground && m.what.toLowerCase() === str(what).toLowerCase())) return { error: "That topic is already on the list." };
    const n = s.motions.reduce((x, m) => Math.max(x, parseInt(String(m.id).slice(2), 10) || 0), 0) + 1;
    const m = { id: `ML${n}`, ground, direction: direction === "admit" || ground === "admit" ? "admit" : "exclude", what: str(what).slice(0, 500),
      why: str(why).slice(0, 4000), cites: splitCites(cites), source: str(source).slice(0, 300), ruling: { result: "", date: "", notes: "" } };
    s.motions.push(m);
    return { motion: m };
  }

  function update(caseData, id, fields = {}) {
    const m = get(caseData, id);
    if (!m) return { error: `No motion ${id}.` };
    if (fields.ground && GROUNDS[fields.ground]) m.ground = fields.ground;
    if (fields.direction) m.direction = fields.direction === "admit" ? "admit" : "exclude";
    ["what", "why", "source"].forEach(k => { if (k in fields) m[k] = str(fields[k]); });
    if ("cites" in fields) m.cites = splitCites(fields.cites);
    return { motion: m };
  }

  function rule(caseData, id, { result = "", date = "", notes = "" } = {}) {
    const m = get(caseData, id);
    if (!m) return { error: `No motion ${id}.` };
    if (!(result in RESULTS)) return { error: `Unknown ruling: ${result}.` };
    m.ruling = { result, date: iso(date), notes: str(notes).slice(0, 2000) };
    return { motion: m };
  }

  function remove(caseData, id) {
    const s = peek(caseData);
    if (!s || !Array.isArray(s.motions)) return false;
    const n = s.motions.length;
    s.motions = s.motions.filter(m => m.id !== id);
    return s.motions.length < n;
  }

  // Words in their filings that point to a character attack or other acts
  const CHARACTER = /\b(convict\w*|arrest\w*|criminal|felon\w*|jail|prison|drug\w*|addict\w*|alcohol\w*|drunk|liar|lied|dishonest\w*|violent|violence|abus\w*|fraud\w*|bankrupt\w*|divorce\w*|affair)\b/i;
  const NOUNS = [[/^convict|^felon/i, "a prior conviction"], [/^arrest/i, "an arrest"], [/^criminal|^jail|^prison/i, "a criminal record"],
    [/^drug|^addict/i, "drug use"], [/^alcohol|^drunk/i, "alcohol use"], [/^liar|^lied|^dishonest/i, "dishonesty"],
    [/^violen|^abus/i, "violence or abuse"], [/^fraud/i, "fraud"], [/^bankrupt/i, "a bankruptcy"], [/^divorce/i, "a divorce"], [/^affair/i, "an affair"]];
  const nounOf = word => (NOUNS.find(([re]) => re.test(word)) || [null, word.toLowerCase()])[1];
  const sentences = text => String(text || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/);

  /** Topics worth a motion, from the record: [{ ground, what, why, cites, source }]. Skips ones already added. */
  function suggest(caseData) {
    const out = [];
    const have = new Set(list(caseData).map(m => `${m.ground}|${m.what.toLowerCase()}`));
    const push = t => { if (!have.has(`${t.ground}|${t.what.toLowerCase()}`) && !out.some(o => o.ground === t.ground && o.what === t.what)) out.push(t); };
    // Our requests for production they answered with nothing
    try {
      theirProduction().deficiencies(caseData).forEach(d => {
        push({ ground: "not-produced", what: `Any document responsive to Request for Production No. ${d.number} that was not produced`,
          why: `Request No. ${d.number} asked for: “${str(d.text).slice(0, 240)}”. ${d.issue.text}`, cites: [`Request for Production No. ${d.number}`], source: "Their production" });
      });
    } catch { /* no discovery */ }
    // Productions after discovery closed
    const closed = iso((peek(caseData) || {}).discoveryClosedOn);
    if (closed) {
      const exhibits = caseDocs().exhibits(caseData);
      (Array.isArray(caseData.theirProductions) ? caseData.theirProductions : []).filter(p => iso(p.date) && p.date > closed).forEach(p => {
        const labels = (p.keys || []).map(k => (exhibits.find(e => e.uid === k) || {}).id).filter(Boolean);
        push({ ground: "late-disclosure", what: `The documents in their production ${str(p.label) || `of ${p.date}`}`,
          why: `They were produced on ${p.date}, after discovery closed on ${closed}.`, cites: labels.length ? labels : [str(p.label) || p.date], source: "Their production" });
      });
    }
    // Character attacks in their filings (answer and documents tagged as theirs)
    const C = caseDocs();
    const filings = [C.answer(caseData), ...C.all(caseData).filter(d => /their|opposing|defendant'?s? (motion|brief)/i.test((d.tags || []).join(" ")))].filter(Boolean);
    filings.forEach(doc => {
      (doc.pages || []).forEach((pg, i) => {
        sentences(pg && (pg.rawText || pg.text)).forEach(sn => {
          const m = sn.match(CHARACTER);
          if (!m || sn.length > 400) return;
          push({ ground: /convict|felon/i.test(m[0]) ? "conviction" : "character", what: `Evidence or argument about ${nounOf(m[0])}`,
            why: `Their filing says: “${sn.trim()}”`, cites: [`${doc.id || doc.name || "Their filing"}, p. ${i + 1}`], source: doc.id || doc.name || "Their filing" });
        });
      });
    });
    return out.slice(0, 30);
  }

  /** What's missing before filing a motion: [text] */
  function check(m) {
    const out = [];
    if (!str(m.why)) out.push("Explain why, from the record.");
    if (!m.cites.length) out.push("Cite where in the record this comes from.");
    return out;
  }

  const topicHtml = (m, i, law) => {
    const G = GROUNDS[m.ground];
    return `<h3>${i + 1}. ${m.direction === "admit" ? "To admit" : "To exclude"}: ${esc(m.what)}</h3>
      <p>${esc(G.argument)} (${esc(ruleFor(m.ground, law))}.)</p>
      ${m.why ? `<p>${esc(m.why)}${m.cites.length ? ` (${m.cites.map(esc).join("; ")}.)` : ""}</p>` : m.cites.length ? `<p>(${m.cites.map(esc).join("; ")}.)</p>` : ""}
      <p>${m.direction === "admit" ? `The movant asks the Court to rule before trial that this evidence is admissible.` : `The movant asks the Court to order that no party, lawyer or witness mention, refer to or offer this evidence in the presence of the jury without first obtaining a ruling outside the jury's hearing.`}</p>`;
  };

  /** The motion's body: one topic, or all of them as an omnibus motion. */
  function body(caseData, { ids, filer = "The movant" } = {}) {
    const law = lawOf(caseData);
    const ms = list(caseData).filter(m => !ids || ids.includes(m.id));
    return `<p>${esc(filer)} moves in limine for rulings before trial on the evidence below, and states:</p>
      ${ms.map((m, i) => topicHtml(m, i, law)).join("\n")}
      <p>For these reasons, ${esc(filer)} asks the Court to grant this motion.</p>`;
  }

  function proposedOrder(caseData, { ids } = {}) {
    const ms = list(caseData).filter(m => !ids || ids.includes(m.id));
    return `<p>Having considered the motion in limine, any response and the record, the Court ORDERS:</p>
      <ol>${ms.map(m => `<li>${m.direction === "admit" ? "Admissible" : "Excluded"}: ${esc(m.what)}. GRANTED ___ DENIED ___ RESERVED ___</li>`).join("")}</ol>
      <p>SO ORDERED this ____ day of ______________, 20___.</p><p style="margin-top:40px;">______________________________<br>Judge</p>`;
  }

  /** The rulings, for the trial notebook or a card to keep at counsel table */
  function rulingsHtml(caseData) {
    const ms = list(caseData);
    if (!ms.length) return "";
    return `<section class="limine-rulings"><h2>Rulings in limine</h2><table><thead><tr><th>Topic</th><th>Ruling</th><th>Notes</th></tr></thead><tbody>
      ${ms.map(m => `<tr><td>${m.direction === "admit" ? "Admit" : "Exclude"}: ${esc(m.what)}</td><td>${esc(RESULTS[m.ruling.result] || "Not ruled")}${m.ruling.date ? ` (${esc(m.ruling.date)})` : ""}</td><td>${esc(m.ruling.notes)}</td></tr>`).join("")}
      </tbody></table><p>If the evidence comes up anyway, object on the record.</p></section>`;
  }

  return { GROUNDS, RESULTS, CHECK, lawOf, ruleFor, list, get, state, add, update, rule, remove, suggest, check, body, proposedOrder, rulingsHtml };
});
