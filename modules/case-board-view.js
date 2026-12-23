// Function Module: openCaseBoard (issue #132)
// The case board: a full-screen canvas of cards (claims, their elements, facts, exhibits, discovery, notes) to
// arrange and connect, and a proof chart showing where each element of each claim stands. The model and the proof
// logic are in case-board.js; this file draws it and handles the mouse, touch and keyboard.
//
// Pan: drag the background. Zoom: the wheel, or the - / + buttons. Move a card: drag it (or arrow keys when focused).
// Connect: drag from a card's ● handle onto another card, then pick how they relate.

window.caseBoardUI = window.caseBoardUI || { tab: "board", hidden: [], focus: null, depth: 1, selectedLink: null, palette: false, query: "", match: -1 };

window.openCaseBoard = function openCaseBoard(tab) {
  CaseBoard.boardOf(caseData);
  if (CaseBoard.prune(caseData)) saveCaseState();
  if (tab) caseBoardUI.tab = tab;
  let root = document.getElementById("caseBoard");
  if (!root) {
    root = document.createElement("div");
    root.id = "caseBoard";
    root.className = "case-board";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Case board");
    document.body.appendChild(root);
    // Escape closes the board (the focused element may have been redrawn away, so listen on the document)
    document.addEventListener("keydown", ev => {
      if (ev.key !== "Escape" || root.hidden || ev.defaultPrevented || CASE_WINDOW) return;
      if (document.querySelector(".board-link-menu, dialog[open]")) return;   // a dialog over the board (the page viewer too) takes Esc first
      if (ev.target.closest && ev.target.closest(".chat-widget-panel")) return;   // Esc in the chat is the chat's
      closeCaseBoard();
    });
  }
  root.hidden = false;
  document.body.classList.add("case-board-open");
  renderCaseBoard();
  root.querySelector(".board-tab.is-active")?.focus();
  // A board filled in before it was ever drawn (the demo's) is arranged once, now that the cards have a size
  const board = CaseBoard.boardOf(caseData);
  if (board.arrangeOnOpen) {
    const mode = board.arrangeOnOpen;
    delete board.arrangeOnOpen;
    Promise.resolve(caseBoardArrange(mode, { quiet: true })).then(() => caseBoardFit()).catch(() => {});
  }
};

window.closeCaseBoard = function closeCaseBoard() {
  if (window.closeCaseWindow && closeCaseWindow()) return;
  const root = document.getElementById("caseBoard");
  if (root) root.hidden = true;
  document.body.classList.remove("case-board-open");
  saveCaseState();
};

window.renderCaseBoard = function renderCaseBoard() {
  const root = document.getElementById("caseBoard");
  if (!root || root.hidden) return;
  const ui = caseBoardUI;
  const board = CaseBoard.boardOf(caseData);
  const types = Object.entries(CaseBoard.CARD_TYPES);
  root.innerHTML = `
    <div class="board-toolbar">
      <h2 class="board-title">Case board</h2>
      <div class="board-tabs" role="tablist" aria-label="Board views">
        <button type="button" role="tab" class="board-tab${ui.tab === "board" ? " is-active" : ""}" aria-selected="${ui.tab === "board"}" onclick="caseBoardUI.tab='board'; renderCaseBoard()">Board</button>
        <button type="button" role="tab" class="board-tab${ui.tab === "chart" ? " is-active" : ""}" aria-selected="${ui.tab === "chart"}" onclick="caseBoardUI.tab='chart'; renderCaseBoard()">Proof chart</button>
      </div>
      ${ui.tab === "board" ? `
        <button type="button" class="btn" aria-pressed="${ui.palette}" onclick="caseBoardUI.palette=!caseBoardUI.palette; renderCaseBoard()">${icon("plus")} Add to board</button>
        <button type="button" class="btn" onclick="caseBoardAddNote()">${icon("edit")} Note</button>
        <button type="button" class="btn" data-requires-ai onclick="caseBoardAskAgent()" title="The agent reads the case and builds out the elements and connections while you watch">${icon("send")} Build with agent</button>
        <label class="board-inline">Arrange
          <select class="field-input" onchange="caseBoardArrange(this.value); this.value=''">
            <option value="">…</option>
            ${CaseBoardLayout.LAYOUTS.map(l => `<option value="${l.id}" title="${esc(l.help)}">${esc(l.label)}</option>`).join("")}
          </select>
        </label>
        <span class="board-zoom">
          <button type="button" class="btn btn-icon" onclick="caseBoardZoom(1/1.2)" aria-label="Zoom out">−</button>
          <span class="board-zoom-value">${Math.round(board.view.zoom * 100)}%</span>
          <button type="button" class="btn btn-icon" onclick="caseBoardZoom(1.2)" aria-label="Zoom in">+</button>
          <button type="button" class="btn" onclick="caseBoardFit()">Fit</button>
        </span>
        <button type="button" class="btn" aria-pressed="${CaseBoard3D.settingsOf(board).on}" onclick="caseBoard3DToggle()" title="Show the board in 3D: depth by kind, date or connections, so crossing lines pass in front of or behind each other">3D</button>
        ${board.cards.length ? (caseBoardVisibleCards().some(c => !c.expanded)
          ? `<button type="button" class="btn" onclick="caseBoardExpandAll(true)" title="Show every card's full text, details and connections">Expand all</button>`
          : `<button type="button" class="btn" onclick="caseBoardExpandAll(false)">Collapse all</button>`) : ""}
        ${ui.focus ? `<label class="board-inline">Focus
          <select class="field-input" onchange="caseBoardUI.depth=Number(this.value); renderCaseBoard()" aria-label="How far out from the focus card to show">
            <option value="1"${ui.depth !== 2 ? " selected" : ""}>1 step</option>
            <option value="2"${ui.depth === 2 ? " selected" : ""}>2 steps</option>
          </select></label>
          <button type="button" class="btn" onclick="caseBoardUI.focus=null; renderCaseBoard()">Show all</button>` : ""}` : `
        <button type="button" class="btn" onclick="printProofChart()">${icon("file")} Print / save as PDF</button>
        <button type="button" class="btn" onclick="openDiscoveryGaps()" title="Suggest admission requests, interrogatories and document requests aimed at the elements nothing proves yet">Discovery for the gaps…</button>
        <button type="button" class="btn" onclick="closeCaseBoard(); openSummaryJudgment()" title="Draft a statement of undisputed material facts and an argument outline from this chart">Summary judgment…</button>`}
      ${popOutButtonHtml("case-board")}
      <button type="button" class="btn board-close" onclick="closeCaseBoard()">Close</button>
    </div>
    ${ui.tab === "board" ? `
    <div class="board-filters" aria-label="Show on the board">
      <span class="board-search">
        <input type="search" class="field-input" id="boardSearch" placeholder="Search the board" aria-label="Search the board" value="${esc(ui.query)}"
          oninput="caseBoardSearch(this.value)" onkeydown="if (event.key === 'Enter') { event.preventDefault(); caseBoardNextMatch(event.shiftKey ? -1 : 1); }">
        <span class="board-search-count muted" aria-live="polite"></span>
      </span>
      <label class="board-inline">View
        <select class="field-input" onchange="caseBoardViewAction(this.value); this.value=''" aria-label="Saved views">
          <option value="">${board.views.length ? "Saved views…" : "…"}</option>
          ${board.views.map(v => `<option value="open:${v.id}">${esc(v.name)}</option>`).join("")}
          <option value="save">Save this view…</option>
          ${board.views.length ? `<optgroup label="Delete">${board.views.map(v => `<option value="delete:${v.id}">Delete “${esc(v.name)}”</option>`).join("")}</optgroup>` : ""}
        </select>
      </label>
      ${types.map(([type, t]) => `<label class="board-filter"><input type="checkbox" ${ui.hidden.includes(type) ? "" : "checked"} onchange="caseBoardToggleType('${type}', this.checked)"> ${esc(t.plural)}</label>`).join("")}
      <span class="board-legend">${CaseBoard.LINK_TYPES.map(l => `<span class="board-legend-item link-${l.id}" title="${esc(l.help)}">${esc(l.label)}</span>`).join("")}<span class="board-legend-item is-proposed" title="Suggested by the agent: accept or reject it">suggested</span></span>
    </div>
    ${caseBoard3DBarHtml()}
    <div class="board-body">
      ${ui.palette ? caseBoardPaletteHtml() : ""}
      <div class="board-viewport" tabindex="-1">
        <div class="board-stage" style="transform: translate(${board.view.x}px, ${board.view.y}px) scale(${board.view.zoom})">
          <svg class="board-links" aria-hidden="true"><defs>
            ${CaseBoard.LINK_TYPES.map(l => `<marker id="arrow-${l.id}" class="link-${l.id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker>`).join("")}
          </defs></svg>
          <div class="board-cards">${caseBoardCardsHtml()}</div>
        </div>
        ${board.cards.length && !CaseBoard3D.settingsOf(board).on ? `<div class="board-minimap" title="The whole board: click or drag to move around" aria-hidden="true"><svg></svg></div>` : ""}
        ${board.cards.length ? "" : `<div class="board-empty"><p>The board is empty. Use <strong>Add to board</strong> to put claims, facts and exhibits on it, or start from your claims:</p>
          <button type="button" class="btn btn-primary" onclick="caseBoardStart()">Add every claim with its usual elements</button></div>`}
      </div>
    </div>` : `<div class="board-chart">${proofChartHtml()}</div>`}
  `;
  if (ui.tab === "board") {
    hydratePageImages(root);
    caseBoard3DApply(root);
    caseBoardDrawLinks();
    caseBoardWire(root);
    caseBoardApplySearch();
    caseBoardDrawMinimap();
    caseBoardPlaceBubbles();
  }
  caseBoardRestoreProgress();
};

