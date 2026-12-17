// Shared module: InterrogatoryCount (#648). Counts interrogatories with their discrete subparts against the court's
// limit, for ours (before a set goes over) and theirs (to object to the ones past the limit).
//
// A subpart counts as its own interrogatory when it asks about a separate topic; details of the same topic (who,
// when, where, the documents about it) don't. The plain rule here is a first guess the person (or the model, in the
// window) can change: a count set on an item wins.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(() => require("./party-side"), () => require("./discovery-response"));
  else root.InterrogatoryCount = factory(() => root.PartySide, () => root.DiscoveryResponse);
})(typeof self !== "undefined" ? self : this, function (sideLib, responseLib) {
  const str = v => (v == null ? "" : String(v));

  // Limits including discrete subparts. Courts can change them by order; the person can set their own.
  const LIMITS = {
    US: { limit: 25, rule: "Fed. R. Civ. P. 33(a)(1)" },
    GA: { limit: 50, rule: "O.C.G.A. § 9-11-33(a)(1)" },
    FL: { limit: 30, rule: "Fla. R. Civ. P. 1.340(a)" },
    AL: { limit: 40, rule: "Ala. R. Civ. P. 33(a)" },
    SC: { limit: 50, rule: "S.C. R. Civ. P. 33(b)(8)" },
    TN: { limit: 30, rule: "Tenn. R. Civ. P. 33.01" },
    CA: { limit: 35, rule: "Cal. Civ. Proc. Code § 2030.030(a)(1) (specially prepared interrogatories)" },
    NC: { limit: 50, rule: "N.C. R. Civ. P. 33(a)" },
    VA: { limit: 30, rule: "Va. Sup. Ct. R. 4:8(g)" },
    TX: { limit: 25, rule: "Tex. R. Civ. P. 190.3(b)(3) (Level 2; questions only asking to identify or authenticate documents aren't counted)" }
  };

  /** The limit for a jurisdiction, or the person's own: { limit, rule, own } */
  function limitFor(law, own) {
    const n = Number(own);
    if (Number.isFinite(n) && n > 0) return { limit: Math.round(n), rule: "the limit you set (from a court order or local rule)", own: true };
    return { ...(LIMITS[str(law).toUpperCase()] || LIMITS.US), own: false };
  }

  // Words that ask for something new, and words that only ask for details of the same thing
  const ASK = /\b(identify|state|describe|explain|list|set forth|provide|give|produce|detail|specify|admit|deny|what|why|how|whether)\b/i;
  const DETAIL = /^\s*(?:and\s+)?(?:the\s+|their\s+|its\s+|his\s+|her\s+)?(?:(?:full\s+|last\s+known\s+)?(?:name|names|date|dates|time|times|address|addresses|telephone|phone|email|e-mail|title|job title|employer|position|location|place|amount|amounts|substance|source|custodian|author|recipient|recipients|identity|identities)\b|who\b|when\b|where\b|each person\b|all persons\b|any documents?\b|all documents?\b|the documents?\b|documents that\b|every document\b)/i;

  /** Splits enumerated subparts: (a) … (b) …, a. … b. …, (i) … (ii) …, 1) … 2) … */
  function enumerated(text) {
    const t = str(text);
    const markers = [];
    const re = /(?:^|[\s:;,])\(?([a-h]|i{1,3}|iv|v|vi{0,3}|[1-9])\)\s+|(?:^|[\s:;])([a-h])\.\s+(?=[A-Za-z])/g;
    let m;
    while ((m = re.exec(t))) markers.push({ at: m.index + m[0].search(/\S/), label: m[1] || m[2] });
    // Need a run that starts at a/i/1 and keeps going in order, so a stray "(a)" or "e.g." isn't a list
    const firsts = new Set(["a", "i", "1"]);
    if (markers.length < 2 || !firsts.has(markers[0].label)) return null;
    const parts = [];
    for (let i = 0; i < markers.length; i += 1) {
      const end = i + 1 < markers.length ? markers[i + 1].at : t.length;
      parts.push(t.slice(markers[i].at, end).replace(/^\(?[a-z0-9]+[).]\s*/i, "").replace(/[;,]?\s*(and|or)?\s*$/i, "").trim());
    }
    return { stem: t.slice(0, markers[0].at).trim(), parts };
  }

  /** Further questions joined to the first: "…; and state why …", "… . Also describe …" */
  function joined(text) {
    const t = str(text);
    const pieces = t.split(/(?:;\s*(?:and\s+)?|\.\s+(?:Also\s+|Further\s+|Additionally,?\s+)?|,\s+and\s+(?=(?:identify|state|describe|explain|list|provide|produce|set forth)\b))/i).map(s => s.trim()).filter(Boolean);
    return pieces.length > 1 ? pieces : null;
  }

  /**
   * One interrogatory's subparts: { count, parts: [{ text, discrete, why }] }. The first question always counts;
   * each further part counts when it asks something new rather than a detail of the first.
   */
  function subparts(text) {
    const t = str(text).replace(/\s+/g, " ").trim();
    if (!t) return { count: 0, parts: [] };
    const en = enumerated(t);
    if (en) {
      const parts = en.parts.map(p => {
        const detail = DETAIL.test(p) && !/\b(why|explain|basis|contend|contention)\b/i.test(p);
        return { text: p, discrete: !detail, why: detail ? "A detail of the same question." : "Asks about a separate topic." };
      });
      // A stem that is its own question ("Describe the incident, including: (a) …") counts once with its details
      const stemAsks = ASK.test(en.stem);
      const discrete = parts.filter(p => p.discrete).length;
      const count = stemAsks ? 1 + Math.max(0, discrete - (parts.every(p => p.discrete) ? 1 : 0)) : Math.max(1, discrete);
      return { count, parts: en.stem ? [{ text: en.stem, discrete: true, why: "The main question." }, ...parts] : parts };
    }
    const j = joined(t);
    if (j) {
      const parts = j.map((p, i) => {
        if (i === 0) return { text: p, discrete: true, why: "The main question." };
        const asks = ASK.test(p.split(/\s+/).slice(0, 4).join(" "));
        const detail = !asks || DETAIL.test(p.replace(/^(?:and\s+)?(?:state|identify|provide|list|give)\s+/i, ""));
        return { text: p, discrete: asks && !detail, why: asks && !detail ? "A second question on a separate topic." : "A detail of the same question." };
      });
      return { count: parts.filter(p => p.discrete).length, parts };
    }
    return { count: 1, parts: [{ text: t, discrete: true, why: "One question." }] };
  }

  /** The count for one item: the one set by the person or the model wins over the rule */
  function countOf(item) {
    const set = item && item.subpartCount;
    if (set && Number.isFinite(Number(set.count)) && Number(set.count) >= 0) return { count: Math.round(Number(set.count)), by: str(set.by) || "you", reason: str(set.reason) };
    const s = subparts(item && item.text);
    return { count: s.count, by: "rule", reason: "", parts: s.parts };
  }

  /** Sets (or with count null, clears) an item's own count */
  function setCount(item, count, { by = "you", reason = "" } = {}) {
    if (!item) return false;
    if (count == null || count === "") { delete item.subpartCount; return true; }
    const n = Math.round(Number(count));
    if (!Number.isFinite(n) || n < 0) return false;
    item.subpartCount = { count: n, by: str(by), reason: str(reason) };
    return true;
  }

  /**
   * Both sides' totals: { limit, rule, own, ours: { total, items, over, overFrom }, theirs: { … } }. items:
   * [{ id, number, count, by, reason, parts, running }]. overFrom is the first number past the limit.
   */
  function count(caseData, { law = "US" } = {}) {
    const list = Array.isArray(caseData && caseData.interrogatories) ? caseData.interrogatories : [];
    const role = caseData && caseData.partyRole;
    const lim = limitFor(law, caseData && caseData.interrogatoryLimit);
    const numbers = responseLib().servedNumbers(list, role);
    const side = key => {
      let running = 0, overFrom = null;
      const items = [];
      list.forEach((item, i) => {
        const ours = sideLib().isOurs(item, role);
        if ((key === "ours") !== ours) return;
        const c = countOf(item);
        running += c.count;
        if (overFrom == null && running > lim.limit) overFrom = numbers[i];
        items.push({ id: item.id, index: i, number: numbers[i], text: str(item.text), count: c.count, by: c.by, reason: c.reason, parts: c.parts || null, running });
      });
      return { total: running, items, over: running > lim.limit, overFrom, left: Math.max(0, lim.limit - running) };
    };
    return { limit: lim.limit, rule: lim.rule, own: lim.own, ours: side("ours"), theirs: side("theirs") };
  }

  /** What adding these questions to ours would do: { before, after, limit, over } */
  function preview(caseData, texts, opts = {}) {
    const c = count(caseData, opts);
    const add = (Array.isArray(texts) ? texts : [texts]).reduce((n, t) => n + subparts(t).count, 0);
    return { before: c.ours.total, after: c.ours.total + add, limit: c.limit, over: c.ours.total + add > c.limit, rule: c.rule };
  }

  /** Our objection to their interrogatories past the limit */
  function objection(c) {
    if (!c || !c.theirs.over) return "";
    return `Objection. Counting discrete subparts, this interrogatory exceeds the ${c.limit} interrogatories allowed by ${c.rule} without leave of court or agreement. The responding party answers the interrogatories within the limit and objects to Interrogatory No. ${c.theirs.overFrom} and each one after it on this ground.`;
  }

  /** For the model: one question, asking how many discrete subparts it has */
  const SCHEMA = { type: "object", additionalProperties: false, required: ["count", "reason"], properties: {
    count: { type: "integer", description: "How many interrogatories this counts as, including discrete subparts." },
    reason: { type: "string", description: "One short sentence on which parts are separate topics." } } };
  function buildMessages(text) {
    return [
      { role: "system", content: "You count interrogatories the way courts do. A subpart counts separately only when it asks about a topic that could stand alone as its own question; subparts that ask for details of the same topic (who, when, where, documents about it) are part of one interrogatory. Reply in JSON." },
      { role: "user", content: `How many interrogatories does this count as?\n\n"""\n${str(text).slice(0, 3000)}\n"""` }
    ];
  }

  return { LIMITS, limitFor, subparts, countOf, setCount, count, preview, objection, SCHEMA, buildMessages };
});
