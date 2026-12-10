// Function Module: the case board's 3D view. Cards keep their place across the board; depth comes from the chosen
// axis (kind, date or connections), and the board can be turned so crossing lines pass in front of or behind each
// other. Shift+drag to turn, drag to pan or move a card, scroll to zoom. The math is in case-board-3d.js.

window.caseBoard3DSettings = function caseBoard3DSettings() {
  return CaseBoard3D.settingsOf(CaseBoard.boardOf(caseData));
};

// When a card happened, for the "By date" axis: a fact's date, or the date a photo was taken
window.caseBoard3DDateOf = function caseBoard3DDateOf(card) {
  if (card.type === "event") {
    const e = (caseData.timeline || []).find(x => x && x.uid === card.key);
    return e ? Date.parse(e.date) : NaN;
  }
  if (card.type === "exhibit") {
    const ex = CaseDocs.exhibits(caseData).find(x => x.uid === card.key);
    const rec = (Array.isArray(ex && ex.metadata) ? ex.metadata : []).find(m => m && m.fields && m.fields.dateTaken);
    return rec ? Date.parse(rec.fields.dateTaken) : NaN;
  }
  return NaN;
};

// The links as plain data (to send to the worker)
window.caseBoard3DLinks = function caseBoard3DLinks() {
  return CaseBoard.boardOf(caseData).links.map(l => ({ from: l.from, to: l.to }));
};

// The cards as 3D points, with their real sizes
window.caseBoard3DPoints = function caseBoard3DPoints(root) {
  const board = CaseBoard.boardOf(caseData);
  const t = caseBoard3DSettings();
  const cards = caseBoardVisibleCards();
  const sizes = {};
  root.querySelectorAll(".board-card").forEach(el => { sizes[el.dataset.card] = { w: el.offsetWidth, h: el.offsetHeight }; });
  const z = CaseBoard3D.depths(cards, board.links, t.axis, { dateOf: caseBoard3DDateOf });
  return CaseBoard3D.points(cards, sizes, z, t.pos);
};

// Places every card where it shows in 3D (or back on the flat board when 3D is off)
window.caseBoard3DApply = function caseBoard3DApply(root) {
  root = root || document.getElementById("caseBoard");
  if (!root) return;
  const t = caseBoard3DSettings();
  const els = [...root.querySelectorAll(".board-card")];
  root.classList.toggle("is-3d", t.on);
  if (!t.on) {
    root.caseBoard3D = null;
    els.forEach(el => { el.style.transform = ""; el.style.zIndex = ""; el.style.removeProperty("--depth-fade"); });
    return;
  }
  const proj = CaseBoard3D.projectAll(caseBoard3DPoints(root), t);
  root.caseBoard3D = proj;
  const depths = [...proj.values()].map(p => p.depth);
  const lo = Math.min(...depths), hi = Math.max(...depths);
  els.forEach(el => {
    const p = proj.get(el.dataset.card);
    if (!p) return;
    const cx = el.offsetLeft + el.offsetWidth / 2, cy = el.offsetTop + el.offsetHeight / 2;
    el.style.transform = `translate(${(p.x - cx).toFixed(1)}px, ${(p.y - cy).toFixed(1)}px) scale(${p.s.toFixed(3)})`;
    el.style.zIndex = String(2000 - Math.round(((p.depth - lo) / ((hi - lo) || 1)) * 1000));
    el.style.setProperty("--depth-fade", (1 - 0.45 * ((p.depth - lo) / ((hi - lo) || 1))).toFixed(2));
  });
  const n = CaseBoard3D.crossings(proj, CaseBoard.boardOf(caseData).links);
  const out = root.querySelector(".board-3d-crossings");
  if (out) out.textContent = n === 1 ? "1 line crosses" : `${n} lines cross`;
};

// Where a card shows on screen in 3D, as a box in board pixels (null when 3D is off)
window.caseBoard3DBox = function caseBoard3DBox(root, id) {
  const p = root && root.caseBoard3D && root.caseBoard3D.get(id);
  return p ? { x: p.x - (p.w * p.s) / 2, y: p.y - (p.h * p.s) / 2, w: p.w * p.s, h: p.h * p.s } : null;
};

// Redraws after a turn without rebuilding the board
window.caseBoard3DRefresh = function caseBoard3DRefresh() {
  const root = document.getElementById("caseBoard");
  if (!root) return;
  caseBoard3DApply(root);
  caseBoardDrawLinks();
  const t = caseBoard3DSettings();
  const angle = root.querySelector(".board-3d-angle");
  if (angle) angle.textContent = `turned ${Math.round(t.rotY)}°, tipped ${Math.round(t.rotX)}°`;
};

window.caseBoard3DTurn = function caseBoard3DTurn(dYaw, dPitch) {
  const t = caseBoard3DSettings();
  t.rotY += dYaw;
  t.rotX = Math.max(-80, Math.min(80, t.rotX + dPitch));
  CaseBoard3D.settingsOf(CaseBoard.boardOf(caseData));
  caseBoard3DRefresh();
};