// --- Cards ------------------------------------------------------------------------------------------

window.caseBoardVisibleCards = function caseBoardVisibleCards() {
  const board = CaseBoard.boardOf(caseData);
  let cards = board.cards.filter(c => !caseBoardUI.hidden.includes(c.type));
  if (caseBoardUI.focus) {
    const keep = CaseBoard.neighborhood(caseData, caseBoardUI.focus, caseBoardUI.depth);
    cards = cards.filter(c => keep.has(c.id));
  }
  return cards;
};

window.caseBoardCardsHtml = function caseBoardCardsHtml() {
  const board = CaseBoard.boardOf(caseData);
  return caseBoardVisibleCards().map(card => {
    const d = CaseBoard.describe(caseData, card);
    const status = card.type === "element" ? CaseBoard.STATUSES[d.status] : null;
    const factStatus = card.type === "event" ? d.status : "";
    const count = card.type === "count" ? caseData.counts.find(c => c.id === card.key) : null;
    const hasElements = count && board.elements.some(e => e.countKey === count.id);
    const suggestions = count && !hasElements ? CaseBoard.suggestedElements(count) : [];
    return `
      <div class="board-card type-${card.type}${status ? ` status-${d.status}` : ""}${factStatus ? ` fact-${factStatus.toLowerCase()}` : ""}${caseBoardUI.focus === card.id ? " is-focus" : ""}${card.expanded ? " is-expanded" : ""}${caseBoardUI.bubbles && caseBoardUI.bubbles[card.id] && caseBoardUI.bubbles[card.id].state === "working" ? " is-suggesting" : ""}"
        data-card="${card.id}" style="left:${card.x}px; top:${card.y}px" tabindex="0"
        aria-label="${esc(`${d.label}: ${d.title}${status ? `, ${status.label}` : ""}${factStatus ? `, ${factStatus}` : ""}`)}">
        ${caseBoardBubbleHtml(card.id)}
        <div class="board-card-head">
          <span class="board-card-type">${esc(d.label)}</span>
          ${status ? `<span class="board-badge status-${d.status}" title="${esc(status.help)}">${esc(status.label)}</span>` : ""}
          ${factStatus ? `<span class="board-badge fact-${factStatus.toLowerCase()}" title="The other side's response">${esc(factStatus)}</span>` : ""}
          <span class="board-card-actions">
            <button type="button" class="board-mini board-expand" data-action="expand" aria-expanded="${Boolean(card.expanded)}" title="${card.expanded ? "Collapse" : "Expand: full text, details and connections"} (or double-click the card)" aria-label="${card.expanded ? "Collapse card" : "Expand card"}">${card.expanded ? "▾" : "▸"}</button>
            <button type="button" class="board-mini" data-action="suggest" title="Suggest connections: link its #[…] tags, then ask the AI about every other card" aria-label="Suggest connections">⇄</button>
            <button type="button" class="board-mini" data-action="focus" title="Show only this card and what it connects to" aria-label="Focus on this card">◎</button>
            <button type="button" class="board-mini" data-action="remove" title="Take off the board${card.type === "element" || card.type === "note" ? " (deletes it)" : ""}" aria-label="Remove from board">×</button>
          </span>
        </div>
        ${card.expanded ? "" : `${card.type === "exhibit" ? caseBoardCoverHtml(card) : ""}<div class="board-card-title">${esc(d.title)}</div>`}
        ${card.expanded ? caseBoardCardMoreHtml(card) : d.detail ? `<div class="board-card-detail">${esc(d.detail)}</div>` : ""}
        ${card.type === "count" ? `<div class="board-card-buttons">
          <button type="button" class="btn btn-small" data-action="add-element">${icon("plus")} Element</button>
          ${suggestions.length ? `<button type="button" class="btn btn-small" data-action="usual-elements" title="${esc(suggestions.join("; "))}">Usual elements (${suggestions.length})</button>` : ""}
        </div>` : ""}
        ${card.type === "element" || card.type === "note" ? `<div class="board-card-buttons"><button type="button" class="btn btn-small" data-action="edit">${icon("edit")} Edit</button></div>` : ""}
        <button type="button" class="board-connect" data-action="connect" title="Drag onto another card to connect them" aria-label="Connect from this card">●</button>
      </div>`;
  }).join("") + caseBoardLinkLabelsHtml();
};

