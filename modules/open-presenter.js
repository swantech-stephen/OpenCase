// Function Module: openPresenter — presentation mode's controls (issue #220). Opens the audience screen (a second
// window for the projector or courtroom system), calls up exhibit pages by trial number, zooms, highlights, calls
// out a passage, shows two documents side by side, and keeps the witness checklist and the exhibit log.

/** One pane's screen content from an exhibit and page */
window.presenterPane = function presenterPane(index, page) {
  const ex = CaseDocs.exhibits(caseData)[index];
  if (!ex) return null;
  const pages = Array.isArray(ex.pages) && ex.pages.length ? ex.pages : [{ rawText: ex.rawText || "" }];
  const p = Math.min(Math.max(0, page), pages.length - 1);
  const pg = pages[p] || {};
  const trialLabel = TrialExhibits.labelOf(caseData, ex);
  return {
    index, page: p, pages: pages.length, key: ProductionExport.keyOf(ex),
    label: `${trialLabel || ex.id}${pages.length > 1 ? `, page ${p + 1}` : ""}`,
    caption: trialLabel ? ex.id : "",
    image: typeof pg.imageBase64 === "string" && pg.imageBase64.startsWith("data:image/") ? pg.imageBase64 : "",
    text: String(pg.rawText || pg.textExtract || pg.extractedText || ""),
    zoom: null, highlights: [], callout: null
  };
};

/** What the audience sees */
window.presenterScreenState = function presenterScreenState() {
  const s = presenterState;
  return { blank: s.blank, panes: (s.split ? s.panes : [s.panes[0]]).filter(Boolean) };
};

window.presenterSend = function presenterSend() {
  presenterChannel?.postMessage({ type: "state", state: presenterScreenState() });
  const preview = document.querySelector(".presenter-preview");
  if (preview) renderPresentPanes(preview, { ...presenterScreenState(), blank: false });
  const box = document.querySelector(".presenter");
  if (box) box.dispatchEvent(new CustomEvent("presenter-change"));
};

