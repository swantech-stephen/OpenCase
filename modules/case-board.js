// Shared module: CaseBoard (issue #132)
// The case board: cards for the case's claims (counts) and what each needs proven (elements), its facts (chronology
// items, which carry the other side's admit/deny), exhibits, discovery items and free notes, connected by typed links.
// From the links it works out where each element stands (admitted, supported, disputed, no proof yet) and builds the
// proof chart. Pure logic with no DOM: the board view is case-board-view.js; tests use require().
//
// Stored on the case as caseData.board:
//   { cards: [{ id, type, key, x, y }], links: [{ id, from, to, type, note, proposed }],
//     elements: [{ id, countKey, text }], notes: [{ id, text }], view: { x, y, zoom } }
// A card points at its item by a key that survives renumbering: a count's id, a discovery item's id, and a `uid`
// given to chronology items and exhibits the first time they go on the board.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseBoard = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const side = () => (isNode ? require("./party-side") : self.PartySide);

  const CARD_TYPES = {
    count: { label: "Claim", plural: "Claims" },
    element: { label: "Element", plural: "Elements" },
    event: { label: "Fact", plural: "Facts (chronology)" },
    exhibit: { label: "Exhibit", plural: "Exhibits" },
    interrogatory: { label: "Interrogatory", plural: "Interrogatories" },
    request: { label: "Request for production", plural: "Requests for production" },
    note: { label: "Note", plural: "Notes" }
  };

  const LINK_TYPES = [
    { id: "proves", label: "proves", help: "shows an element of a claim" },
    { id: "supports", label: "supports", help: "backs up a fact or another card" },
    { id: "contradicts", label: "contradicts", help: "cuts against it" },
    { id: "authenticates", label: "authenticates", help: "shows an exhibit is what it claims to be" },
    { id: "witness", label: "witness to", help: "a person or account of it" },
    { id: "related", label: "related", help: "connected some other way" }
  ];
  const LINK_IDS = LINK_TYPES.map(t => t.id);

  const STATUSES = {
    admitted: { label: "Admitted", help: "a fact connected to it is admitted" },
    supported: { label: "Supported", help: "evidence connected to it, nothing against it" },
    disputed: { label: "Disputed", help: "something contradicts it, or a fact proving it is denied" },
    none: { label: "No proof yet", help: "nothing connected proves it" }
  };

  // What a claim usually needs proven, by words in its title. A starting point the user edits.
  const ELEMENT_LIBRARY = [
    { match: /breach of contract|contract/i, elements: ["A valid contract existed", "We performed (or were excused)", "They breached it", "The breach caused our damages"] },
    { match: /negligen/i, elements: ["They owed us a duty of care", "They breached that duty", "The breach caused the injury", "We suffered damages"] },
    { match: /trespass/i, elements: ["We owned or possessed the property", "They entered or interfered without permission", "Damages from the entry"] },
    { match: /conversion/i, elements: ["We owned or had the right to possess the property", "They took or kept it without authority", "We demanded it back and they refused", "Its value"] },
    { match: /fraud|misrepresent/i, elements: ["They made a false representation", "They knew it was false (scienter)", "They meant us to rely on it", "We justifiably relied on it", "Damages from the reliance"] },
    { match: /unjust enrichment|quantum meruit/i, elements: ["We conferred a benefit", "They knew of and accepted it", "Keeping it without paying would be unjust"] },
    { match: /nuisance/i, elements: ["They created or kept a condition on property", "It unreasonably interfered with our use and enjoyment", "Damages"] },
    { match: /defamation|libel|slander/i, elements: ["A false statement about us", "Published to a third party", "Fault (at least negligence)", "Damages, or it is actionable per se"] },
    { match: /destruction|property damage|damage to property/i, elements: ["We owned the property", "They damaged or destroyed it", "The value of the loss"] },
    { match: /battery|assault/i, elements: ["They made (or threatened) harmful or offensive contact", "It was intentional", "Damages"] },
    { match: /attorney'?s? fees|13-6-11|bad faith/i, elements: ["They acted in bad faith, were stubbornly litigious, or caused unnecessary trouble and expense", "The fees and expenses incurred"] }
  ];

  const str = v => (v == null ? "" : String(v));
  const clip = (text, max) => { const t = str(text).replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
  const newId = prefix => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const stripRefs = text => str(text).replace(/#\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();

  /** A lasting key on a chronology item or exhibit, given the first time it is needed. */
  function uidOf(item, prefix) {
    if (!item || typeof item !== "object") return "";
    if (!item.uid) item.uid = newId(prefix);
    return item.uid;
  }

  /** The case's board, created empty (and repaired) as needed. */
  function boardOf(caseData) {
    if (!caseData.board || typeof caseData.board !== "object") caseData.board = {};
    const b = caseData.board;
    ["cards", "links", "elements", "notes"].forEach(k => { if (!Array.isArray(b[k])) b[k] = []; });
    if (!b.view || typeof b.view !== "object") b.view = { x: 40, y: 40, zoom: 1 };
    return b;
  }

  // --- Items the board can show ------------------------------------------------------------------

  const counts = data => (Array.isArray(data.counts) ? data.counts : []).filter(c => c && typeof c === "object");
  const events = data => (Array.isArray(data.timeline) ? data.timeline : []).filter(e => e && typeof e === "object");
  const listOf = (data, key) => (Array.isArray(data[key]) ? data[key] : []).filter(i => i && typeof i === "object");

  /** Every item that can go on the board: [{ type, key, label, title, group }], in the case's order. */
  function catalog(caseData) {
    const board = boardOf(caseData);
    const out = [];
    counts(caseData).forEach((c, i) => {
      if (!c.id) c.id = newId("cnt");
      out.push({ type: "count", key: c.id, label: `Count ${i + 1}`, title: clip(c.title || c.description, 120) });
    });
    board.elements.forEach(el => {
      const ci = counts(caseData).findIndex(c => c.id === el.countKey);
      const n = board.elements.filter(e => e.countKey === el.countKey).indexOf(el) + 1;
      out.push({ type: "element", key: el.id, label: `Count ${ci + 1} element ${n}`, title: clip(el.text, 120) });
    });
    events(caseData).forEach((e, i) => out.push({ type: "event", key: uidOf(e, "ev"), label: `Fact ${i + 1}${e.date ? ` (${e.date})` : ""}`, title: clip(stripRefs(e.event || e.description), 140) }));
    docs().exhibits(caseData).forEach((ex, i) => out.push({ type: "exhibit", key: uidOf(ex, "ex"), label: ex.id || `Exhibit ${i + 1}`, title: clip(ex.userDescription || ex.description || ex.sourceFile, 140) }));
    const role = caseData.partyRole;
    [["interrogatory", "interrogatories", "Interrogatory"], ["request", "documentRequests", "Request"]].forEach(([type, key, word]) => {
      const seen = { ours: 0, theirs: 0 };
      listOf(caseData, key).forEach(item => {
        const ours = side().isOurs(item, role);
        const n = Number(item.number) > 0 ? Number(item.number) : seen[ours ? "ours" : "theirs"] + 1;
        seen[ours ? "ours" : "theirs"] = n;
        if (!item.id) item.id = newId(type === "interrogatory" ? "int" : "rfp");
        out.push({ type, key: item.id, label: `${ours ? "Our" : "Their"} ${word} ${n}`, title: clip(item.text, 140) });
      });
    });
    board.notes.forEach(n => out.push({ type: "note", key: n.id, label: "Note", title: clip(n.text, 140) }));
    return out;
  }

  /** What a card shows: { exists, label, title, detail, status } (status: a fact's admit/deny, an element's proof). */
  function describe(caseData, card) {
    const item = catalog(caseData).find(c => c.type === card.type && c.key === card.key);
    if (!item) return { exists: false, label: CARD_TYPES[card.type] ? CARD_TYPES[card.type].label : "Card", title: "(deleted from the case)", detail: "" };
    const out = { exists: true, label: item.label, title: item.title, detail: "" };
    if (card.type === "event") {
      const e = events(caseData).find(x => x.uid === card.key);
      out.status = (e && e.status) || "Pending";
      out.detail = e && e.response ? clip(e.response, 160) : "";
    } else if (card.type === "element") {
      out.status = elementStatus(caseData, card.key).status;
    } else if (card.type === "interrogatory" || card.type === "request") {
      const list = [...listOf(caseData, "interrogatories"), ...listOf(caseData, "documentRequests")];
      const it = list.find(x => x.id === card.key);
      out.detail = it && it.response ? clip(it.response, 160) : "";
    }
    return out;
  }

  // --- Changing the board ------------------------------------------------------------------------

  const cardOf = (board, type, key) => board.cards.find(c => c.type === type && c.key === key);

  /** Puts an item on the board (or returns its card if it's there). */
  function addCard(caseData, type, key, at) {
    const board = boardOf(caseData);
    const have = cardOf(board, type, key);
    if (have) return have;
    if (!CARD_TYPES[type]) return null;
    const n = board.cards.length;
    const card = { id: newId("card"), type, key, x: at && Number.isFinite(at.x) ? at.x : 40 + (n % 5) * 250, y: at && Number.isFinite(at.y) ? at.y : 40 + Math.floor(n / 5) * 170 };
    board.cards.push(card);
    return card;
  }

  /** Takes a card off the board with its links. Elements and notes are deleted with their card. */
  function removeCard(caseData, cardId) {
    const board = boardOf(caseData);
    const card = board.cards.find(c => c.id === cardId);
    if (!card) return false;
    board.cards = board.cards.filter(c => c.id !== cardId);
    board.links = board.links.filter(l => l.from !== cardId && l.to !== cardId);
    if (card.type === "element") board.elements = board.elements.filter(e => e.id !== card.key);
    if (card.type === "note") board.notes = board.notes.filter(n => n.id !== card.key);
    return true;
  }

  function moveCard(caseData, cardId, x, y) {
    const card = boardOf(caseData).cards.find(c => c.id === cardId);
    if (!card) return false;
    card.x = Math.round(x);
    card.y = Math.round(y);
    return true;
  }

  /** Adds an element to a count (and its card under the count's card). */
  function addElement(caseData, countKey, text) {
    const board = boardOf(caseData);
    const clean = clip(text, 300);
    if (!clean || !counts(caseData).some(c => c.id === countKey)) return null;
    const el = { id: newId("el"), countKey, text: clean };
    board.elements.push(el);
    const countCard = addCard(caseData, "count", countKey);
    const siblings = board.elements.filter(e => e.countKey === countKey).length;
    const card = addCard(caseData, "element", el.id, { x: countCard.x, y: countCard.y + 30 + siblings * 150 });
    connect(caseData, card.id, countCard.id, "related");
    return { element: el, card };
  }

  function setElementText(caseData, elementId, text) {
    const el = boardOf(caseData).elements.find(e => e.id === elementId);
    if (!el || !clip(text, 300)) return false;
    el.text = clip(text, 300);
    return true;
  }

  /** The usual elements for a count, from its title (or none). */
  function suggestedElements(count) {
    const title = `${str(count && count.title)} ${str(count && count.description).slice(0, 200)}`;
    const hit = ELEMENT_LIBRARY.find(e => e.match.test(title));
    return hit ? hit.elements.slice() : [];
  }

  function addNote(caseData, text, at) {
    const board = boardOf(caseData);
    const note = { id: newId("note"), text: clip(text, 1000) || "New note" };
    board.notes.push(note);
    return { note, card: addCard(caseData, "note", note.id, at) };
  }

  function setNoteText(caseData, noteId, text) {
    const note = boardOf(caseData).notes.find(n => n.id === noteId);
    if (!note) return false;
    note.text = clip(text, 1000);
    return true;
  }

  /** Connects two cards. `proposed` marks a link the agent suggested, shown dashed until accepted. */
  function connect(caseData, fromId, toId, type = "supports", { note = "", proposed = false } = {}) {
    const board = boardOf(caseData);
    if (fromId === toId || !board.cards.some(c => c.id === fromId) || !board.cards.some(c => c.id === toId)) return null;
    const kind = LINK_IDS.includes(type) ? type : "supports";
    const same = board.links.find(l => l.from === fromId && l.to === toId);
    if (same) {
      same.type = kind;
      if (note) same.note = clip(note, 300);
      if (!proposed) delete same.proposed;
      return same;
    }
    const link = { id: newId("link"), from: fromId, to: toId, type: kind, ...(note ? { note: clip(note, 300) } : {}), ...(proposed ? { proposed: true } : {}) };
    board.links.push(link);
    return link;
  }

  function removeLink(caseData, linkId) {
    const board = boardOf(caseData);
    const before = board.links.length;
    board.links = board.links.filter(l => l.id !== linkId);
    return board.links.length < before;
  }

  function acceptLink(caseData, linkId) {
    const link = boardOf(caseData).links.find(l => l.id === linkId);
    if (!link) return false;
    delete link.proposed;
    return true;
  }

  /** Drops cards whose item was deleted from the case, with their links. Returns how many went. */
  function prune(caseData) {
    const board = boardOf(caseData);
    const keys = new Set(catalog(caseData).map(c => `${c.type}:${c.key}`));
    const gone = board.cards.filter(c => !keys.has(`${c.type}:${c.key}`)).map(c => c.id);
    gone.forEach(id => removeCard(caseData, id));
    board.elements = board.elements.filter(e => counts(caseData).some(c => c.id === e.countKey));
    return gone.length;
  }

  // --- Proof --------------------------------------------------------------------------------------

  /**
   * Where an element stands, from what is connected to it (accepted links only):
   *   admitted   a fact proving or supporting it is admitted
   *   disputed   something contradicts it, or a fact proving it is denied
   *   supported  something proves or supports it, nothing against it
   *   none       nothing connected proves it
   * Returns { status, support: [card], against: [card], admitted: [card] }.
   */
  function elementStatus(caseData, elementKey) {
    const board = boardOf(caseData);
    const card = cardOf(board, "element", elementKey);
    const result = { status: "none", support: [], against: [], admitted: [] };
    if (!card) return result;
    const byId = id => board.cards.find(c => c.id === id);
    const eventOf = c => (c && c.type === "event" ? events(caseData).find(e => e.uid === c.key) : null);
    board.links.filter(l => !l.proposed && (l.to === card.id || l.from === card.id)).forEach(l => {
      const other = byId(l.to === card.id ? l.from : l.to);
      if (!other || other.type === "count") return;
      if (l.type === "contradicts") result.against.push(other);
      else if (l.type === "proves" || l.type === "supports") result.support.push(other);
    });
    const statusOf = c => str((eventOf(c) || {}).status);
    result.admitted = result.support.filter(c => statusOf(c) === "Admitted");
    const denied = result.support.filter(c => statusOf(c) === "Denied");
    if (result.admitted.length) result.status = "admitted";
    else if (result.against.length || denied.length) result.status = "disputed";
    else if (result.support.length) result.status = "supported";
    return result;
  }

  /**
   * The proof chart: for each count, each element with its status and what proves it, grouped as admissions,
   * exhibits, facts and discovery, plus what cuts against it. Gaps are the elements with no proof or in dispute.
   */
  function proofChart(caseData) {
    const board = boardOf(caseData);
    const label = c => { const d = describe(caseData, c); return `${d.label}: ${d.title}`; };
    return counts(caseData).map((count, ci) => {
      const elements = board.elements.filter(e => e.countKey === count.id).map(el => {
        const s = elementStatus(caseData, el.id);
        const group = type => s.support.filter(c => c.type === type && !s.admitted.includes(c)).map(label);
        return {
          id: el.id,
          text: el.text,
          status: s.status,
          admissions: s.admitted.map(label),
          exhibits: group("exhibit"),
          facts: group("event"),
          discovery: [...group("interrogatory"), ...group("request")],
          notes: group("note"),
          against: s.against.map(label)
        };
      });
      return { key: count.id, label: `Count ${ci + 1}`, title: str(count.title || count.description), elements, gaps: elements.filter(e => e.status === "none" || e.status === "disputed").length };
    });
  }

  /** A next step for a gap, to close it before trial. */
  function gapAdvice(element) {
    if (element.status === "none") return "Nothing proves this yet: connect evidence, or serve a request for admission to pin it down.";
    if (element.status === "disputed") return element.against.length
      ? "Something cuts against this: find more evidence, or plan how to meet the contradiction."
      : "The fact proving this is denied: find evidence for it, or test the denial in a deposition.";
    return "";
  }

  // --- Layouts -------------------------------------------------------------------------------------

  const W = 230;   // card width
  const H = 120;   // room for a card's height

  /**
   * Lays the cards out. "claims": a column per count, its elements under it, and what proves each element beside
   * it; other cards in rows below. "timeline": facts left to right by date, with the cards connected to each
   * under it; the rest below. Every catalog item stays where it is unless `addAll` puts the missing ones on.
   */
  function autoLayout(caseData, mode = "claims") {
    const board = boardOf(caseData);
    const placed = new Set();
    const put = (card, x, y) => { if (card && !placed.has(card.id)) { card.x = x; card.y = y; placed.add(card.id); } };
    const neighbours = card => board.links.filter(l => l.from === card.id || l.to === card.id)
      .map(l => board.cards.find(c => c.id === (l.from === card.id ? l.to : l.from))).filter(Boolean);
    let bottom = 0;

    if (mode === "timeline") {
      const evCards = board.cards.filter(c => c.type === "event")
        .map(c => ({ c, t: Date.parse(str((events(caseData).find(e => e.uid === c.key) || {}).date)) }))
        .sort((a, b) => (Number.isNaN(a.t) ? 1e15 : a.t) - (Number.isNaN(b.t) ? 1e15 : b.t)).map(x => x.c);
      evCards.forEach((card, i) => {
        put(card, 40 + i * (W + 30), 40);
        neighbours(card).filter(n => n.type !== "event").forEach((n, j) => { put(n, 40 + i * (W + 30), 40 + (j + 1) * (H + 30)); bottom = Math.max(bottom, 40 + (j + 2) * (H + 30)); });
      });
      bottom = Math.max(bottom, evCards.length ? 40 + H + 60 : 40);
    } else {
      let x = 40;
      counts(caseData).forEach(count => {
        const countCard = cardOf(board, "count", count.id);
        const elCards = board.elements.filter(e => e.countKey === count.id).map(e => cardOf(board, "element", e.id)).filter(Boolean);
        if (!countCard && !elCards.length) return;
        put(countCard, x, 40);
        let y = 40 + H + 40;
        let widest = 1;
        elCards.forEach(el => {
          put(el, x, y);
          const proof = neighbours(el).filter(n => n.type !== "count" && n.type !== "element");
          proof.forEach((p, j) => put(p, x + (j + 1) * (W + 90), y));
          widest = Math.max(widest, proof.length + 1);
          y += H + 40;
        });
        bottom = Math.max(bottom, y);
        x += widest * (W + 90) + 40;
      });
    }
    // Everything else, in rows by type
    const rest = board.cards.filter(c => !placed.has(c.id));
    const order = ["count", "element", "event", "exhibit", "interrogatory", "request", "note"];
    let y = bottom + 40;
    order.forEach(type => {
      const row = rest.filter(c => c.type === type);
      row.forEach((card, i) => put(card, 40 + (i % 6) * (W + 20), y + Math.floor(i / 6) * (H + 30)));
      if (row.length) y += Math.ceil(row.length / 6) * (H + 30) + 20;
    });
    return board;
  }

  // --- References the agent uses -------------------------------------------------------------------

  /**
   * The item a reference names: "Count 2", "Count 2 element 1", "Fact 4" (chronology item 4), "Exhibit 3",
   * "Interrogatory 5" / "Their Request 2" / "Our Request 1", "Note 2". Returns { type, key } or null.
   */
  function resolveRef(caseData, ref) {
    const text = str(ref).trim().toLowerCase().replace(/\s+/g, " ");
    const items = catalog(caseData);
    let m = /^count (\d+) element (\d+)$/.exec(text);
    if (m) {
      const count = counts(caseData)[Number(m[1]) - 1];
      const el = count && boardOf(caseData).elements.filter(e => e.countKey === count.id)[Number(m[2]) - 1];
      return el ? { type: "element", key: el.id } : null;
    }
    m = /^count (\d+)$/.exec(text);
    if (m) { const c = counts(caseData)[Number(m[1]) - 1]; return c ? { type: "count", key: c.id } : null; }
    m = /^(?:fact|event) (\d+)$/.exec(text);
    if (m) { const e = events(caseData)[Number(m[1]) - 1]; return e ? { type: "event", key: uidOf(e, "ev") } : null; }
    m = /^note (\d+)$/.exec(text);
    if (m) { const n = boardOf(caseData).notes[Number(m[1]) - 1]; return n ? { type: "note", key: n.id } : null; }
    const hit = items.find(i => i.label.toLowerCase() === text)
      || items.find(i => (i.type === "interrogatory" || i.type === "request") && i.label.toLowerCase().replace(/^(our|their) /, "") === text)
      || items.find(i => i.type === "exhibit" && /^\d+$/.test(text) && i.label.toLowerCase() === `exhibit ${text}`);
    return hit ? { type: hit.type, key: hit.key } : null;
  }

  // --- The agent's side of the board (by references such as "Fact 4" and "Count 1 element 2") ----------

  /** The board card for a reference, putting the item on the board if needed: { card, label } or { error } */
  function cardForRef(caseData, ref, { add = true } = {}) {
    const hit = resolveRef(caseData, ref);
    if (!hit) return { error: `"${str(ref)}" not found. Use 'Fact 4', 'Exhibit 3', 'Their Interrogatory 2', 'Our Request 1', 'Count 1', 'Count 1 element 2' or 'Note 1' (get_case_board lists them).` };
    const card = add ? addCard(caseData, hit.type, hit.key) : cardOf(boardOf(caseData), hit.type, hit.key);
    if (!card) return { error: `${str(ref)} isn't on the board.` };
    return { card, label: describe(caseData, card).label };
  }

  /** The link between two references (either direction), or null */
  function linkBetween(caseData, fromRef, toRef) {
    const a = cardForRef(caseData, fromRef, { add: false });
    const b = cardForRef(caseData, toRef, { add: false });
    if (a.error || b.error) return null;
    return boardOf(caseData).links.find(l => (l.from === a.card.id && l.to === b.card.id) || (l.from === b.card.id && l.to === a.card.id)) || null;
  }

  /**
   * Connects two references. `confirmed` makes an accepted link (and accepts a matching suggestion); otherwise it is
   * a suggestion shown dashed. Returns { status: "added" | "accepted" | "unchanged" | "error", from, to, type, error }.
   */
  function linkRefs(caseData, { from, to, type, note } = {}, { confirmed = false } = {}) {
    const kind = LINK_IDS.includes(type) ? type : "supports";
    const a = cardForRef(caseData, from);
    if (a.error) return { status: "error", error: a.error };
    const b = cardForRef(caseData, to);
    if (b.error) return { status: "error", error: b.error };
    if (a.card.id === b.card.id) return { status: "error", error: "A card can't be linked to itself." };
    const out = { from: a.label, to: b.label, type: kind };
    const board = boardOf(caseData);
    const same = board.links.find(l => l.from === a.card.id && l.to === b.card.id && l.type === kind);
    if (same) {
      if (confirmed && same.proposed) { delete same.proposed; return { ...out, status: "accepted" }; }
      return { ...out, status: "unchanged" };
    }
    connect(caseData, a.card.id, b.card.id, kind, { note: str(note), proposed: !confirmed });
    return { ...out, status: "added" };
  }

  /** What's on the board and what could go on it, for the agent */
  function agentView(caseData, { maxItems = 150 } = {}) {
    const board = boardOf(caseData);
    const label = c => describe(caseData, c).label;
    const byId = new Map(board.cards.map(c => [c.id, c]));
    const onBoard = new Set(board.cards.map(c => `${c.type}:${c.key}`));
    const isPartOf = l => {
      const a = byId.get(l.from), b = byId.get(l.to);
      return l.type === "related" && a && b && a.type === "element" && b.type === "count";
    };
    const items = catalog(caseData).filter(i => i.type !== "element");
    return {
      ...summary(caseData),
      links: board.links.filter(l => !isPartOf(l)).map(l => ({
        from: byId.get(l.from) ? label(byId.get(l.from)) : "?", to: byId.get(l.to) ? label(byId.get(l.to)) : "?",
        type: l.type, ...(l.note ? { note: l.note } : {}), ...(l.proposed ? { suggestion: true } : {})
      })),
      notes: board.notes.map((n, i) => ({ ref: `Note ${i + 1}`, text: n.text })),
      items: items.slice(0, maxItems).map(i => {
        const out = { ref: i.label, title: clip(i.title, 110), onBoard: onBoard.has(`${i.type}:${i.key}`) };
        if (i.type === "event") {
          const ev = events(caseData).find(e => e.uid === i.key);
          if (ev && ev.status && ev.status !== "Pending") out.response = ev.status;
        }
        return out;
      }),
      ...(items.length > maxItems ? { moreItems: items.length - maxItems } : {})
    };
  }

  /** The board for the agent to read: elements with status and proof, links waiting for the user, counts. */
  function summary(caseData) {
    const board = boardOf(caseData);
    const label = c => { const d = describe(caseData, c); return d.label; };
    return {
      cards: board.cards.length,
      claims: proofChart(caseData).map(c => ({
        count: c.label,
        title: clip(c.title, 160),
        elements: c.elements.map((e, i) => ({ ref: `${c.label} element ${i + 1}`, text: e.text, status: e.status, admissions: e.admissions, exhibits: e.exhibits, facts: e.facts, discovery: e.discovery, against: e.against }))
      })),
      proposedLinks: board.links.filter(l => l.proposed).map(l => {
        const from = board.cards.find(c => c.id === l.from);
        const to = board.cards.find(c => c.id === l.to);
        return { from: from ? label(from) : "?", to: to ? label(to) : "?", type: l.type, note: l.note || "" };
      })
    };
  }

  return {
    CARD_TYPES, LINK_TYPES, STATUSES, ELEMENT_LIBRARY,
    boardOf, catalog, describe, addCard, removeCard, moveCard, addElement, setElementText, suggestedElements,
    addNote, setNoteText, connect, removeLink, acceptLink, prune, elementStatus, proofChart, gapAdvice, autoLayout,
    resolveRef, summary, uidOf, cardForRef, linkBetween, linkRefs, agentView
  };
});
