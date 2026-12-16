// Discovery from the gaps (#576): the proof chart shows which elements of each claim nothing proves yet, or that
// are in dispute. This suggests interrogatories, requests for production and requests for admission aimed at each
// one, within the requests the court's rules still allow. Accepting a suggestion adds it to our discovery, linked
// to its element on the case board, so the proof chart counts it once the response comes in (a request still
// waiting is shown as asked, not as proof). Plain templates work without AI; with AI the wording comes from the
// case's facts. General drafting help, not legal advice. Pure logic shared by the browser and the tests; the screen
// is open-discovery-gaps.js.
//
//   caseData.gapDiscovery = { suggestions: [{ id, elementId, ref, kind: "interrogatory"|"rfp"|"rfa", text, why, source: "ai"|"template", status: "pending"|"added"|"dismissed", itemId? }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DiscoveryGaps = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const need = (g, p) => (isNode ? require(p) : self[g]);
  const Board = () => need("CaseBoard", "./case-board");
  const Side = () => need("PartySide", "./party-side");
  const Juris = () => need("Jurisdictions", "./jurisdictions");
  const str = v => (v == null ? "" : String(v));
  const clean1 = t => str(t).replace(/<[^>]*>/g, " ").replace(/#\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  const norm = t => clean1(t).toLowerCase().replace(/^(please\s+)?admit that\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const newId = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  const KINDS = {
    interrogatory: { list: "interrogatories", rule: "interrogatories", label: "Interrogatory", plural: "interrogatories" },
    rfp: { list: "documentRequests", rule: "rfp", label: "Request for production", plural: "requests for production" },
    rfa: { list: "timeline", rule: "rfa", label: "Request for admission", plural: "requests for admission" }
  };
  const KIND_IDS = Object.keys(KINDS);

  const store = caseData => {
    if (!caseData.gapDiscovery || typeof caseData.gapDiscovery !== "object") caseData.gapDiscovery = {};
    if (!Array.isArray(caseData.gapDiscovery.suggestions)) caseData.gapDiscovery.suggestions = [];
    return caseData.gapDiscovery;
  };
  const listOf = (caseData, key) => (Array.isArray(caseData[key]) ? caseData[key] : []).filter(x => x && typeof x === "object");
  const isTestimony = t => str(t && t.kind) === "testimony";

  /** The elements nothing proves yet or that are in dispute: [{ id, ref, count, text, status, facts, asked }] */
  function gaps(caseData) {
    return Board().proofChart(caseData).flatMap(c => c.elements.map((e, i) => ({ e, ref: `${c.label} element ${i + 1}`, count: `${c.label}: ${clean1(c.title)}` })))
      .filter(x => x.e.status === "none" || x.e.status === "disputed")
      .map(({ e, ref, count }) => ({ id: e.id, ref, count, text: clean1(e.text), status: e.status, facts: e.facts || [], against: e.against || [], asked: e.asked || [] }));
  }

  /** Our requests served so far, by kind */
  function used(caseData) {
    const ours = item => Side().isOurs(item, caseData.partyRole);
    return {
      interrogatory: listOf(caseData, "interrogatories").filter(ours).length,
      rfp: listOf(caseData, "documentRequests").filter(ours).length,
      rfa: listOf(caseData, "timeline").filter(t => ours(t) && !isTestimony(t)).length
    };
  }

  /** For each kind: { limit, used, left, cite } (limit and left null when the court sets no known cap) */
  function limits(caseData) {
    const j = Juris().forCase(caseData);
    const u = used(caseData);
    const out = {};
    KIND_IDS.forEach(k => {
      const lim = Juris().limit(j, KINDS[k].rule);
      const rule = j && j.rules && j.rules[KINDS[k].rule];
      out[k] = { limit: lim, used: u[k], left: lim == null ? null : Math.max(0, lim - u[k]), cite: str(rule && rule.cite) };
    });
    return out;
  }

  const sentence = t => { const s = clean1(t).replace(/[.;:\s]+$/, ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; };
  // Lowercases a leading common word ("The tenant…") but keeps a party or a name ("Defendant…", "Bob Ray…")
  const COMMON = /^(the|a|an|this|that|these|those|each|every|all|no|any|some|it|they|he|she|there|on|in|at|by|before|after|during|when)\b/i;
  const lowerFirst = t => (COMMON.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

  /** Plain suggestions for one element, without AI */
  function templates(gap) {
    const el = sentence(gap.text);
    if (!el) return [];
    const that = lowerFirst(el);
    return [
      { kind: "rfa", text: `${el}.`, why: "Pins the element down: if they admit it, it needs no other proof." },
      { kind: "interrogatory", text: `If you do not admit that ${that}, state every fact on which you base that position, and identify each person with knowledge of those facts and each document that supports it.`, why: "Finds out what they will say against this element, and who and what backs it." },
      { kind: "rfp", text: `All documents and communications concerning whether ${that}.`, why: "Gets the records that would show this element, one way or the other." }
    ];
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "gap_discovery", strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["suggestions"],
        properties: {
          suggestions: { type: "array", items: { type: "object", additionalProperties: false, required: ["element", "kind", "text", "why"], properties: {
            element: { type: "string", description: "The element's reference exactly as given, e.g. \"Count 1 element 2\"" },
            kind: { type: "string", enum: KIND_IDS },
            text: { type: "string", description: "The request itself, ready to serve" },
            why: { type: "string", description: "One short line: what it would prove" } } } }
        }
      }
    }
  };

  /** The request for the model: draft discovery aimed at the listed elements, worded from the case's facts */
  function messages(caseData, list, { facts = [], otherSide = "the other side" } = {}) {
    const lim = limits(caseData);
    const room = KIND_IDS.map(k => `${KINDS[k].plural}: ${lim[k].left == null ? "no known limit" : `${lim[k].left} left of ${lim[k].limit}${lim[k].cite ? ` (${lim[k].cite})` : ""}`}`).join("; ");
    return [
      { role: "system", content: [
        "You draft written discovery for a self-represented party, aimed at the elements of their claims that nothing proves yet. You give no legal advice.",
        "For each element, suggest the requests most likely to prove it or pin down the other side's position on it: usually one request for admission, one interrogatory and one request for production, fewer if one would repeat another.",
        "rfa: one plain fact the other side can only admit or deny, from the facts given; no legal conclusions (\"breached\", \"negligent\"); write the fact itself, without \"Admit that\".",
        "interrogatory: ask them to state facts, identify people or documents, or explain a position; one subject; no subparts beyond what one answer needs.",
        "rfp: describe the documents with reasonable particularity (who, what, and the period when the facts give it); \"documents and communications\" covers emails and texts.",
        "Use the names, dates, places and amounts in the facts. Call the parties Plaintiff and Defendant. Don't repeat a request already served.",
        `Requests still allowed: ${room}. Stay within them.`,
        "element: copy the element's reference exactly as given."
      ].join("\n") },
      { role: "user", content: [
        `The other side: ${otherSide}.`,
        "Elements to aim at:",
        ...list.map(g => `- ${g.ref} (${g.count}): ${g.text}${g.status === "disputed" ? " [in dispute]" : " [nothing proves it yet]"}${g.against.length ? `\n  Against it: ${g.against.slice(0, 3).join("; ")}` : ""}`),
        facts.length ? `\nFacts in the case:\n${facts.slice(0, 40).map(f => `- ${clean1(f).slice(0, 220)}`).join("\n")}` : "",
        served(caseData).length ? `\nAlready served by us:\n${served(caseData).slice(0, 40).map(s => `- ${s.slice(0, 160)}`).join("\n")}` : ""
      ].filter(Boolean).join("\n") }
    ];
  }

  const served = caseData => {
    const ours = item => Side().isOurs(item, caseData.partyRole);
    return [...listOf(caseData, "interrogatories"), ...listOf(caseData, "documentRequests")].filter(ours).map(i => clean1(i.text)).filter(Boolean);
  };

  /** The model's (or the templates') suggestions, checked: a known element, a known kind, not a repeat. */
  function clean(reply, caseData, list = gaps(caseData), source = "ai") {
    const byRef = new Map(list.map(g => [g.ref.toLowerCase(), g]));
    const have = new Set([
      ...served(caseData).map(norm),
      ...listOf(caseData, "timeline").map(t => norm(t.event)),
      ...store(caseData).suggestions.map(s => norm(s.text))
    ]);
    const out = [];
    (reply && Array.isArray(reply.suggestions) ? reply.suggestions : []).forEach(s => {
      const g = byRef.get(str(s && s.element).trim().toLowerCase().replace(/\s+/g, " "));
      const kind = str(s && s.kind).trim().toLowerCase();
      let text = clean1(s && s.text).replace(/^(?:\d+[.)]\s*|(?:interrogatory|request(?: for (?:production|admission))?)\s*(?:no\.?\s*)?\d*[:.]\s*)/i, "");
      if (kind === "rfa") text = sentence(text.replace(/^(?:please\s+)?admit that\s+/i, "")) + ".";
      if (!g || !KINDS[kind] || text.length < 12) return;
      const k = norm(text);
      if (have.has(k)) return;
      have.add(k);
      out.push({ elementId: g.id, ref: g.ref, kind, text: text.slice(0, 900), why: clean1(s.why).slice(0, 200), source });
    });
    return out;
  }

  /** Stores new suggestions as pending; returns the ones added */
  function suggest(caseData, list) {
    const added = (list || []).map(s => ({ id: newId("gd"), ...s, status: "pending" }));
    store(caseData).suggestions.push(...added);
    return added;
  }

  /** The template suggestions for every gap (or the ones named), stored as pending */
  function suggestTemplates(caseData, elementIds = null) {
    const list = gaps(caseData).filter(g => !elementIds || elementIds.includes(g.id));
    const reply = { suggestions: list.flatMap(g => templates(g).map(t => ({ element: g.ref, ...t }))) };
    return suggest(caseData, clean(reply, caseData, list, "template"));
  }

  const pending = caseData => store(caseData).suggestions.filter(s => s.status === "pending");

  /**
   * Adds a suggestion to our discovery and links it to its element. Returns { item, kind } or { error }.
   * The court's limit for that kind of request is checked first.
   */
  function accept(caseData, id) {
    const s = store(caseData).suggestions.find(x => x.id === id && x.status === "pending");
    if (!s) return { error: "That suggestion is gone." };
    const lim = limits(caseData)[s.kind];
    if (lim.left === 0) return { error: `The limit of ${lim.limit} ${KINDS[s.kind].plural}${lim.cite ? ` (${lim.cite})` : ""} is reached. Remove one, or ask the court or the other side for more.` };
    const B = Board();
    const board = B.boardOf(caseData);
    const el = board.elements.find(e => e.id === s.elementId);
    if (!el) return { error: "That element was removed from the board." };
    const servedBy = Side().ourSide(caseData.partyRole);
    const list = KINDS[s.kind].list;
    if (!Array.isArray(caseData[list])) caseData[list] = [];
    let item, type;
    if (s.kind === "rfa") {
      item = { date: "", event: s.text, status: "Pending", response: "", servedBy, kind: "atomic", fromGap: s.elementId };
      type = "event";
      caseData.timeline.push(item);
      B.uidOf(item, "ev");
    } else {
      item = { id: newId("dsc"), text: s.text, response: "", servedBy, status: "Pending", servedOn: "", forElement: s.elementId };
      type = s.kind === "interrogatory" ? "interrogatory" : "request";
      caseData[list].push(item);
    }
    const from = B.addCard(caseData, type, type === "event" ? item.uid : item.id);
    const to = B.addCard(caseData, "element", el.id);
    if (from && to) B.connect(caseData, from.id, to.id, "proves", { note: "Asked in discovery for this element" });
    s.status = "added";
    s.itemId = type === "event" ? item.uid : item.id;
    return { item, kind: s.kind };
  }

  function dismiss(caseData, id) {
    const s = store(caseData).suggestions.find(x => x.id === id && x.status === "pending");
    if (!s) return false;
    s.status = "dismissed";
    return true;
  }

  return { KINDS, KIND_IDS, SCHEMA, lowerFirst, gaps, used, limits, templates, messages, clean, suggest, suggestTemplates, pending, accept, dismiss };
});