// The body of an expanded card: the full text, an exhibit's pages, every connection, and a way back to the item in the case
window.caseBoardCardMoreHtml = function caseBoardCardMoreHtml(card) {
  const more = CaseBoard.expandedDetail(caseData, card);
  const MAX_PAGES = 30;
  let pageBtns = "";
  if (card.type === "exhibit") {
    const exIdx = CaseDocs.exhibits(caseData).findIndex(ex => ex.uid === card.key);
    const ex = CaseDocs.exhibits(caseData)[exIdx];
    // The pages the connections cite are marked, so you can see which pages matter
    const cited = new Set(more.connections.flatMap(c => c.pages));
    const tiles = (ex ? ex.pages : []).slice(0, MAX_PAGES).map((page, i) => caseBoardPageTileHtml(exIdx, i, page, cited.has(i + 1))).join("");
    pageBtns = ex ? `<div class="board-more-head">Pages (${more.pages})${cited.size ? ` · cited pages marked` : ""}</div>
      <div class="board-thumbs">${tiles}${more.pages > MAX_PAGES ? `<span class="board-more-note">+${more.pages - MAX_PAGES} more: open the viewer and page through</span>` : ""}</div>
      <div class="board-card-buttons">${more.pages ? `<button type="button" class="btn btn-small" data-action="open-page" data-page="1">${icon("expand")} View</button>` : ""}${originalDownloadButtons(ex)}</div>` : "";
  } else {
    // The evidence behind this card: pages its text cites (#[Exhibit 1, Pg 2]) and pages of the exhibits it's linked to
    const tiles = caseBoardEvidencePages(card).map(e => caseBoardPageTileHtml(e.exIdx, e.pageIdx, e.page, false, e.label)).join("");
    if (tiles) pageBtns = `<div class="board-more-head">Evidence</div><div class="board-thumbs">${tiles}</div>`;
  }
  const conns = more.connections.map(c => `<li class="link-${c.type}${c.proposed ? " is-proposed" : ""}">
      <button type="button" class="board-more-conn" data-action="go-card" data-other="${c.otherId}" title="${esc(c.note || `Go to ${c.other}`)}">
        <span class="board-more-kind">${c.outgoing ? "" : "← "}${esc(c.label)}${c.outgoing ? " →" : ""}${c.proposed ? " (suggested)" : ""}</span>
        <span class="board-more-other">${esc(c.other)}${c.pages.length ? `, ${esc(CaseBoard.pagesText(c.pages))}` : ""}</span>
        ${c.title ? `<span class="board-more-title">${esc(c.title)}</span>` : ""}
      </button>${c.note ? `<span class="board-more-why">${esc(c.note)}</span>` : ""}</li>`).join("");
  const openable = ["event", "exhibit", "person"].includes(card.type);
  const title = CaseBoard.describe(caseData, card).title;
  return `<div class="board-card-more">
    ${more.sections.length ? `<dl>${more.sections.map(x => `<dt>${esc(x.label)}</dt><dd>${esc(x.text)}</dd>`).join("")}</dl>` : `<div class="board-card-title">${esc(title)}</div>`}
    ${pageBtns}
    <div class="board-more-head">Connections (${more.connections.length})</div>
    ${conns ? `<ul class="board-more-conns">${conns}</ul>` : `<p class="board-more-note">Not connected yet. Drag the ● handle onto another card.</p>`}
    ${openable ? `<div class="board-card-buttons"><button type="button" class="btn btn-small" data-action="open-item">${icon("search")} Show in the case</button></div>` : ""}
  </div>`;
};

// A collapsed exhibit card's first page, small, beside its title
window.caseBoardCoverHtml = function caseBoardCoverHtml(card) {
  const exIdx = CaseDocs.exhibits(caseData).findIndex(ex => ex.uid === card.key);
  const page = exIdx >= 0 && CaseDocs.exhibits(caseData)[exIdx].pages[0];
  if (!page || !page.imageBase64) return "";
  return `<img class="board-cover" draggable="false" data-page-img="exhibit:${exIdx}:0" alt="" ${pageViewThumbAttrs("exhibit", exIdx, 0)} />`;
};

// One page as a small tile: its thumbnail (or text, or a media icon) and its label; clicking opens the page viewer
window.caseBoardPageTileHtml = function caseBoardPageTileHtml(exIdx, pageIdx, page, cited, label) {
  const name = label || `Pg ${pageIdx + 1}`;
  const media = page && page.media ? `<span class="board-thumb-media" aria-hidden="true">${page.media.kind === "video" ? "▶" : "♪"}</span>` : "";
  const preview = page && (page.imageBase64 || page.textExtract || page.rawText) ? pagePreviewHtml("exhibit", exIdx, pageIdx, page, name) : "";
  return `<figure class="board-thumb${cited ? " is-cited" : ""}"${cited ? ` title="Cited by a connection"` : ""}>
    ${preview || `<button type="button" class="board-thumb-blank" onclick="openPageViewer('exhibit', ${exIdx}, ${pageIdx}, this)" aria-label="View ${esc(name)}">${media || esc(String(pageIdx + 1))}</button>`}
    ${preview ? media : ""}
    <figcaption><button type="button" class="board-page" data-action="open-page" data-ex="${exIdx}" data-page="${pageIdx + 1}" aria-label="View ${esc(name)}">${esc(name)}</button></figcaption>
  </figure>`;
};

// The exhibit pages behind a fact, element, claim, request or note: what its text cites, then what it's linked to
window.caseBoardEvidencePages = function caseBoardEvidencePages(card, max = 12) {
  const exhibits = CaseDocs.exhibits(caseData);
  const out = [];
  const seen = new Set();
  const push = (exIdx, pageIdx) => {
    const ex = exhibits[exIdx];
    const page = ex && ex.pages[pageIdx];
    const key = `${exIdx}:${pageIdx}`;
    if (!page || seen.has(key) || out.length >= max) return;
    seen.add(key);
    out.push({ exIdx, pageIdx, page, label: `${ex.id || `Exhibit ${exIdx + 1}`}${ex.pages.length > 1 ? `, Pg ${pageIdx + 1}` : ""}` });
  };
  if (card.type === "event") {
    const e = (caseData.timeline || []).find(x => x && x.uid === card.key);
    String((e && (e.event || e.description)) || "").replace(/#\[([^\]]+)\]/g, (_, tag) => {
      const t = ExhibitRef.resolve(caseData, tag);
      if (t && t.kind === "exhibit") push(t.index, t.page == null ? 0 : t.page);
      return "";
    });
  }
  const board = CaseBoard.boardOf(caseData);
  board.links.filter(l => l.from === card.id || l.to === card.id).forEach(l => {
    const other = board.cards.find(c => c.id === (l.from === card.id ? l.to : l.from));
    if (!other || other.type !== "exhibit") return;
    const exIdx = exhibits.findIndex(ex => ex.uid === other.key);
    if (exIdx < 0) return;
    (l.pages && l.pages.length ? l.pages : [1]).forEach(p => push(exIdx, p - 1));
  });
  return out;
};

window.caseBoardLinkLabelsHtml = function caseBoardLinkLabelsHtml() {
  const board = CaseBoard.boardOf(caseData);
  const shown = new Set(caseBoardVisibleCards().map(c => c.id));
  // An element's line to its own claim is drawn but needs no label
  const cardById = new Map(board.cards.map(c => [c.id, c]));
  const isPartOf = l => {
    const a = cardById.get(l.from), b = cardById.get(l.to);
    return l.type === "related" && a && b && a.type === "element" && b.type === "count" && board.elements.some(e => e.id === a.key && e.countKey === b.key);
  };
  return board.links.filter(l => shown.has(l.from) && shown.has(l.to) && !isPartOf(l)).map(l => {
    const type = CaseBoard.LINK_TYPES.find(t => t.id === l.type) || CaseBoard.LINK_TYPES[1];
    const selected = caseBoardUI.selectedLink === l.id;
    // The exhibit pages the link cites: a button each run opens the page; a selected link can change them
    const exCard = CaseBoard.pagesCard(caseData, l);
    const pagesBtn = exCard && l.pages && l.pages.length
      ? `<button type="button" class="board-link-pages" data-action="open-pages" title="View ${esc(CaseBoard.pagesText(l.pages))} of the exhibit">${esc(CaseBoard.pagesText(l.pages))}</button>` : "";
    const pagesEdit = selected && exCard && !l.proposed
      ? `<input type="text" class="board-link-pages-input" data-action="link-pages" value="${esc((l.pages || []).join(", "))}" placeholder="pages, e.g. 2-3" aria-label="Exhibit pages this link cites" size="8">` : "";
    return `<div class="board-link-label link-${l.type}${l.proposed ? " is-proposed" : ""}${selected ? " is-selected" : ""}" data-link="${l.id}" title="${esc(l.note || type.help)}">
      <button type="button" class="board-link-name" data-action="select-link">${esc(type.label)}${l.proposed ? " ?" : ""}</button>${selected && !l.proposed ? "" : pagesBtn}
      ${l.proposed ? `<button type="button" class="board-mini" data-action="accept-link" title="Accept the agent's suggestion" aria-label="Accept">✓</button><button type="button" class="board-mini" data-action="remove-link" title="Reject it" aria-label="Reject">✕</button>`
        : selected ? `${pagesEdit}<select class="board-link-type" data-action="link-type" aria-label="Kind of link">${CaseBoard.LINK_TYPES.map(t => `<option value="${t.id}"${t.id === l.type ? " selected" : ""}>${esc(t.label)}</option>`).join("")}</select><button type="button" class="board-mini" data-action="remove-link" aria-label="Delete link">✕</button>` : ""}
    </div>`;
  }).join("");
};