window.openPresenter = function openPresenter() {
  if (!presenterChannel) {
    window.presenterChannel = new BroadcastChannel("opencase-present");
    presenterChannel.onmessage = (e) => {
      if (e.data?.type !== "hello") return;
      const status = document.querySelector(".presenter-status");
      if (status) { status.textContent = "Screen connected"; status.classList.add("is-on"); }
      presenterSend();
    };
  }
  const e = s => String(s ?? "").replace(/[<&>"]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" }[c]));
  const trial = TrialExhibits.list(caseData);
  const people = People.kept ? People.kept(caseData) : People.list(caseData);
  const box = document.createElement("div");
  box.className = "presenter";
  box.innerHTML = `
    <div class="presenter-main">
      <div class="presenter-row">
        <button type="button" class="btn" data-act="screen">Open audience screen</button>
        <button type="button" class="btn" data-act="blank">Blank screen</button>
        <span class="presenter-status" role="status">Screen not open</span>
      </div>
      <div class="presenter-row">
        <input type="text" class="presenter-call" data-pane="0" placeholder="${e(trial.length ? `${trial[0].label}, page 1` : "Exhibit 1, page 1")}" aria-label="Exhibit and page to show" list="presenterExhibits">
        <button type="button" class="btn btn-primary" data-act="go" data-pane="0">Show</button>
        <input type="text" class="presenter-call" data-pane="1" placeholder="Side by side with…" aria-label="Exhibit and page to show beside it" list="presenterExhibits">
        <button type="button" class="btn" data-act="go" data-pane="1">Side by side</button>
        <button type="button" class="btn" data-act="single" hidden>One document</button>
        <datalist id="presenterExhibits">${trial.map(t => `<option value="${e(t.label)}">${e(t.ex.id)}</option>`).join("")}
          ${CaseDocs.exhibits(caseData).map(ex => `<option value="${e(ex.id)}"></option>`).join("")}</datalist>
      </div>
      <div class="presenter-row presenter-tools" role="radiogroup" aria-label="Drag on the preview to">
        <span>Drag on the preview to:</span>
        <label><input type="radio" name="presenterTool" value="zoom" checked> Zoom</label>
        <label><input type="radio" name="presenterTool" value="highlight"> Highlight</label>
        <label><input type="radio" name="presenterTool" value="callout"> Call out</label>
        <button type="button" class="btn" data-act="clear">Clear</button>
        <button type="button" class="btn" data-act="prev" aria-label="Previous page">‹ Page</button>
        <button type="button" class="btn" data-act="next" aria-label="Next page">Page ›</button>
      </div>
      <div class="present-root presenter-preview" aria-label="Preview of the audience screen"></div>
    </div>
    <div class="presenter-side">
      <h3>Exhibit log</h3>
      <p class="presenter-current"></p>
      <div class="presenter-row">${Presentation.STATUSES.map(s => `<button type="button" class="btn" data-log="${s}">${s[0].toUpperCase()}${s.slice(1)}</button>`).join("")}</div>
      <ul class="presenter-log"></ul>
      <h3>Witness</h3>
      <select class="presenter-witness" aria-label="Witness"><option value="">Choose a witness…</option>${people.map(p => `<option value="${e(p.id)}">${e(p.name)}</option>`).join("")}</select>
      <ul class="presenter-outline"></ul>
    </div>`;

  const s = presenterState;
  const activePane = () => s.panes[s.split ? s.active : 0];
  const drawSide = () => {
    const pane = activePane();
    box.querySelector(".presenter-current").textContent = pane ? `On screen: ${pane.label}` : "Nothing on screen yet.";
    box.querySelectorAll("[data-log]").forEach(b => { b.disabled = !pane; });
    box.querySelector("[data-act='single']").hidden = !s.split;
    box.querySelector("[data-act='blank']").textContent = s.blank ? "Show screen" : "Blank screen";
    const log = (caseData.trialLog || []).slice(-30).reverse();
    box.querySelector(".presenter-log").innerHTML = log.length
      ? log.map(l => `<li><strong>${e(l.label)}</strong> ${e(l.status)} · ${e(new Date(l.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</li>`).join("")
      : `<li class="presenter-empty">Nothing offered yet.</li>`;
    // In a split, the pane last clicked or drawn on is the one the tools and log act on
    box.querySelectorAll(".presenter-preview .present-pane").forEach((el, i) => el.classList.toggle("is-active", s.split && i === s.active));
  };
  box.addEventListener("presenter-change", drawSide);

  const show = (n) => {
    const input = box.querySelector(`.presenter-call[data-pane="${n}"]`);
    const hit = Presentation.parseCall(caseData, input.value || input.placeholder);
    if (!hit) { notify(`No exhibit matches "${input.value}". Try "P-3, page 2" or "Exhibit 4".`, "error"); return; }
    s.panes[n] = presenterPane(hit.index, hit.page);
    if (n === 1) { s.split = true; s.active = 1; } else { s.active = 0; }
    s.blank = false;
    presenterSend();
  };
  box.querySelectorAll(".presenter-call").forEach(input => input.addEventListener("keydown", ev => {
    if (ev.key === "Enter") { ev.preventDefault(); show(Number(input.dataset.pane)); }
  }));
  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "screen") {
      const w = window.open("/present", "opencase-present", "popup,width=1280,height=800");
      if (!w) notify("The browser blocked the screen window. Allow pop-ups for SuperSuit and try again.", "error");
    }
    if (act === "blank") { s.blank = !s.blank; presenterSend(); }
    if (act === "go") show(Number(b.dataset.pane));
    if (act === "single") { s.split = false; s.panes[1] = null; s.active = 0; presenterSend(); }
    const pane = activePane();
    if (act === "clear" && pane) { pane.zoom = null; pane.highlights = []; pane.callout = null; presenterSend(); }
    if ((act === "prev" || act === "next") && pane) {
      s.panes[s.panes.indexOf(pane)] = presenterPane(pane.index, pane.page + (act === "next" ? 1 : -1));
      presenterSend();
    }
    if (b.dataset.log && pane) {
      Presentation.record(caseData, pane.key, b.dataset.log, { label: pane.label.replace(/, page \d+$/, "") });
      saveCaseState();
      drawSide();
    }
  });
  box.querySelectorAll("input[name='presenterTool']").forEach(r => r.addEventListener("change", () => { s.tool = r.value; }));

  // Drag a rectangle on the preview page: zoom to it, highlight it or call it out
  const preview = box.querySelector(".presenter-preview");
  let drag = null;
  preview.addEventListener("pointerdown", ev => {
    const paneEl = ev.target.closest(".present-pane");
    const pageEl = paneEl && paneEl.querySelector(".present-page");
    if (!pageEl) return;
    const n = s.split ? Number(paneEl.dataset.pane) : 0;
    if (s.split) s.active = n;
    drag = { pageEl, n, start: presentPointOnPage(pageEl, ev) };
    preview.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  preview.addEventListener("pointerup", ev => {
    if (!drag) return;
    const { pageEl, n, start } = drag;
    drag = null;
    const r = Presentation.rect(start, presentPointOnPage(pageEl, ev));
    const pane = s.panes[n];
    if (!r || !pane) { drawSide(); return; } // a click: just picks the pane in a split
    if (s.tool === "zoom") pane.zoom = r;
    if (s.tool === "highlight") pane.highlights = [...pane.highlights, r];
    if (s.tool === "callout") pane.callout = pane.image ? r : null;
    if (s.tool === "callout" && !pane.image) pane.highlights = [...pane.highlights, r];
    presenterSend();
  });

  // The witness checklist, kept with the case
  const outline = box.querySelector(".presenter-outline");
  const drawOutline = () => {
    const id = box.querySelector(".presenter-witness").value;
    const person = People.list(caseData).find(p => p.id === id);
    if (!person) { outline.innerHTML = ""; return; }
    const done = new Set(((caseData.witnessChecks || {})[id]) || []);
    const items = Presentation.outlineItems(Depositions.outlineSections(caseData, person));
    let section = "";
    outline.innerHTML = items.length ? items.map(i => {
      const head = i.section !== section ? `<li class="presenter-section">${e(section = i.section)}</li>` : "";
      return `${head}<li class="${done.has(i.id) ? "is-done" : ""}"><label><input type="checkbox" data-check="${e(i.id)}"${done.has(i.id) ? " checked" : ""}> <span>${e(i.text)}</span></label></li>`;
    }).join("") : `<li class="presenter-empty">Nothing in the case mentions ${e(person.name)} yet.</li>`;
  };
  box.querySelector(".presenter-witness").addEventListener("change", drawOutline);
  outline.addEventListener("change", ev => {
    const id = box.querySelector(".presenter-witness").value;
    const checks = caseData.witnessChecks = caseData.witnessChecks || {};
    checks[id] = [...outline.querySelectorAll("input[data-check]:checked")].map(i => i.dataset.check);
    saveCaseState();
    ev.target.closest("li").classList.toggle("is-done", ev.target.checked);
  });

  const done = openDialog({ title: "Present", content: box, actions: [{ label: "Close", value: "cancel" }] });
  requestAnimationFrame(() => { presenterSend(); drawSide(); presenterChannel.postMessage({ type: "ping" }); });
  return done;
};
