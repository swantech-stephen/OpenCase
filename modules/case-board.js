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
  const people = () => (isNode ? require("./people") : self.People);

  const CARD_TYPES = {
    count: { label: "Claim", plural: "Claims" },
    element: { label: "Element", plural: "Elements" },
    event: { label: "Fact", plural: "Facts (chronology)" },
    exhibit: { label: "Exhibit", plural: "Exhibits" },
    interrogatory: { label: "Interrogatory", plural: "Interrogatories" },
    request: { label: "Request for production", plural: "Requests for production" },
    person: { label: "Person", plural: "People" },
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
    admitted: { label: "Admitted", help: "a fact connected to it is admitted or stipulated" },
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
  const stripRefs = text => str(text).replace(/#\[[^\]]*\]/g, "").replace(/\s+/g, " ").replace(/ ([.,;:])/g, "$1").trim();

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
    ["cards", "links", "elements", "notes", "views"].forEach(k => { if (!Array.isArray(b[k])) b[k] = []; });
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
    people().kept(caseData).forEach(p => out.push({ type: "person", key: p.id, label: p.name, title: clip([p.role, p.organization].filter(Boolean).join(", "), 140) }));
    board.notes.forEach(n => out.push({ type: "note", key: n.id, label: "Note", title: clip(n.text, 140) }));
    return out;
  }

  // describe() is called for every card on the board, and the catalog is built from the whole case: building it
  // once per card made a 450-card board take seconds. The index is kept for the rest of the current task, and
  // rebuilt sooner if any list in the case changes length.
  let catalogMemo = null;
  function catalogShape(caseData) {
    const b = boardOf(caseData);
    return [counts(caseData).length, events(caseData).length, docs().exhibits(caseData).length, listOf(caseData, "interrogatories").length,
      listOf(caseData, "documentRequests").length, people().kept(caseData).length, b.elements.length, b.notes.length, caseData.partyRole].join("|");
  }
  function catalogItem(caseData, type, key) {
    const shape = catalogShape(caseData);
    if (!catalogMemo || catalogMemo.data !== caseData || catalogMemo.shape !== shape) {
      const index = new Map(catalog(caseData).map(c => [`${c.type}\u0000${c.key}`, c]));
      catalogMemo = { data: caseData, shape, index };
      const clear = () => { catalogMemo = null; };
      if (typeof queueMicrotask === "function") queueMicrotask(clear); else Promise.resolve().then(clear);
    }
    return catalogMemo.index.get(`${type}\u0000${key}`);
  }

  /** What a card shows: { exists, label, title, detail, status } (status: a fact's admit/deny, an element's proof). */
  function describe(caseData, card) {
    const item = catalogItem(caseData, card.type, card.key);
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

  /**
   * What an expanded card shows: the item's full text in labelled sections, how many pages an
   * exhibit has, and every connection with the card at its other end. Pure, so the view and the tests share it.
   *   { sections: [{ label, text }], pages, connections: [{ linkId, otherId, type, label, other, title, pages, proposed, outgoing, note }] }
   */
  function expandedDetail(caseData, card) {
    const board = boardOf(caseData);
    const sections = [];
    const add = (label, text) => { const t = str(text).trim(); if (t) sections.push({ label, text: t }); };
    let pages = 0;
    if (card.type === "count") {
      const c = counts(caseData).find(x => x.id === card.key);
      if (c) { add("Claim", c.title); add("Allegations", c.description); }
      board.elements.filter(e => e.countKey === card.key).forEach((el, i) => {
        const st = STATUSES[elementStatus(caseData, el.id).status];
        add(`Element ${i + 1}${st ? ` (${st.label})` : ""}`, el.text);
      });
    } else if (card.type === "element") {
      const el = board.elements.find(e => e.id === card.key);
      const st = elementStatus(caseData, card.key);
      if (el) add("Must prove", el.text);
      if (STATUSES[st.status]) add("Proof", STATUSES[st.status].help);
    } else if (card.type === "event") {
      const e = events(caseData).find(x => x.uid === card.key);
      if (e) { add("Date", e.date); add("Fact", stripRefs(e.event || e.description)); add("Their response", [e.status, e.response].filter(Boolean).join(": ")); }
    } else if (card.type === "exhibit") {
      const ex = docs().exhibits(caseData).find(x => x.uid === card.key);
      if (ex) {
        pages = Array.isArray(ex.pages) ? ex.pages.length : 0;
        add("Description", ex.userDescription || ex.description);
        if (ex.userDescription && ex.description && ex.description !== ex.userDescription) add("Analysis", ex.description);
        add("Relevance", ex.relevance);
        add("File", [...new Set((ex.pages || []).map(p => p && p.sourceFile).filter(Boolean))].join(", ") || ex.sourceFile);
        const tags = (ex.tags || []).filter(t => t !== "evidence");
        if (tags.length) add("Tags", tags.join(", "));
      }
    } else if (card.type === "interrogatory" || card.type === "request") {
      const it = [...listOf(caseData, "interrogatories"), ...listOf(caseData, "documentRequests")].find(x => x.id === card.key);
      if (it) { add("Request", it.text); add("Response", it.response); add("Status", it.status); }
    } else if (card.type === "person") {
      const p = people().kept(caseData).find(x => x.id === card.key);
      if (p) {
        add("Role", [p.role, p.organization].filter(Boolean).join(", "));
        add("Also called", (p.aliases || []).join(", "));
        add("Contact", p.contact);
        add("Knows about", p.notes);
      }
    } else if (card.type === "note") {
      const n = board.notes.find(x => x.id === card.key);
      if (n) add("Note", n.text);
    }
    const all = catalog(caseData);
    const connections = board.links.filter(l => l.from === card.id || l.to === card.id).map(l => {
      const outgoing = l.from === card.id;
      const other = board.cards.find(c => c.id === (outgoing ? l.to : l.from));
      const item = other && all.find(c => c.type === other.type && c.key === other.key);
      const type = LINK_TYPES.find(t => t.id === l.type) || LINK_TYPES[1];
      return {
        linkId: l.id, otherId: other ? other.id : "", type: type.id, label: type.label, outgoing, proposed: Boolean(l.proposed),
        other: item ? item.label : "(deleted)", title: item ? item.title : "", pages: Array.isArray(l.pages) ? l.pages.slice() : [], note: str(l.note)
      };
    }).filter(c => c.otherId);
    return { sections, pages, connections };
  }

  /** Expands or collapses a card (all cards when cardId is null). Returns how many changed. */
  function setExpanded(caseData, cardId, on) {
    let n = 0;
    boardOf(caseData).cards.forEach(c => {
      if (cardId != null && c.id !== cardId) return;
      if (Boolean(c.expanded) !== Boolean(on)) n++;
      if (on) c.expanded = true; else delete c.expanded;
    });
    return n;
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
  function connect(caseData, fromId, toId, type = "supports", { note = "", proposed = false, pages = null } = {}) {
    const board = boardOf(caseData);
    if (fromId === toId || !board.cards.some(c => c.id === fromId) || !board.cards.some(c => c.id === toId)) return null;
    const kind = LINK_IDS.includes(type) ? type : "supports";
    const same = board.links.find(l => l.from === fromId && l.to === toId);
    if (same) {
      same.type = kind;
      if (note) same.note = clip(note, 300);
      if (!proposed) delete same.proposed;
      const merged = cleanPages([...(same.pages || []), ...(pages || [])]);
      if (merged.length) same.pages = merged;
      return same;
    }
    const cited = cleanPages(pages);
    const link = { id: newId("link"), from: fromId, to: toId, type: kind, ...(note ? { note: clip(note, 300) } : {}), ...(proposed ? { proposed: true } : {}), ...(cited.length ? { pages: cited } : {}) };
    board.links.push(link);
    return link;
  }

  /** Page numbers (1-based), unique and sorted */
  function cleanPages(pages) {
    return [...new Set((Array.isArray(pages) ? pages : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  }

  /** "Pg 3", "Pg 3–5", "Pg 2, 4, 6–7" for page numbers */
  function pagesText(pages) {
    const list = cleanPages(pages);
    if (!list.length) return "";
    const runs = [];
    list.forEach(n => {
      const last = runs[runs.length - 1];
      if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]);
    });
    return `Pg ${runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")}`;
  }

  /** The exhibit card a link's pages belong to (its exhibit end; the "from" end when both are exhibits), or null */
  function pagesCard(caseData, link) {
    const board = boardOf(caseData);
    const ends = [link.from, link.to].map(id => board.cards.find(c => c.id === id)).filter(c => c && c.type === "exhibit");
    return ends[0] || null;
  }

  /** Sets the exhibit pages a link cites (empty: the whole exhibit). */
  function setLinkPages(caseData, linkId, pages) {
    const link = boardOf(caseData).links.find(l => l.id === linkId);
    if (!link) return false;
    const list = cleanPages(pages);
    if (list.length) link.pages = list; else delete link.pages;
    return true;
  }

  /** Reads "3", "3-5", "Pg 2, 4, 6–7" into page numbers */
  function parsePages(text) {
    const out = [];
    str(text).replace(/\b(?:pgs?|pages?|pp?)\.?/gi, " ").split(/[,;&]|\band\b/).forEach(part => {
      const m = /(\d+)\s*(?:[-–—]|to)\s*(\d+)/.exec(part) || /(\d+)/.exec(part);
      if (!m) return;
      const a = Number(m[1]), b = Number(m[2] || m[1]);
      for (let n = Math.min(a, b); n <= Math.max(a, b) && n - Math.min(a, b) < 500; n++) out.push(n);
    });
    return cleanPages(out);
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
    const result = { status: "none", support: [], against: [], admitted: [], asked: [] };
    if (!card) return result;
    const byId = id => board.cards.find(c => c.id === id);
    const eventOf = c => (c && c.type === "event" ? events(caseData).find(e => e.uid === c.key) : null);
    // Our request still waiting on an answer is asked, not proof (#576): an unanswered interrogatory or request for
    // production, or a request for admission drafted for this gap that they haven't answered
    const itemOf = c => (c && (c.type === "interrogatory" || c.type === "request") ? listOf(caseData, c.type === "interrogatory" ? "interrogatories" : "documentRequests").find(i => i.id === c.key) : null);
    const waiting = c => { const it = itemOf(c); if (it) return !str(it.response).trim(); const e = eventOf(c); return !!(e && e.fromGap && (!e.status || e.status === "Pending")); };
    board.links.filter(l => !l.proposed && (l.to === card.id || l.from === card.id)).forEach(l => {
      const other = byId(l.to === card.id ? l.from : l.to);
      if (!other || other.type === "count") return;
      if (l.type === "contradicts") result.against.push(other);
      else if (l.type === "proves" || l.type === "supports") (waiting(other) ? result.asked : result.support).push(other);
    });
    // A fact both sides stipulated to counts as admitted (#478)
    const stipulated = e => !!(e && e.uid && Array.isArray(caseData.stipulations) && caseData.stipulations.some(s => s && s.factUid === e.uid));
    const statusOf = c => { const e = eventOf(c); return stipulated(e) ? "Admitted" : str((e || {}).status); };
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
    return counts(caseData).map((count, ci) => {
      const elements = board.elements.filter(e => e.countKey === count.id).map(el => {
        const elCard = cardOf(board, "element", el.id);
        // "Exhibit 2, Pg 3–4: the invoice" when the link cites pages
        const label = c => {
          const d = describe(caseData, c);
          const link = elCard && board.links.find(l => !l.proposed && ((l.from === c.id && l.to === elCard.id) || (l.to === c.id && l.from === elCard.id)));
          const pg = link && c.type === "exhibit" && link.pages ? pagesText(link.pages) : "";
          const answer = (c.type === "interrogatory" || c.type === "request") && d.detail ? ` Answer: ${d.detail}` : "";
          return `${d.label}${pg ? `, ${pg}` : ""}: ${d.title}${answer}`;
        };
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
          asked: s.asked.map(label),
          notes: group("note"),
          against: s.against.map(label)
        };
      });
      return { key: count.id, label: `Count ${ci + 1}`, title: str(count.title || count.description), elements, gaps: elements.filter(e => e.status === "none" || e.status === "disputed").length };
    });
  }

  /** A next step for a gap, to close it before trial. */
  function gapAdvice(element) {
    if (element.status === "none" && element.asked && element.asked.length) return `Asked in discovery (${element.asked.length}); waiting for their response. This updates when it comes in.`;
    if (element.status === "none") return "Nothing proves this yet: connect evidence, or serve a request for admission to pin it down.";
    if (element.status === "disputed") return element.against.length
      ? "Something cuts against this: find more evidence, or plan how to meet the contradiction."
      : "The fact proving this is denied: find evidence for it, or test the denial in a deposition.";
    return "";
  }

  // --- Layouts (the geometry is in case-board-layout.js) ----------------------------------------------------

  const layoutLib = () => (typeof module === "object" && module.exports ? require("./case-board-layout") : self.CaseBoardLayout);

  /**
   * Arranges the cards: "best" (fewest crossing lines), "claims", "flow", "mindmap", "spread", "timeline" or "kind"
   * (see case-board-layout.js). `sizes` maps card id → { w, h } as drawn. Returns { layout, crossings, throughCards }.
   */
  /**
   * What the layouts need, as plain data (for arranging in a Web Worker): each card's rank (a fact's date, else
   * its place in the case) and the claim an element belongs to.
   */
  function layoutInput(caseData, sizes = {}) {
    const board = boardOf(caseData);
    const countList = counts(caseData);
    const evs = events(caseData);
    const items = catalog(caseData);
    const order = new Map(items.map((it, i) => [`${it.type}:${it.key}`, i]));
    const elementOf = new Map(board.elements.map(e => [e.id, e]));
    const ranks = {}, countOf = {};
    board.cards.forEach(card => {
      let r;
      if (card.type === "event") {
        const e = evs.find(x => x.uid === card.key);
        const t = e ? Date.parse(str(e.date)) : NaN;
        r = Number.isNaN(t) ? 1e15 + (order.get(`event:${card.key}`) || 0) : t;
      } else r = order.has(`${card.type}:${card.key}`) ? order.get(`${card.type}:${card.key}`) : 1e9;
      ranks[card.id] = r;
      if (card.type === "element" && elementOf.get(card.key)) countOf[card.id] = elementOf.get(card.key).countKey;
    });
    return {
      board: { cards: board.cards.map(c => ({ id: c.id, type: c.type, key: c.key, x: c.x, y: c.y })), links: board.links.map(l => ({ from: l.from, to: l.to })) },
      ranks, countOf, countKeys: countList.map(c => c.id), sizes
    };
  }

  /** Puts the cards where an arrangement (from layoutInput / CaseBoardLayout.arrangeData) placed them */
  function applyLayout(caseData, positions) {
    boardOf(caseData).cards.forEach(c => { const p = positions && positions[c.id]; if (p) { c.x = p.x; c.y = p.y; } });
  }

  function autoLayout(caseData, mode = "claims", sizes = {}) {
    const board = boardOf(caseData);
    const countList = counts(caseData);
    const evs = events(caseData);
    const items = catalog(caseData);
    const order = new Map(items.map((it, i) => [`${it.type}:${it.key}`, i]));
    const elementOf = new Map(board.elements.map(e => [e.id, e]));
    const rank = card => {
      if (card.type === "event") {
        const e = evs.find(x => x.uid === card.key);
        const t = e ? Date.parse(str(e.date)) : NaN;
        return Number.isNaN(t) ? 1e15 + (order.get(`event:${card.key}`) || 0) : t;
      }
      return order.has(`${card.type}:${card.key}`) ? order.get(`${card.type}:${card.key}`) : 1e9;
    };
    const countOf = card => (card.type === "element" && elementOf.get(card.key) ? elementOf.get(card.key).countKey : null);
    const out = layoutLib().arrange(board, mode, { rank, countOf, countKeys: countList.map(c => c.id) }, sizes);
    return { layout: out.layout, crossings: out.crossings || 0, throughCards: out.throughCards || 0 };
  }

  // --- References the agent uses -------------------------------------------------------------------

  /**
   * The item a reference names: "Count 2", "Count 2 element 1", "Fact 4" (chronology item 4), "Exhibit 3",
   * "Interrogatory 5" / "Their Request 2" / "Our Request 1", "Note 2". Returns { type, key } or null.
   */
  function resolveRef(caseData, ref) {
    let text = str(ref).trim().toLowerCase().replace(/\s+/g, " ");
    // "Exhibit 3, Pg 2", "Exhibit 3 pages 2-4", "Exhibit 3 p. 5": the exhibit, with the pages cited
    const pg = /^(.*?)[,\s]+(?:pgs?|pages?|pp?)\.?\s*(\d[\d\s,;–—-]*(?:(?:and|to)\s*\d+)*)$/.exec(text);
    if (pg && /^(?:exhibit|ex\.?|exh\.?) /.test(pg[1])) {
      const hit = resolveRef(caseData, pg[1].replace(/^(?:ex|exh)\.? /, "exhibit "));
      return hit ? { ...hit, pages: parsePages(pg[2]) } : null;
    }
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
    m = /^person (\d+)$/.exec(text);
    if (m) { const p = people().kept(caseData)[Number(m[1]) - 1]; return p ? { type: "person", key: p.id } : null; }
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
    if (!hit) return { error: `"${str(ref)}" not found. Use 'Fact 4', 'Exhibit 3', 'Their Interrogatory 2', 'Our Request 1', 'Count 1', 'Count 1 element 2', a person's name or 'Note 1' (get_case_board lists them).` };
    const card = add ? addCard(caseData, hit.type, hit.key) : cardOf(boardOf(caseData), hit.type, hit.key);
    if (!card) return { error: `${str(ref)} isn't on the board.` };
    return { card, label: describe(caseData, card).label, pages: hit.pages || [] };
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
  function linkRefs(caseData, { from, to, type, note, pages } = {}, { confirmed = false } = {}) {
    const kind = LINK_IDS.includes(type) ? type : "supports";
    const a = cardForRef(caseData, from);
    if (a.error) return { status: "error", error: a.error };
    const b = cardForRef(caseData, to);
    if (b.error) return { status: "error", error: b.error };
    if (a.card.id === b.card.id) return { status: "error", error: "A card can't be linked to itself." };
    // The pages cited: given, or from "Exhibit 3, Pg 2"; checked against the exhibit's page count
    const exhibitEnd = a.card.type === "exhibit" ? a : b.card.type === "exhibit" ? b : null;
    let cited = cleanPages(Array.isArray(pages) ? pages : parsePages(pages));
    if (!cited.length && exhibitEnd) cited = exhibitEnd.pages || [];
    if (cited.length && !exhibitEnd) return { status: "error", error: "Pages are for an exhibit: one end of the link must be an exhibit." };
    if (cited.length) {
      const ex = docs().exhibits(caseData).find(x => x.uid === exhibitEnd.card.key);
      const count = ex && Array.isArray(ex.pages) ? ex.pages.length : 0;
      const bad = cited.filter(n => n > count);
      if (count && bad.length) return { status: "error", error: `${exhibitEnd.label} has ${count} page${count === 1 ? "" : "s"}; there is no page ${bad.join(", ")}.` };
    }
    const pg = cited.length ? pagesText(cited) : "";
    const out = { from: a.label + (pg && exhibitEnd === a ? `, ${pg}` : ""), to: b.label + (pg && exhibitEnd === b ? `, ${pg}` : ""), type: kind };
    const board = boardOf(caseData);
    const same = board.links.find(l => l.from === a.card.id && l.to === b.card.id && l.type === kind);
    if (same) {
      const before = (same.pages || []).join();
      const merged = cleanPages([...(same.pages || []), ...cited]);
      if (merged.length) same.pages = merged;
      if (note && !same.note) same.note = clip(note, 300);
      if (confirmed && same.proposed) { delete same.proposed; return { ...out, status: "accepted" }; }
      return { ...out, status: merged.join() !== before ? "pages added" : "unchanged" };
    }
    connect(caseData, a.card.id, b.card.id, kind, { note: str(note), proposed: !confirmed, pages: cited });
    return { ...out, status: "added" };
  }

  /** What's on the board and what could go on it, for the agent */
  function agentView(caseData, { maxItems = 240 } = {}) {
    const board = boardOf(caseData);
    const label = c => describe(caseData, c).label;
    const byId = new Map(board.cards.map(c => [c.id, c]));
    const onBoard = new Set(board.cards.map(c => `${c.type}:${c.key}`));
    const isPartOf = l => {
      const a = byId.get(l.from), b = byId.get(l.to);
      return l.type === "related" && a && b && a.type === "element" && b.type === "count";
    };
    const all = catalog(caseData).filter(i => i.type !== "element");
    // Share the room between kinds, so a long chronology doesn't crowd out the discovery (kept in the case's order)
    const kinds = [...new Set(all.map(i => i.type))];
    const keep = new Set();
    for (let round = 0; keep.size < Math.min(maxItems, all.length); round++) {
      kinds.forEach(k => { const next = all.filter(i => i.type === k)[round]; if (next && keep.size < maxItems) keep.add(next); });
    }
    const items = all.filter(i => keep.has(i));
    const discovery = [...listOf(caseData, "interrogatories"), ...listOf(caseData, "documentRequests")];
    return {
      ...summary(caseData),
      links: board.links.filter(l => !isPartOf(l)).map(l => ({
        from: byId.get(l.from) ? label(byId.get(l.from)) : "?", to: byId.get(l.to) ? label(byId.get(l.to)) : "?",
        type: l.type, ...(l.pages ? { pages: pagesText(l.pages) } : {}), ...(l.note ? { note: l.note } : {}), ...(l.proposed ? { suggestion: true } : {})
      })),
      notes: board.notes.map((n, i) => ({ ref: `Note ${i + 1}`, text: n.text })),
      items: items.slice(0, maxItems).map(i => {
        const out = { ref: i.label, title: clip(i.title, 110), onBoard: onBoard.has(`${i.type}:${i.key}`) };
        if (i.type === "event") {
          const ev = events(caseData).find(e => e.uid === i.key);
          if (ev && ev.status && ev.status !== "Pending") out.response = ev.status;
        } else if (i.type === "interrogatory" || i.type === "request") {
          const it = discovery.find(x => x.id === i.key);
          if (it && str(it.response).trim()) out.response = clip(it.response, 160);
        } else if (i.type === "exhibit") {
          const ex = docs().exhibits(caseData).find(x => x.uid === i.key);
          if (ex && Array.isArray(ex.pages)) out.pages = ex.pages.length;
        }
        return out;
      }),
      ...(all.length > items.length ? { moreItems: all.length - items.length, note: "Some items aren't listed; refer to them by ref anyway (e.g. 'Fact 210', 'Their Interrogatory 14')." } : {})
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

  // --- Finding your way on a big board (issue #172) -------------------------------------------------

  /** The card and everything within `depth` connections of it (accepted and suggested links alike). */
  function neighborhood(caseData, cardId, depth = 1) {
    const board = boardOf(caseData);
    const keep = new Set([cardId]);
    let edge = [cardId];
    for (let step = 0; step < Math.max(1, depth) && edge.length; step++) {
      const next = [];
      board.links.forEach(l => {
        for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) {
          if (edge.includes(a) && !keep.has(b)) { keep.add(b); next.push(b); }
        }
      });
      edge = next;
    }
    return keep;
  }

  /** Ids of the cards whose label, title, detail or full text contain every word of the query, in board order. */
  function searchCards(caseData, query) {
    const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return boardOf(caseData).cards.filter(card => {
      const d = describe(caseData, card);
      const more = expandedDetail(caseData, card);
      const sections = (more && more.sections || []).map(x => `${x.label} ${x.text}`);
      const text = [d.label, d.title, d.detail, ...sections].filter(Boolean).join(" ").toLowerCase();
      return words.every(w => text.includes(w));
    }).map(c => c.id);
  }

  /**
   * Saves (or replaces, by name) a named view of the board: which kinds of card show, the focus card and depth,
   * the search, and the pan and zoom. Returns the view.
   */
  function saveView(caseData, name, state = {}) {
    const board = boardOf(caseData);
    const clean = String(name || "").trim().slice(0, 80);
    if (!clean) return null;
    const view = {
      id: newId("view"),
      name: clean,
      hidden: Array.isArray(state.hidden) ? state.hidden.filter(t => CARD_TYPES[t]) : [],
      focus: state.focus && board.cards.some(c => c.id === state.focus) ? state.focus : null,
      depth: state.depth === 2 ? 2 : 1,
      query: String(state.query || "").slice(0, 200),
      view: { x: Number(board.view.x) || 0, y: Number(board.view.y) || 0, zoom: Number(board.view.zoom) || 1 }
    };
    const i = board.views.findIndex(v => v.name.toLowerCase() === clean.toLowerCase());
    if (i >= 0) { view.id = board.views[i].id; board.views[i] = view; } else board.views.push(view);
    return view;
  }

  function removeView(caseData, viewId) {
    const board = boardOf(caseData);
    const before = board.views.length;
    board.views = board.views.filter(v => v.id !== viewId);
    return board.views.length < before;
  }

  /** A saved view as UI state, dropping a focus card that has since left the board. Also restores pan and zoom. */
  function applyView(caseData, viewId) {
    const board = boardOf(caseData);
    const v = board.views.find(x => x.id === viewId);
    if (!v) return null;
    board.view = { ...v.view };
    return {
      hidden: [...v.hidden],
      focus: v.focus && board.cards.some(c => c.id === v.focus) ? v.focus : null,
      depth: v.depth || 1,
      query: v.query || ""
    };
  }

  return {
    neighborhood, searchCards, saveView, removeView, applyView,
    CARD_TYPES, LINK_TYPES, STATUSES, ELEMENT_LIBRARY, pagesText, parsePages, pagesCard, setLinkPages,
    boardOf, catalog, describe, addCard, removeCard, moveCard, addElement, setElementText, suggestedElements,
    addNote, setNoteText, connect, removeLink, acceptLink, prune, elementStatus, proofChart, gapAdvice, autoLayout, layoutInput, applyLayout,
    resolveRef, summary, uidOf, cardForRef, linkBetween, linkRefs, agentView, expandedDetail, setExpanded
  };
});