// Draws the links as arrows between card centres, and places their labels halfway
window.caseBoardDrawLinks = function caseBoardDrawLinks() {
  const root = document.getElementById("caseBoard");
  const svg = root && root.querySelector(".board-links");
  if (!svg) return;
  const board = CaseBoard.boardOf(caseData);
  // Every card's box and every label is read once, before anything is written, so a board with hundreds of
  // links doesn't make the browser lay the page out again for each one
  const boxes = new Map();
  let maxX = 0, maxY = 0;
  root.querySelectorAll(".board-card").forEach(el => {
    const b = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
    boxes.set(el.dataset.card, b);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  });
  const labels = new Map();
  root.querySelectorAll(".board-link-label").forEach(el => labels.set(el.dataset.link, el));
  const box = id => caseBoard3DBox(root, id) || boxes.get(id) || null;
  // The point where the line from the centre of `a` towards `p` leaves `a`'s box
  const edge = (a, p) => {
    const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    const dx = p.x - cx, dy = p.y - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    const s = Math.min(Math.abs((a.w / 2) / (dx || 1e-9)), Math.abs((a.h / 2) / (dy || 1e-9)));
    return { x: cx + dx * s, y: cy + dy * s };
  };
  const placed = [];
  const moves = [];
  const paths = board.links.map(l => {
    const a = box(l.from), b = box(l.to);
    if (!a || !b) return "";
    const p1 = edge(a, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const p2 = edge(b, { x: a.x + a.w / 2, y: a.y + a.h / 2 });
    const label = labels.get(l.id);
    // The label sits a little way from the card the link points at, in the gap between cards, rather than at the
    // middle of the line, where a longer link would put it on top of a card in between
    if (label) {
      const len = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
      const d = Math.min(len / 2, 42);
      const at = { x: p2.x + ((p1.x - p2.x) / len) * d, y: p2.y + ((p1.y - p2.y) / len) * d };
      // Labels of links into the same side of a card would sit on top of each other: step each one down
      while (placed.some(q => Math.abs(q.x - at.x) < 90 && Math.abs(q.y - at.y) < 20)) at.y += 22;
      placed.push(at);
      moves.push([label, at]);
    }
    return `<path class="board-link link-${l.type}${l.proposed ? " is-proposed" : ""}" d="M${p1.x},${p1.y} L${p2.x},${p2.y}" marker-end="url(#arrow-${l.type})"/>`;
  }).join("");
  svg.setAttribute("width", maxX + 400);
  svg.setAttribute("height", maxY + 400);
  moves.forEach(([label, at]) => { label.style.left = `${at.x}px`; label.style.top = `${at.y}px`; });
  svg.querySelectorAll("path.board-link, line.board-temp").forEach(p => p.remove());
  svg.insertAdjacentHTML("beforeend", paths);
};

// --- Mouse, touch and keys ------------------------------------------------------------------------

window.caseBoardWire = function caseBoardWire(root) {
  const viewport = root.querySelector(".board-viewport");
  if (!viewport) return;
  const board = CaseBoard.boardOf(caseData);
  const stage = root.querySelector(".board-stage");
  const toStage = ev => {
    const r = viewport.getBoundingClientRect();
    return { x: (ev.clientX - r.left - board.view.x) / board.view.zoom, y: (ev.clientY - r.top - board.view.y) / board.view.zoom };
  };
  const applyView = () => {
    stage.style.transform = `translate(${board.view.x}px, ${board.view.y}px) scale(${board.view.zoom})`;
    const z = root.querySelector(".board-zoom-value");
    if (z) z.textContent = `${Math.round(board.view.zoom * 100)}%`;
    caseBoardDrawMinimap();
    caseBoardPlaceBubbles();
  };
  root.caseBoardApplyView = applyView;

  viewport.addEventListener("wheel", ev => {
    ev.preventDefault();
    const r = viewport.getBoundingClientRect();
    caseBoardZoom(ev.deltaY < 0 ? 1.1 : 1 / 1.1, { x: ev.clientX - r.left, y: ev.clientY - r.top }, true);
    applyView();
  }, { passive: false });

  viewport.addEventListener("click", ev => {
    const action = ev.target.closest("[data-action]");
    if (!action) return;
    const cardEl = ev.target.closest(".board-card");
    const linkEl = ev.target.closest(".board-link-label");
    const card = cardEl && board.cards.find(c => c.id === cardEl.dataset.card);
    const linkId = linkEl && linkEl.dataset.link;
    switch (action.dataset.action) {
      case "remove":
        if (card) { CaseBoard.removeCard(caseData, card.id); if (caseBoardUI.focus === card.id) caseBoardUI.focus = null; caseBoardChanged(); }
        break;
      case "expand":
        CaseBoard.setExpanded(caseData, card.id, !card.expanded);
        caseBoardChanged();
        if (card.expanded) caseBoardMakeRoom(card.id);
        root.querySelector(`.board-card[data-card="${card.id}"] .board-expand`)?.focus();
        break;
      case "open-page": {
        const idx = action.dataset.ex != null ? Number(action.dataset.ex) : CaseDocs.exhibits(caseData).findIndex(ex => ex.uid === card.key);
        if (idx >= 0) openPageViewer("exhibit", idx, Number(action.dataset.page) - 1, action);
        break;
      }
      case "go-card": caseBoardGoToCard(action.dataset.other); break;
      case "open-item": caseBoardOpenItem(card); break;
      case "suggest": caseBoardSuggestConnections(card.id); break;
      case "suggest-stop": caseBoardStopSuggesting(card.id); break;
      case "bubble-close": delete caseBoardUI.bubbles[card.id]; caseBoardRedrawBubble(card.id); break;
      case "focus":
        caseBoardUI.focus = caseBoardUI.focus === card.id ? null : card.id;
        renderCaseBoard();
        break;
      case "add-element": caseBoardEditText("New element", "What must be proven, e.g. \"They breached the lease\"", "", text => { CaseBoard.addElement(caseData, card.key, text); caseBoardChanged(); }); break;
      case "usual-elements": {
        const count = caseData.counts.find(c => c.id === card.key);
        CaseBoard.suggestedElements(count).forEach(text => CaseBoard.addElement(caseData, card.key, text));
        caseBoardChanged();
        break;
      }
      case "edit": {
        const isEl = card.type === "element";
        const list = isEl ? board.elements : board.notes;
        const item = list.find(x => x.id === card.key);
        caseBoardEditText(isEl ? "Edit element" : "Edit note", "", item ? item.text : "", text => {
          if (isEl) CaseBoard.setElementText(caseData, card.key, text); else CaseBoard.setNoteText(caseData, card.key, text);
          caseBoardChanged();
        });
        break;
      }
      case "select-link":
        caseBoardUI.selectedLink = caseBoardUI.selectedLink === linkId ? null : linkId;
        renderCaseBoard();
        break;
      case "accept-link": CaseBoard.acceptLink(caseData, linkId); caseBoardChanged(); break;
      case "open-pages": {
        const link = board.links.find(l => l.id === linkId);
        const card = link && CaseBoard.pagesCard(caseData, link);
        const idx = card ? CaseDocs.exhibits(caseData).findIndex(ex => ex.uid === card.key) : -1;
        if (idx >= 0 && link.pages && link.pages.length) openPageViewer("exhibit", idx, link.pages[0] - 1, ev.target);
        break;
      }
      case "remove-link": CaseBoard.removeLink(caseData, linkId); caseBoardUI.selectedLink = null; caseBoardChanged(); break;
    }
  });
  viewport.addEventListener("dblclick", ev => {
    const cardEl = ev.target.closest(".board-card");
    if (!cardEl || ev.target.closest("button, select, input, textarea, a")) return;
    const id = cardEl.dataset.card;
    CaseBoard.setExpanded(caseData, id, !board.cards.find(c => c.id === id)?.expanded);
    caseBoardChanged();
    if (board.cards.find(c => c.id === id)?.expanded) caseBoardMakeRoom(id);
  });
  viewport.addEventListener("change", ev => {
    if (ev.target.dataset.action === "link-pages") {
      CaseBoard.setLinkPages(caseData, ev.target.closest(".board-link-label").dataset.link, CaseBoard.parsePages(ev.target.value));
      caseBoardChanged();
      return;
    }
    if (ev.target.dataset.action !== "link-type") return;
    const link = board.links.find(l => l.id === ev.target.closest(".board-link-label").dataset.link);
    if (link) { link.type = ev.target.value; caseBoardChanged(); }
  });

  // Dragging: the background pans, a card moves, a card's ● handle draws a link
  viewport.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    const handle = ev.target.closest(".board-connect");
    const cardEl = ev.target.closest(".board-card");
    if (!handle && (ev.target.closest("button, select, input, textarea, .board-link-label"))) return;
    if (!handle && ev.target.closest(".board-card-more")) return;   // an expanded card's text can be selected and copied
    ev.preventDefault();
    const start = { x: ev.clientX, y: ev.clientY };
    let moved = false;
    // In 3D, Shift+drag turns the board (dragging right turns it left, dragging down tips it back)
    if (root.caseBoard3D && ev.shiftKey) {
      const t = caseBoard3DSettings();
      const origin = { rotX: t.rotX, rotY: t.rotY };
      viewport.classList.add("is-panning");
      const move = e => {
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 3) return;
        moved = true;
        t.rotY = origin.rotY - (e.clientX - start.x) * 0.35;
        t.rotX = Math.max(-80, Math.min(80, origin.rotX + (e.clientY - start.y) * 0.35));
        caseBoard3DRefresh();
      };
      const up = () => {
        viewport.classList.remove("is-panning");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (moved) { CaseBoard3D.settingsOf(board); saveCaseState(); } else if (cardEl) cardEl.focus();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    if (handle && cardEl) {
      const from = board.cards.find(c => c.id === cardEl.dataset.card);
      const svg = root.querySelector(".board-links");
      const a = { x: cardEl.offsetLeft + cardEl.offsetWidth / 2, y: cardEl.offsetTop + cardEl.offsetHeight / 2 };
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("class", "board-temp");
      line.setAttribute("x1", a.x); line.setAttribute("y1", a.y); line.setAttribute("x2", a.x); line.setAttribute("y2", a.y);
      svg.appendChild(line);
      const move = e => { const p = toStage(e); line.setAttribute("x2", p.x); line.setAttribute("y2", p.y); };
      const up = e => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        line.remove();
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest(".board-card");
        if (target && target.dataset.card !== from.id) caseBoardChooseLink(from.id, target.dataset.card, e.clientX, e.clientY);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    // In 3D a dragged card moves across in its 3D place; the flat board keeps its own position
    if (cardEl && root.caseBoard3D) {
      const t = caseBoard3DSettings();
      const card = board.cards.find(c => c.id === cardEl.dataset.card);
      const origin = Object.assign({}, t.pos[card.id] || { x: card.x, y: card.y });
      const s = (root.caseBoard3D.get(card.id) || { s: 1 }).s || 1;
      const move = e => {
        const dx = (e.clientX - start.x) / board.view.zoom / s, dy = (e.clientY - start.y) / board.view.zoom / s;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        t.pos[card.id] = { x: Math.round(origin.x + dx), y: Math.round(origin.y + dy) };
        caseBoard3DRefresh();
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (moved) saveCaseState(); else cardEl.focus();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    if (cardEl) {
      const card = board.cards.find(c => c.id === cardEl.dataset.card);
      const origin = { x: card.x, y: card.y };
      const move = e => {
        const dx = (e.clientX - start.x) / board.view.zoom, dy = (e.clientY - start.y) / board.view.zoom;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        card.x = Math.round(origin.x + dx); card.y = Math.round(origin.y + dy);
        cardEl.style.left = `${card.x}px`; cardEl.style.top = `${card.y}px`;
        caseBoardDrawLinks();
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (moved) saveCaseState(); else cardEl.focus();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      return;
    }
    const origin = { x: board.view.x, y: board.view.y };
    viewport.classList.add("is-panning");
    const move = e => { board.view.x = origin.x + e.clientX - start.x; board.view.y = origin.y + e.clientY - start.y; applyView(); };
    const up = () => {
      viewport.classList.remove("is-panning");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      saveCaseState();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });

  // Arrow keys move the focused card; Enter on a card focuses it
  viewport.addEventListener("keydown", ev => {
    const cardEl = ev.target.classList && ev.target.classList.contains("board-card") ? ev.target : null;
    if (!cardEl) return;
    const card = board.cards.find(c => c.id === cardEl.dataset.card);
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      CaseBoard.setExpanded(caseData, card.id, !card.expanded);
      caseBoardChanged();
      if (card.expanded) caseBoardMakeRoom(card.id);
      root.querySelector(`.board-card[data-card="${card.id}"]`)?.focus();
      return;
    }
    if (root.caseBoard3D) {
      const turn = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[ev.key];
      if (turn) { ev.preventDefault(); caseBoard3DTurn(...turn); saveCaseState(); }
      return;
    }
    const step = ev.shiftKey ? 50 : 10;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
    if (d) {
      ev.preventDefault();
      CaseBoard.moveCard(caseData, card.id, card.x + d[0], card.y + d[1]);
      cardEl.style.left = `${card.x}px`; cardEl.style.top = `${card.y}px`;
      caseBoardDrawLinks();
      saveCaseState();
    }
  });
};

// After a change to the board: save, redraw, and refresh the rest of the app
window.caseBoardChanged = function caseBoardChanged() {
  saveCaseState();
  renderCaseBoard();
};

// The menu of link kinds shown where a drag ended
window.caseBoardChooseLink = function caseBoardChooseLink(fromId, toId, clientX, clientY) {
  document.querySelector(".board-link-menu")?.remove();
  const menu = document.createElement("div");
  menu.className = "board-link-menu";
  menu.setAttribute("role", "menu");
  menu.style.left = `${clientX}px`;
  menu.style.top = `${clientY}px`;
  menu.innerHTML = `<div class="board-link-menu-title">How are they connected?</div>${CaseBoard.LINK_TYPES.map(t =>
    `<button type="button" role="menuitem" class="board-link-menu-item link-${t.id}" data-type="${t.id}"><strong>${esc(t.label)}</strong> <span class="muted">${esc(t.help)}</span></button>`).join("")}
    <button type="button" role="menuitem" class="board-link-menu-item" data-type="">Cancel</button>`;
  document.body.appendChild(menu);
  const close = () => { menu.remove(); document.removeEventListener("keydown", onKey, true); };
  const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true);
  menu.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-type]");
    if (!btn) return;
    if (btn.dataset.type) {
      CaseBoard.connect(caseData, fromId, toId, btn.dataset.type);
      caseBoardChanged();
    }
    close();
  });
  menu.querySelector("button")?.focus();
};