window.caseBoard3DToggle = function caseBoard3DToggle() {
  const t = caseBoard3DSettings();
  t.on = !t.on;
  saveCaseState();
  renderCaseBoard();
  caseBoardFit();
};

window.caseBoard3DSet = function caseBoard3DSet(changes) {
  Object.assign(caseBoard3DSettings(), changes);
  CaseBoard3D.settingsOf(CaseBoard.boardOf(caseData));
  saveCaseState();
  renderCaseBoard();
};

window.caseBoard3DView = function caseBoard3DView(which) {
  const angles = { front: [0, 0], top: [-75, 0], side: [0, 75], default: [CaseBoard3D.DEFAULT.rotX, CaseBoard3D.DEFAULT.rotY] };
  const a = angles[which];
  if (!a) return;
  caseBoard3DSet({ rotX: a[0], rotY: a[1] });
};

// Turns the board to the angle where the fewest lines cross
window.caseBoard3DBestAngle = async function caseBoard3DBestAngle({ quiet = false } = {}) {
  const root = document.getElementById("caseBoard");
  if (!root) return null;
  const best = await caseBoardJob("bestAngle", { pts: caseBoard3DPoints(root), links: caseBoard3DLinks() }, "Finding the best angle");
  if (!best) return null;
  caseBoard3DSet({ rotX: best.rotX, rotY: best.rotY });
  if (!quiet) notify(best.crossings ? `Turned to the angle with the fewest crossings: ${best.crossings} left.` : "Turned to an angle where no lines cross.", "success");
  return best;
};

// Spreads cards apart across the board with each card's depth kept, then finds the best angle. The flat board
// keeps its own arrangement.
window.caseBoard3DSpread = async function caseBoard3DSpread() {
  const root = document.getElementById("caseBoard");
  if (!root) return null;
  const links = caseBoard3DLinks();
  const before = root.caseBoard3D ? CaseBoard3D.crossings(root.caseBoard3D, links) : null;
  const out = await caseBoardJob("spread3d", { pts: caseBoard3DPoints(root), links }, "Spreading the board out in 3D");
  if (!out) return null;
  const t = caseBoard3DSettings();
  t.pos = Object.assign({}, t.pos, out.pos);
  const best = out.best;
  caseBoard3DSet({ rotX: best.rotX, rotY: best.rotY });
  caseBoardFit();
  notify(`Spread out in 3D: ${best.crossings} ${best.crossings === 1 ? "line crosses" : "lines cross"}${before != null ? ` (was ${before})` : ""}. The flat board is unchanged.`, "success");
  return { before, after: best.crossings };
};

// Back to the flat board's positions and the starting angle
window.caseBoard3DReset = function caseBoard3DReset() {
  caseBoard3DSet({ pos: {}, rotX: CaseBoard3D.DEFAULT.rotX, rotY: CaseBoard3D.DEFAULT.rotY });
  caseBoardFit();
};

window.caseBoard3DBarHtml = function caseBoard3DBarHtml() {
  const t = caseBoard3DSettings();
  if (!t.on) return "";
  return `<div class="board-3d-bar" aria-label="3D view">
    <label class="board-inline">Depth
      <select class="field-input" onchange="caseBoard3DSet({ axis: this.value })" aria-label="What sets each card's depth">
        ${CaseBoard3D.AXES.map(a => `<option value="${a.id}" title="${esc(a.help)}"${a.id === t.axis ? " selected" : ""}>${esc(a.label)}</option>`).join("")}
      </select>
    </label>
    <button type="button" class="btn" onclick="caseBoard3DBestAngle()" title="Turn the board to where the fewest lines cross">Best angle</button>
    <button type="button" class="btn" onclick="caseBoard3DSpread()" title="Move cards apart across the board, keeping their depth, so connected cards sit close and lines stop crossing. The flat board keeps its own arrangement.">Spread in 3D</button>
    <span class="board-3d-turn" role="group" aria-label="Turn">
      <button type="button" class="btn btn-icon" onclick="caseBoard3DTurn(-15, 0)" aria-label="Turn left">⟲</button>
      <button type="button" class="btn btn-icon" onclick="caseBoard3DTurn(15, 0)" aria-label="Turn right">⟳</button>
      <button type="button" class="btn btn-icon" onclick="caseBoard3DTurn(0, 15)" aria-label="Tip back">↑</button>
      <button type="button" class="btn btn-icon" onclick="caseBoard3DTurn(0, -15)" aria-label="Tip forward">↓</button>
    </span>
    <label class="board-inline">Look from
      <select class="field-input" onchange="caseBoard3DView(this.value); this.value=''" aria-label="Look from">
        <option value="">…</option><option value="default">Default</option><option value="front">Front</option><option value="top">Top</option><option value="side">Side</option>
      </select>
    </label>
    <button type="button" class="btn" onclick="caseBoard3DReset()">Reset</button>
    <span class="muted board-3d-hint">Shift+drag to turn · drag to pan or move a card · <span class="board-3d-angle">turned ${Math.round(t.rotY)}°, tipped ${Math.round(t.rotX)}°</span> · <span class="board-3d-crossings" aria-live="polite"></span></span>
  </div>`;
};
