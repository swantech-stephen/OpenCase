// Suggest connections for one case board card: first the #[…] tags (a fact citing "#[Exhibit 2, Pg 3]" is
// connected to Exhibit 2 straight away, and so is any card whose text tags this one), then the AI is asked about
// every other card on the board, in batches, and must answer for each one: connect or not, which way, what kind.
// Its answers come in as suggestions (dashed) for you to accept or reject.
//
// Pure logic with no DOM code (shared with the tests); the browser gets window.BoardSuggest.
// The button, the AI calls and the bubbles over the cards are in case-board-suggest-view.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BoardSuggest = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const req = name => (typeof module === "object" && module.exports ? require(`./${name}`) : null);
  const B = () => (typeof CaseBoard !== "undefined" ? CaseBoard : req("case-board"));
  const R = () => (typeof ExhibitRef !== "undefined" ? ExhibitRef : req("exhibit-ref"));
  const D = () => (typeof CaseDocs !== "undefined" ? CaseDocs : req("case-documents"));
  const P = () => (typeof People !== "undefined" ? People : req("people"));
  const str = v => (v == null ? "" : String(v));
  const clip = (t, n) => { const s = str(t).replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const BATCH = 12;

  const events = d => (Array.isArray(d.timeline) ? d.timeline : []).filter(e => e && typeof e === "object");
  const listOf = (d, k) => (Array.isArray(d[k]) ? d[k] : []).filter(i => i && typeof i === "object");

  /** A reference the AI (and CaseBoard.resolveRef) can use for a card: "Fact 3", "Exhibit 2", "Note 1"… */
  function refOf(caseData, card) {
    const b = B();
    if (card.type === "event") {
      const i = events(caseData).findIndex(e => e.uid === card.key);
      return i >= 0 ? `Fact ${i + 1}` : "";
    }
    if (card.type === "note") {
      const i = b.boardOf(caseData).notes.findIndex(n => n.id === card.key);
      return i >= 0 ? `Note ${i + 1}` : "";
    }
    const d = b.describe(caseData, card);
    return d.exists ? d.label : "";
  }

  /** The card's own text with its #[…] tags left in */
  function rawText(caseData, card) {
    const b = B();
    if (card.type === "event") { const e = events(caseData).find(x => x.uid === card.key); return e ? [e.event, e.description, e.response].map(str).join(" ") : ""; }
    if (card.type === "element") { const el = b.boardOf(caseData).elements.find(x => x.id === card.key); return el ? str(el.text) : ""; }
    if (card.type === "note") { const n = b.boardOf(caseData).notes.find(x => x.id === card.key); return n ? str(n.text) : ""; }
    if (card.type === "count") { const c = (caseData.counts || []).find(x => x && x.id === card.key); return c ? `${str(c.title)} ${str(c.description)}` : ""; }
    if (card.type === "exhibit") { const ex = D().exhibits(caseData).find(x => x.uid === card.key); return ex ? `${str(ex.userDescription)} ${str(ex.relevance)}` : ""; }
    if (card.type === "interrogatory" || card.type === "request") {
      const it = [...listOf(caseData, "interrogatories"), ...listOf(caseData, "documentRequests")].find(x => x.id === card.key);
      return it ? `${str(it.text)} ${str(it.response)}` : "";
    }
    if (card.type === "person") { const p = P().kept(caseData).find(x => x.id === card.key); return p ? str(p.notes) : ""; }
    return "";
  }

  const tagsIn = text => [...str(text).matchAll(/#\[([^\]]+)\]/g)].map(m => m[1].trim()).filter(Boolean);

  /** What a tag points at on the board's terms: { ref, pages } or null */
  function tagTarget(caseData, tag) {
    const hit = R().resolve(caseData, tag);
    if (hit && hit.kind === "exhibit") {
      const ex = D().exhibits(caseData)[hit.index];
      if (!ex) return null;
      return { ref: ex.id || `Exhibit ${hit.index + 1}`, pages: hit.page != null ? [hit.page + 1] : [] };
    }
    const own = B().resolveRef(caseData, tag);
    return own ? { ref: tag, pages: own.pages || [] } : null;
  }

  /**
   * Connects the card to what its tags cite, and to every card on the board whose tags cite it. These are accepted
   * links straight away (the citation is already in the case). Returns [{ from, to, type, status }].
   */
  function connectTags(caseData, cardId) {
    const b = B();
    const board = b.boardOf(caseData);
    const card = board.cards.find(c => c.id === cardId);
    if (!card) return [];
    const self = refOf(caseData, card);
    const out = [];
    const kindFor = (evidenceType, otherType) => (evidenceType === "exhibit" && otherType === "element" ? "proves" : evidenceType === "person" ? "witness" : "supports");
    const link = (fromRef, toRef, fromType, toType, pages) => {
      const r = b.linkRefs(caseData, { from: fromRef, to: toRef, type: kindFor(fromType, toType), pages, note: "Cited with a #[…] tag" }, { confirmed: true });
      if (r.status !== "error") out.push(r);
    };
    tagsIn(rawText(caseData, card)).forEach(tag => {
      const t = tagTarget(caseData, tag);
      if (!t) return;
      const hit = b.resolveRef(caseData, t.ref);
      if (!hit || (hit.type === card.type && hit.key === card.key)) return;
      link(t.ref, self, hit.type, card.type, t.pages);
    });
    board.cards.filter(c => c.id !== cardId).forEach(other => {
      tagsIn(rawText(caseData, other)).forEach(tag => {
        const t = tagTarget(caseData, tag);
        const hit = t && b.resolveRef(caseData, t.ref);
        if (!hit || hit.type !== card.type || hit.key !== card.key) return;
        link(self, refOf(caseData, other), card.type, other.type, t.pages);
      });
    });
    return out;
  }

  /** The other cards on the board not yet connected to this one, as [{ cardId, ref, type, title }] */
  function candidates(caseData, cardId) {
    const b = B();
    const board = b.boardOf(caseData);
    const linked = new Set(board.links.filter(l => l.from === cardId || l.to === cardId).map(l => (l.from === cardId ? l.to : l.from)));
    return board.cards.filter(c => c.id !== cardId && !linked.has(c.id)).map(c => {
      const d = b.describe(caseData, c);
      return { cardId: c.id, ref: refOf(caseData, c), type: c.type, title: d.title };
    }).filter(c => c.ref);
  }

  function batches(list, size = BATCH) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "connections",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["decisions"],
        properties: {
          decisions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["card", "connect", "direction", "type", "pages", "reason"],
              properties: {
                card: { type: "string" },
                connect: { type: "boolean" },
                direction: { type: "string", enum: ["from", "to"] },
                type: { type: "string", enum: ["proves", "supports", "contradicts", "authenticates", "witness", "related"] },
                pages: { type: "string" },
                reason: { type: "string" }
              }
            }
          }
        }
      }
    }
  };

  function cardBrief(caseData, card) {
    const more = B().expandedDetail(caseData, card);
    const text = more.sections.map(s => `${s.label}: ${s.text}`).join("\n");
    return clip(text || B().describe(caseData, card).title, 1800);
  }

  /** The prompt for one batch: the source card in full, then each candidate, and one decision required for each */
  function messages(caseData, cardId, batch) {
    const b = B();
    const card = b.boardOf(caseData).cards.find(c => c.id === cardId);
    const self = refOf(caseData, card);
    const kinds = b.LINK_TYPES.map(t => `${t.id} (${t.help})`).join("; ");
    const list = batch.map(c => {
      const other = b.boardOf(caseData).cards.find(x => x.id === c.cardId);
      return `- ${c.ref} [${c.type}]: ${clip(other ? cardBrief(caseData, other) : c.title, 600)}`;
    }).join("\n");
    return [
      {
        role: "system",
        content: `You build a litigation case board. For ONE card, decide for EACH listed card whether the two should be connected. Answer every listed card exactly once, in order, using its reference as "card". Connect only when there is a real evidentiary or logical relationship, not just a shared topic. direction "from" means ${self} → that card (${self} proves/supports/contradicts… it); "to" means that card → ${self}. Kinds: ${kinds}. Evidence (exhibits, facts, people, discovery) points TO what it proves or supports; facts prove elements. "pages" is the exhibit pages that matter (e.g. "2-3") when one end is an exhibit, otherwise "". Give a one-line reason. When connect is false, still fill direction and type (any value) and give the reason.`
      },
      { role: "user", content: `The card: ${self} [${card.type}]\n${cardBrief(caseData, card)}\n\nDecide for each of these ${batch.length} cards:\n${list}` }
    ];
  }

  // A small model writes "connect": "false", "direction": "To" and "type": "Contradiction"; read them as meant
  const yes = v => (typeof v === "boolean" ? v : /^\s*(?:true|yes|y|connect(?:ed)?)\b/i.test(str(v)));
  const toward = v => /^\s*to\b/i.test(str(v));
  const linkType = v => {
    const t = str(v).trim().toLowerCase();
    const ids = B().LINK_TYPES.map(x => x.id);
    return ids.find(id => id === t) || ids.find(id => t.length >= 5 && (t.startsWith(id.slice(0, 6)) || id.startsWith(t))) || t;
  };

  const norm = s => str(s).toLowerCase().replace(/\s+/g, " ").replace(/^(our|their) /, "").replace(/[.\s]+$/, "").trim();

  /**
   * Applies one batch's answers as suggestions. Every candidate must be answered; returns
   * { added: [{ ref, type, outgoing, status }], declined: [ref], missing: [candidate], errors: [text] }.
   */
  function accept(caseData, cardId, batch, decisions) {
    const b = B();
    const card = b.boardOf(caseData).cards.find(c => c.id === cardId);
    const self = refOf(caseData, card);
    const byRef = new Map();
    const list = (Array.isArray(decisions) ? decisions : []).filter(d => d && typeof d === "object");
    list.forEach(d => { if (d.card) byRef.set(norm(d.card).replace(/^#\[|\]$/g, ""), d); });   // "#[Exhibit 3]" too
    // Asked to answer every card in order: when it answered exactly as many, an unmatched answer is taken by place
    const key = r => norm(r).replace(/^#\[|\]$/g, "");
    const asked = new Set(batch.map(c => key(c.ref)));
    const byPlace = list.length === batch.length;
    const out = { added: [], declined: [], missing: [], errors: [] };
    batch.forEach((c, i) => {
      const d = byRef.get(key(c.ref)) || (byPlace && !asked.has(key(list[i].card)) ? list[i] : null);
      if (!d) { out.missing.push(c); return; }
      if (!yes(d.connect)) { out.declined.push(c.ref); return; }
      const outgoing = !toward(d.direction);
      const r = b.linkRefs(caseData, { from: outgoing ? self : c.ref, to: outgoing ? c.ref : self, type: linkType(d.type), note: clip(d.reason, 300), pages: d.pages || "" });
      if (r.status === "error") {
        // Pages that don't fit are dropped rather than losing the suggestion
        const retry = b.linkRefs(caseData, { from: outgoing ? self : c.ref, to: outgoing ? c.ref : self, type: linkType(d.type), note: clip(d.reason, 300) });
        if (retry.status === "error") { out.errors.push(`${c.ref}: ${retry.error}`); return; }
        out.added.push({ ref: c.ref, cardId: c.cardId, type: retry.type, outgoing, status: retry.status });
        return;
      }
      out.added.push({ ref: c.ref, cardId: c.cardId, type: r.type, outgoing, status: r.status });
    });
    return out;
  }

  return { BATCH, refOf, rawText, tagsIn, tagTarget, connectTags, candidates, batches, SCHEMA, messages, accept };
});