window.caseBoardEditText = async function caseBoardEditText(title, placeholder, value, done) {
  const box = document.createElement("div");
  box.innerHTML = `<textarea class="field-input board-edit-text" rows="3" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
  const choice = await openDialog({ title, content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Save", value: "save", variant: "primary" }] });
  const text = box.querySelector("textarea").value.trim();
  if (choice === "save" && text) done(text);
};

window.caseBoardZoom = function caseBoardZoom(factor, around, quiet) {
  const board = CaseBoard.boardOf(caseData);
  const viewport = document.querySelector("#caseBoard .board-viewport");
  const r = viewport ? viewport.getBoundingClientRect() : { width: 800, height: 600 };
  const p = around || { x: r.width / 2, y: r.height / 2 };
  const zoom = Math.min(2.5, Math.max(0.2, board.view.zoom * factor));
  board.view.x = p.x - (p.x - board.view.x) * (zoom / board.view.zoom);
  board.view.y = p.y - (p.y - board.view.y) * (zoom / board.view.zoom);
  board.view.zoom = zoom;
  if (!quiet) renderCaseBoard();
};

window.caseBoardFit = function caseBoardFit() {
  const board = CaseBoard.boardOf(caseData);
  const viewport = document.querySelector("#caseBoard .board-viewport");
  const cards = caseBoardVisibleCards();
  if (!viewport || !cards.length) return;
  const size = c => { const el = viewport.querySelector(`.board-card[data-card="${c.id}"]`); return el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: 240, h: 140 }; };
  // In 3D the cards are where they show after turning
  const root = document.getElementById("caseBoard");
  const boxes = cards.map(c => caseBoard3DBox(root, c.id) || Object.assign({ x: c.x, y: c.y }, size(c)));
  const minX = Math.min(...boxes.map(b => b.x)), minY = Math.min(...boxes.map(b => b.y));
  const maxX = Math.max(...boxes.map(b => b.x + b.w)), maxY = Math.max(...boxes.map(b => b.y + b.h));
  const r = viewport.getBoundingClientRect();
  const zoom = Math.min(1.5, Math.max(0.2, Math.min((r.width - 40) / (maxX - minX), (r.height - 40) / (maxY - minY))));
  board.view = { zoom, x: 20 - minX * zoom, y: 20 - minY * zoom };
  renderCaseBoard();
};

// Arranges the board with the cards' real sizes, moving them to their new places in a short animation, and says
// how many lines still cross
window.caseBoardArrange = async function caseBoardArrange(mode, { quiet = false } = {}) {
  if (!mode) return null;
  const root = document.getElementById("caseBoard");
  const sizes = {};
  root?.querySelectorAll(".board-card").forEach(el => { sizes[el.dataset.card] = { w: el.offsetWidth, h: el.offsetHeight }; });
  // Worked out in the background (a big board takes a few seconds), with a progress bar across the board
  const input = Object.assign(CaseBoard.layoutInput(caseData, sizes), { mode });
  const out = await caseBoardJob("arrange", input, mode === "best" ? "Finding the cleanest arrangement" : "Arranging the board");
  if (!out) return null;   // cancelled
  CaseBoard.applyLayout(caseData, out.positions);
  // In 3D the new arrangement replaces any 3D spread, and cards jump straight to it
  const three = CaseBoard3D.settingsOf(CaseBoard.boardOf(caseData));
  if (three.on) three.pos = {};
  saveCaseState();
  const stage = root?.querySelector(".board-stage");
  const reduced = (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) || three.on;
  if (stage && !reduced) {
    stage.classList.add("is-arranging");
    CaseBoard.boardOf(caseData).cards.forEach(c => {
      const el = root.querySelector(`.board-card[data-card="${c.id}"]`);
      if (el) { el.style.left = `${c.x}px`; el.style.top = `${c.y}px`; }
    });
    await new Promise(r => setTimeout(r, 420));
    stage.classList.remove("is-arranging");
    caseBoardFit();
  } else if (root && !root.hidden) {
    renderCaseBoard();
    caseBoardFit();
  }
  if (!quiet) {
    const name = (CaseBoardLayout.LAYOUTS.find(l => l.id === out.layout) || {}).label || out.layout;
    const lines = out.crossings ? `${out.crossings} crossing line${out.crossings === 1 ? "" : "s"}` : "no crossing lines";
    const behind = out.throughCards ? `, ${out.throughCards} running behind a card` : "";
    notify(`Arranged${mode === "best" ? ` (${name} came out cleanest)` : ` ${name.toLowerCase()}`}: ${lines}${behind}.`, "info");
  }
  return out;
};

window.caseBoardExpandAll = function caseBoardExpandAll(on) {
  const shown = new Set(caseBoardVisibleCards().map(c => c.id));
  CaseBoard.boardOf(caseData).cards.filter(c => shown.has(c.id)).forEach(c => CaseBoard.setExpanded(caseData, c.id, on));
  caseBoardChanged();
  caseBoardArrange("best", { quiet: true });   // the cards changed size: lay them out again so none overlap
};

// An expanded card grows over its neighbours: push the cards it now covers down (and the ones those then cover)
window.caseBoardMakeRoom = function caseBoardMakeRoom(cardId) {
  const root = document.getElementById("caseBoard");
  const board = CaseBoard.boardOf(caseData);
  if (!root) return;
  const GAP = 24;
  const boxOf = c => { const el = root.querySelector(`.board-card[data-card="${c.id}"]`); return el ? { c, el, x: c.x, y: c.y, w: el.offsetWidth, h: el.offsetHeight } : null; };
  const boxes = board.cards.map(boxOf).filter(Boolean);
  const hit = (a, b) => a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
  const queue = boxes.filter(b => b.c.id === cardId);
  const fixed = new Set([cardId]);
  let moved = 0;
  while (queue.length && moved < 400) {
    const a = queue.shift();
    boxes.filter(b => !fixed.has(b.c.id) && b.y + b.h / 2 >= a.y && hit(a, b)).forEach(b => {
      b.y = b.c.y = a.y + a.h + GAP;
      b.el.style.top = `${b.y}px`;
      fixed.add(b.c.id);
      queue.push(b);
      moved++;
    });
  }
  if (moved) { caseBoardDrawLinks(); saveCaseState(); }
};

// Pans to a card (showing it if a filter or focus hides it), focuses it and flashes it
window.caseBoardGoToCard = function caseBoardGoToCard(cardId) {
  const board = CaseBoard.boardOf(caseData);
  const card = board.cards.find(c => c.id === cardId);
  if (!card) return;
  if (!caseBoardVisibleCards().some(c => c.id === cardId)) {
    caseBoardUI.hidden = caseBoardUI.hidden.filter(t => t !== card.type);
    if (caseBoardUI.focus) caseBoardUI.focus = cardId;
  }
  const viewport = document.querySelector("#caseBoard .board-viewport");
  if (viewport) {
    const r = viewport.getBoundingClientRect();
    board.view.zoom = Math.max(board.view.zoom, 0.9);   // close enough to read
    board.view.x = r.width / 2 - (card.x + 115) * board.view.zoom;
    board.view.y = r.height / 3 - card.y * board.view.zoom;
  }
  renderCaseBoard();
  const el = document.querySelector(`#caseBoard .board-card[data-card="${cardId}"]`);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.classList.remove("is-flash");
  void el.offsetWidth;
  el.classList.add("is-flash");
  setTimeout(() => el.classList.remove("is-flash"), 1600);
};

// Closes the board and shows the card's item where it lives in the case
window.caseBoardOpenItem = function caseBoardOpenItem(card) {
  if (card.type === "event") {
    const i = (caseData.timeline || []).findIndex(e => e && e.uid === card.key);
    if (i >= 0) { if (CASE_WINDOW) return caseWindowGoTo({ kind: "event", index: i }); closeCaseBoard(); goToTimelineEvent(i); }
  } else if (card.type === "exhibit") {
    const ex = CaseDocs.exhibits(caseData).find(x => x.uid === card.key);
    if (ex) { if (CASE_WINDOW) return caseWindowGoTo({ kind: "exhibit", id: ex.id }); closeCaseBoard(); goToExhibitRef(ex.id); }
  } else if (card.type === "person") {
    if (CASE_WINDOW) return caseWindowGoTo({ kind: "person" });
    closeCaseBoard();
    openPeople();
  }
};

window.caseBoardToggleType = function caseBoardToggleType(type, shown) {
  caseBoardUI.hidden = caseBoardUI.hidden.filter(t => t !== type);
  if (!shown) caseBoardUI.hidden.push(type);
  renderCaseBoard();
};

window.caseBoardAddNote = function caseBoardAddNote() {
  caseBoardEditText("New note", "A theory, a question, something to find…", "", text => {
    const board = CaseBoard.boardOf(caseData);
    CaseBoard.addNote(caseData, text, { x: (60 - board.view.x) / board.view.zoom, y: (60 - board.view.y) / board.view.zoom });
    caseBoardChanged();
  });
};

// Every claim on the board with the usual elements for it, laid out by claim
window.caseBoardStart = function caseBoardStart() {
  if (!(caseData.counts || []).length) {
    notify("Add the case's counts first (Counts section), or add facts and exhibits with Add to board.", "info");
    caseBoardUI.palette = true;
    renderCaseBoard();
    return;
  }
  const board = CaseBoard.boardOf(caseData);
  caseData.counts.forEach(count => {
    if (!count.id) return;
    CaseBoard.addCard(caseData, "count", count.id);
    if (!board.elements.some(e => e.countKey === count.id)) CaseBoard.suggestedElements(count).forEach(t => CaseBoard.addElement(caseData, count.id, t));
  });
  renderCaseBoard();                 // drawn first, so the arrangement knows each card's real size
  caseBoardArrange("best", { quiet: true });
};

// --- Adding items ----------------------------------------------------------------------------------

window.caseBoardPaletteHtml = function caseBoardPaletteHtml() {
  const board = CaseBoard.boardOf(caseData);
  const onBoard = new Set(board.cards.map(c => `${c.type}:${c.key}`));
  const q = caseBoardUI.query.toLowerCase();
  const items = CaseBoard.catalog(caseData).filter(i => !onBoard.has(`${i.type}:${i.key}`) && i.type !== "element" && i.type !== "note")
    .filter(i => !q || `${i.label} ${i.title}`.toLowerCase().includes(q));
  const groups = Object.entries(CaseBoard.CARD_TYPES).map(([type, t]) => ({ type, t, items: items.filter(i => i.type === type) })).filter(g => g.items.length);
  return `<aside class="board-palette" aria-label="Add to board">
    <input type="search" class="field-input" placeholder="Find a claim, fact, exhibit…" value="${esc(caseBoardUI.query)}" oninput="caseBoardUI.query=this.value; renderCaseBoard(); document.querySelector('.board-palette input').focus(); document.querySelector('.board-palette input').setSelectionRange(this.value.length, this.value.length)">
    ${groups.length ? groups.map(g => `
      <div class="board-palette-group">
        <div class="board-palette-head"><span>${esc(g.t.plural)} (${g.items.length})</span>
          <button type="button" class="btn btn-small" onclick="caseBoardAddAll('${g.type}')">Add all</button></div>
        ${g.items.map(i => `<button type="button" class="board-palette-item" onclick="caseBoardAdd('${g.type}', '${esc(i.key)}')" title="${esc(i.title)}"><strong>${esc(i.label)}</strong> ${esc(i.title)}</button>`).join("")}
      </div>`).join("") : `<p class="muted">${q ? "Nothing matches." : "Everything is on the board."}</p>`}
  </aside>`;
};

window.caseBoardAdd = function caseBoardAdd(type, key) {
  const board = CaseBoard.boardOf(caseData);
  const viewport = document.querySelector("#caseBoard .board-viewport");
  const r = viewport ? viewport.getBoundingClientRect() : { width: 600, height: 400 };
  const jitter = (board.cards.length % 6) * 24;
  CaseBoard.addCard(caseData, type, key, { x: (r.width / 2 - 115 - board.view.x) / board.view.zoom + jitter, y: (r.height / 2 - 60 - board.view.y) / board.view.zoom + jitter });
  caseBoardChanged();
};

window.caseBoardAddAll = function caseBoardAddAll(type) {
  const board = CaseBoard.boardOf(caseData);
  const onBoard = new Set(board.cards.map(c => `${c.type}:${c.key}`));
  CaseBoard.catalog(caseData).filter(i => i.type === type && !onBoard.has(`${i.type}:${i.key}`)).forEach(i => CaseBoard.addCard(caseData, i.type, i.key));
  saveCaseState();
  renderCaseBoard();
  caseBoardArrange(type === "event" && !CaseBoard.boardOf(caseData).links.length ? "timeline" : "best", { quiet: true });
};

// --- Proof chart -----------------------------------------------------------------------------------

window.proofChartHtml = function proofChartHtml() {
  const chart = CaseBoard.proofChart(caseData);
  if (!chart.length) return `<p class="muted board-chart-empty">The case has no counts yet. Add them in the Counts section, then their elements on the board.</p>`;
  const list = items => (items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : `<span class="muted">—</span>`);
  const totals = chart.reduce((t, c) => { c.elements.forEach(e => { t[e.status] = (t[e.status] || 0) + 1; }); return t; }, {});
  return `
    <p class="board-chart-summary">${Object.entries(CaseBoard.STATUSES).map(([k, s]) => `<span class="board-badge status-${k}">${esc(s.label)}: ${totals[k] || 0}</span>`).join(" ")}</p>
    ${chart.map(c => `
      <section class="board-chart-count">
        <h3>${esc(c.label)}: ${esc(c.title)} ${c.gaps ? `<span class="board-badge status-none">${c.gaps} to shore up</span>` : c.elements.length ? `<span class="board-badge status-admitted">Every element proven</span>` : ""}</h3>
        ${c.elements.length ? `<table class="board-chart-table">
          <thead><tr><th scope="col">Element</th><th scope="col">Status</th><th scope="col">Admissions</th><th scope="col">Exhibits</th><th scope="col">Facts</th><th scope="col">Discovery</th><th scope="col">Against</th><th scope="col">Next step</th></tr></thead>
          <tbody>${c.elements.map(e => `<tr class="status-${e.status}">
            <th scope="row">${esc(e.text)}</th>
            <td><span class="board-badge status-${e.status}">${esc(CaseBoard.STATUSES[e.status].label)}</span></td>
            <td>${list(e.admissions)}</td><td>${list(e.exhibits)}</td><td>${list(e.facts)}</td><td>${list(e.discovery)}${(e.asked || []).length ? `<p class="board-asked muted">Asked, waiting:</p>${list(e.asked)}` : ""}</td><td>${list(e.against)}</td>
            <td>${esc(CaseBoard.gapAdvice(e)) || `<span class="muted">—</span>`}</td></tr>`).join("")}</tbody>
        </table>` : `<p class="muted">No elements yet. On the board, use <strong>Element</strong> or <strong>Usual elements</strong> on this claim's card.</p>`}
      </section>`).join("")}`;
};

window.printProofChart = function printProofChart() {
  document.body.classList.add("printing-proof-chart");
  const done = () => { document.body.classList.remove("printing-proof-chart"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
};

// The agent builds the board in Agent mode while the board stays open beside the chat, so the cards and links
// appear as it works. What it links firmly is accepted; judgment calls come as dashed suggestions to review.
window.CASE_BOARD_AGENT_PROMPT = "Build out the case board: give every claim its elements, then connect the facts, admissions, exhibits and discovery that prove each element or cut against it. Make the links the evidence clearly shows, suggest the judgment calls, add notes for open questions, arrange it with the fewest crossing lines, and tell me where the gaps are.";

window.caseBoardAskAgent = function caseBoardAskAgent() {
  if (window.caseChatRun) { notify("The agent is already working. Wait for it to finish, or stop it in the chat.", "info"); return; }
  openChatWidget();
  setChatMode("agent");
  sendQuickChatMessage(CASE_BOARD_AGENT_PROMPT);
};

// --- Finding your way on a big board (issue #172) ---------------------------------------------------

// Search: matching cards stay bright and the rest dim; Enter pans to the next match
window.caseBoardSearch = function caseBoardSearch(query) {
  caseBoardUI.query = String(query || "");
  caseBoardUI.match = -1;
  caseBoardApplySearch();
};

window.caseBoardApplySearch = function caseBoardApplySearch() {
  const root = document.getElementById("caseBoard");
  if (!root) return [];
  const ids = caseBoardUI.query.trim() ? CaseBoard.searchCards(caseData, caseBoardUI.query) : null;
  const hit = new Set(ids || []);
  root.querySelector(".board-stage")?.classList.toggle("is-searching", Boolean(ids));
  root.querySelectorAll(".board-card").forEach(el => el.classList.toggle("is-match", hit.has(el.dataset.card)));
  const count = root.querySelector(".board-search-count");
  if (count) {
    const shown = new Set(caseBoardVisibleCards().map(c => c.id));
    const hidden = (ids || []).filter(id => !shown.has(id)).length;
    count.textContent = ids ? `${ids.length} match${ids.length === 1 ? "" : "es"}${hidden ? ` (${hidden} hidden by a filter or focus)` : ""}` : "";
  }
  caseBoardDrawMinimap();
  return ids || [];
};

window.caseBoardNextMatch = function caseBoardNextMatch(step = 1) {
  const ids = CaseBoard.searchCards(caseData, caseBoardUI.query);
  if (!ids.length) return;
  caseBoardUI.match = (caseBoardUI.match + step + ids.length) % ids.length;
  caseBoardGoToCard(ids[caseBoardUI.match]);
  document.getElementById("boardSearch")?.focus();
};

// Saved views
window.caseBoardViewAction = async function caseBoardViewAction(value) {
  if (!value) return;
  const [action, id] = value.split(":");
  if (action === "save") {
    const box = document.createElement("div");
    box.innerHTML = `<label class="field-label" for="boardViewName">Name</label>
      <input id="boardViewName" class="field-input" placeholder="For example “Count I proof” or “Opening”">
      <p class="muted">Keeps which cards show, the focus, the search, and where you're zoomed in.</p>`;
    const input = box.querySelector("input");
    input.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); input.closest("dialog")?.querySelector('[data-value="save"], .btn-primary')?.click(); } });
    const choice = await openDialog({ title: "Save this view", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Save", value: "save", variant: "primary" }] });
    const name = input.value.trim();
    if (choice !== "save" || !name) return;
    const v = CaseBoard.saveView(caseData, name, caseBoardUI);
    saveCaseState();
    renderCaseBoard();
    notify(`Saved the view “${v.name}”.`, "success");
  } else if (action === "open") {
    const state = CaseBoard.applyView(caseData, id);
    if (!state) return;
    Object.assign(caseBoardUI, state, { match: -1 });
    saveCaseState();
    renderCaseBoard();
  } else if (action === "delete") {
    CaseBoard.removeView(caseData, id);
    saveCaseState();
    renderCaseBoard();
  }
};

// The minimap: every shown card as a block, the visible part of the board as a frame. Click or drag to pan.
function caseBoardBounds() {
  const root = document.getElementById("caseBoard");
  const boxes = [];
  root?.querySelectorAll(".board-card").forEach(el => boxes.push({ id: el.dataset.card, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, el }));
  if (!boxes.length) return null;
  const pad = 40;
  const minX = Math.min(...boxes.map(b => b.x)) - pad, minY = Math.min(...boxes.map(b => b.y)) - pad;
  const maxX = Math.max(...boxes.map(b => b.x + b.w)) + pad, maxY = Math.max(...boxes.map(b => b.y + b.h)) + pad;
  return { boxes, minX, minY, w: maxX - minX, h: maxY - minY };
}

window.caseBoardDrawMinimap = function caseBoardDrawMinimap() {
  const root = document.getElementById("caseBoard");
  const map = root && root.querySelector(".board-minimap");
  const viewport = root && root.querySelector(".board-viewport");
  if (!map || !viewport) return;
  const b = caseBoardBounds();
  if (!b) { map.hidden = true; return; }
  map.hidden = false;
  const board = CaseBoard.boardOf(caseData);
  const r = viewport.getBoundingClientRect();
  // The frame covers what's on screen, and the board may be panned well outside the cards: include both
  const view = { x: -board.view.x / board.view.zoom, y: -board.view.y / board.view.zoom, w: r.width / board.view.zoom, h: r.height / board.view.zoom };
  const minX = Math.min(b.minX, view.x), minY = Math.min(b.minY, view.y);
  const w = Math.max(b.minX + b.w, view.x + view.w) - minX, h = Math.max(b.minY + b.h, view.y + view.h) - minY;
  const searching = caseBoardUI.query.trim() !== "";
  const svg = map.querySelector("svg");
  svg.setAttribute("viewBox", `${minX} ${minY} ${w} ${h}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.innerHTML = b.boxes.map(x => {
    const cls = `mm-card type-${x.el.className.match(/type-(\w+)/)?.[1] || ""}${searching && x.el.classList.contains("is-match") ? " is-match" : ""}`;
    return `<rect class="${cls}" x="${x.x}" y="${x.y}" width="${x.w}" height="${x.h}" rx="6"/>`;
  }).join("") + `<rect class="mm-view" x="${view.x}" y="${view.y}" width="${view.w}" height="${view.h}" vector-effect="non-scaling-stroke"/>`;
  map.dataset.box = JSON.stringify({ minX, minY, w, h });
  if (!map.wired) {
    map.wired = true;
    const panTo = ev => {
      const box = JSON.parse(map.dataset.box || "null");
      const svgRect = map.querySelector("svg").getBoundingClientRect();
      if (!box || !svgRect.width) return;
      // preserveAspectRatio meet: the drawing is centred in the svg at one scale
      const scale = Math.min(svgRect.width / box.w, svgRect.height / box.h);
      const ox = svgRect.left + (svgRect.width - box.w * scale) / 2, oy = svgRect.top + (svgRect.height - box.h * scale) / 2;
      const x = box.minX + (ev.clientX - ox) / scale, y = box.minY + (ev.clientY - oy) / scale;
      const vb = CaseBoard.boardOf(caseData).view;
      const vr = document.querySelector("#caseBoard .board-viewport").getBoundingClientRect();
      vb.x = vr.width / 2 - x * vb.zoom;
      vb.y = vr.height / 2 - y * vb.zoom;
      document.getElementById("caseBoard").caseBoardApplyView?.();
    };
    map.addEventListener("pointerdown", ev => {
      ev.preventDefault();
      ev.stopPropagation();
      map.setPointerCapture?.(ev.pointerId);
      panTo(ev);
      const move = e => panTo(e);
      const up = () => { map.removeEventListener("pointermove", move); map.removeEventListener("pointerup", up); saveCaseState(); };
      map.addEventListener("pointermove", move);
      map.addEventListener("pointerup", up);
    });
  }
};
