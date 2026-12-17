// Function Module: openLiveTrial (issue #280)
// A full-screen, tablet-sized courtroom view: the witness on the stand with their outline as checkboxes and a running
// note of what they actually said, the trial exhibits with offered / admitted / excluded buttons, and the objections
// with their rules (one tap logs the objection and the ruling). Everything is saved to the case as it happens.
window.liveTrialUI = window.liveTrialUI || { witness: "", day: "" };

window.openLiveTrial = function openLiveTrial() {
  let root = document.getElementById("liveTrial");
  if (!root) {
    root = document.createElement("div");
    root.id = "liveTrial";
    root.className = "live-trial";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Live trial");
    document.body.appendChild(root);
    document.addEventListener("keydown", ev => {
      if (ev.key !== "Escape" || root.hidden || ev.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (ev.target.closest && ev.target.closest(".chat-widget-panel")) return;
      closeLiveTrial();
    });
    root.addEventListener("click", liveTrialClick);
    root.addEventListener("change", liveTrialChange);
    root.addEventListener("keydown", ev => {
      if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.matches(".lt-note-input")) { ev.preventDefault(); liveTrialAddNote(); }
    });
  }
  const ws = LiveTrial.witnesses(caseData);
  if (!ws.some(p => p.id === liveTrialUI.witness)) liveTrialUI.witness = ws[0] ? ws[0].id : "";
  liveTrialUI.day = LiveTrial.dayOf(new Date());
  root.hidden = false;
  document.body.classList.add("live-trial-open");
  renderLiveTrial();
  root.querySelector(".lt-note-input")?.focus();
};

window.closeLiveTrial = function closeLiveTrial() {
  const root = document.getElementById("liveTrial");
  if (root) root.hidden = true;
  document.body.classList.remove("live-trial-open");
  if (typeof renderAll === "function") renderAll();
};

window.renderLiveTrial = function renderLiveTrial() {
  const root = document.getElementById("liveTrial");
  if (!root || root.hidden) return;
  const ws = LiveTrial.witnesses(caseData);
  const who = liveTrialUI.witness;
  const items = who ? LiveTrial.checklist(caseData, who) : [];
  const done = items.filter(i => i.done).length;
  let section = "";
  const outline = items.length ? items.map(i => {
    const head = i.section !== section ? `<li class="lt-section">${esc(section = i.section)}</li>` : "";
    return `${head}<li class="${i.done ? "is-done" : ""}"><label><input type="checkbox" data-check="${esc(i.id)}"${i.done ? " checked" : ""}> <span>${esc(i.text)}</span></label></li>`;
  }).join("") : `<li class="lt-empty">${who ? "Nothing in the case mentions this witness yet. Use the notes below." : "Add witnesses under People to get their outlines here."}</li>`;
  const notes = LiveTrial.notes(caseData, { day: liveTrialUI.day, witness: who }).slice().reverse();
  const time = iso => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const noteList = notes.length
    ? notes.map(n => `<li class="lt-note lt-note-${esc(n.kind)}"><time>${esc(time(n.at))}</time> <span>${esc(n.text)}</span> <button type="button" class="btn btn-small lt-note-del" data-del="${esc(n.id)}" aria-label="Delete note" title="Delete note">✕</button></li>`).join("")
    : `<li class="lt-empty">No notes yet for this witness today.</li>`;
  const exhibits = LiveTrial.exhibits(caseData);
  const exList = exhibits.length ? exhibits.map(x => `
    <li class="lt-ex lt-ex-${esc(x.status || "none")}" data-key="${esc(x.key)}">
      <button type="button" class="lt-ex-open" data-view="${x.index}" title="Open ${esc(x.ex.id)}"><strong>${esc(x.label)}</strong> <span>${esc(x.ex.userDescription || x.ex.description || x.ex.id)}</span></button>
      <span class="lt-ex-status">${esc(x.status ? x.status[0].toUpperCase() + x.status.slice(1) : "Not offered")}</span>
      <span class="lt-ex-actions">${["offered", "admitted", "excluded"].map(s => `<button type="button" class="btn btn-small" data-log="${s}" data-key="${esc(x.key)}" data-label="${esc(x.label)}">${s === "offered" ? "Offer" : s === "admitted" ? "Admit" : "Exclude"}</button>`).join("")}</span>
    </li>`).join("") : `<li class="lt-empty">No trial exhibits yet. Number them under Motions &amp; trial → Trial exhibits.</li>`;
  const admitted = exhibits.filter(x => x.status === "admitted").length;
  const pending = liveTrialUI.objection;
  const objections = LiveTrial.OBJECTIONS.map(o => `
    <button type="button" class="lt-obj${pending === o.id ? " is-pending" : ""}" data-obj="${esc(o.id)}" title="${esc(o.when)}">
      <strong>${esc(o.label)}</strong><span>${esc(o.rule)}</span>
    </button>`).join("");
  const pendingObj = pending && LiveTrial.OBJECTIONS.find(o => o.id === pending);
  const days = [...new Set([liveTrialUI.day, ...LiveTrial.days(caseData)])];
  root.innerHTML = `
    <header class="lt-bar">
      <h2 class="lt-title">Live trial</h2>
      <label class="lt-day">Day <select data-day aria-label="Trial day">${days.map(d => `<option value="${esc(d)}"${d === liveTrialUI.day ? " selected" : ""}>${esc(d)}</option>`).join("")}</select></label>
      <span class="lt-stat">${admitted} of ${exhibits.length} exhibits in evidence</span>
      <button type="button" class="btn" data-act="present" title="Exhibits on a second screen">Present</button>
      <button type="button" class="btn" data-act="report">Day report</button>
      <button type="button" class="btn" data-act="preserve" title="Objection rulings and offers of proof">Preserve the record</button>
      <button type="button" class="btn btn-primary" data-act="close">Close</button>
    </header>
    <div class="lt-cols">
      <section class="lt-col lt-witness" aria-label="Witness">
        <div class="lt-col-head">
          <select data-witness aria-label="Witness on the stand">${ws.length ? ws.map(p => `<option value="${esc(p.id)}"${p.id === who ? " selected" : ""}>${esc(p.name)}${p.role ? ` (${esc(p.role.toLowerCase())})` : ""}</option>`).join("") : `<option value="">No witnesses</option>`}</select>
          <span class="lt-progress">${items.length ? `${done} of ${items.length} covered` : ""}</span>
        </div>
        <ul class="lt-outline">${outline}</ul>
        <div class="lt-note-box">
          <textarea class="lt-note-input" rows="2" placeholder="What they actually said (Ctrl+Enter to add)" aria-label="Note"></textarea>
          <button type="button" class="btn btn-primary" data-act="note">Add note</button>
        </div>
        <ul class="lt-notes" aria-label="Notes">${noteList}</ul>
      </section>
      <section class="lt-col lt-exhibits" aria-label="Exhibits">
        <div class="lt-col-head"><h3>Exhibits</h3></div>
        <ul class="lt-ex-list">${exList}</ul>
      </section>
      <section class="lt-col lt-objections" aria-label="Objections">
        <div class="lt-col-head"><h3>Objections</h3>
          <span class="lt-by" role="radiogroup" aria-label="Whose objection">
            <label><input type="radio" name="ltBy" value="us"${liveTrialUI.by !== "them" ? " checked" : ""}> Ours</label>
            <label><input type="radio" name="ltBy" value="them"${liveTrialUI.by === "them" ? " checked" : ""}> Theirs</label>
          </span>
        </div>
        ${pendingObj ? `<div class="lt-ruling" role="group" aria-label="Ruling">
          <span><strong>${esc(pendingObj.label)}</strong> (${esc(pendingObj.rule)}): ${esc(pendingObj.when)}</span>
          <span class="lt-ruling-btns">${LiveTrial.RULINGS.map(r => `<button type="button" class="btn${r === "sustained" ? " btn-primary" : ""}" data-ruling="${r}">${r[0].toUpperCase()}${r.slice(1)}</button>`).join("")}<button type="button" class="btn" data-ruling="">Cancel</button></span>
        </div>` : `<p class="lt-hint">Tap an objection, then the judge's ruling. Hover or long-press for when it applies.</p>`}
        <div class="lt-obj-grid">${objections}</div>
      </section>
    </div>`;
};

window.liveTrialAddNote = function liveTrialAddNote() {
  const root = document.getElementById("liveTrial");
  const input = root && root.querySelector(".lt-note-input");
  if (!input) return;
  const note = LiveTrial.addNote(caseData, { witness: liveTrialUI.witness, text: input.value });
  if (!note) return;
  saveCaseState();
  renderLiveTrial();
  document.querySelector("#liveTrial .lt-note-input")?.focus();
};

window.liveTrialClick = function liveTrialClick(ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  const act = b.dataset.act;
  if (act === "close") return closeLiveTrial();
  if (act === "note") return liveTrialAddNote();
  if (act === "present") return openPresenter();
  if (act === "preserve") return openOffersOfProof();
  if (act === "report") {
    const text = LiveTrial.dayReport(caseData, liveTrialUI.day);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `Trial day ${liveTrialUI.day}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return;
  }
  if (b.dataset.view != null) return openPageViewer("exhibits", Number(b.dataset.view), 0, b);
  if (b.dataset.del) {
    caseData.trialNotes = (caseData.trialNotes || []).filter(n => n.id !== b.dataset.del);
    saveCaseState();
    return renderLiveTrial();
  }
  if (b.dataset.log) {
    Presentation.record(caseData, b.dataset.key, b.dataset.log, { label: b.dataset.label });
    saveCaseState();
    return renderLiveTrial();
  }
  if (b.dataset.obj) {
    liveTrialUI.objection = liveTrialUI.objection === b.dataset.obj ? "" : b.dataset.obj;
    return renderLiveTrial();
  }
  if (b.dataset.ruling != null) {
    if (b.dataset.ruling) {
      LiveTrial.logObjection(caseData, { objection: liveTrialUI.objection, by: liveTrialUI.by === "them" ? "them" : "us", ruling: b.dataset.ruling, witness: liveTrialUI.witness });
      saveCaseState();
    }
    liveTrialUI.objection = "";
    return renderLiveTrial();
  }
};

window.liveTrialChange = function liveTrialChange(ev) {
  const t = ev.target;
  if (t.matches("[data-witness]")) { liveTrialUI.witness = t.value; liveTrialUI.objection = ""; return renderLiveTrial(); }
  if (t.matches("[data-day]")) { liveTrialUI.day = t.value; return renderLiveTrial(); }
  if (t.matches("input[name='ltBy']")) { liveTrialUI.by = t.value; return; }
  if (t.matches("input[data-check]")) {
    LiveTrial.setCheck(caseData, liveTrialUI.witness, t.dataset.check, t.checked);
    saveCaseState();
    // Keep the list's scroll position: only update this row and the count
    t.closest("li").classList.toggle("is-done", t.checked);
    const items = LiveTrial.checklist(caseData, liveTrialUI.witness);
    const prog = document.querySelector("#liveTrial .lt-progress");
    if (prog) prog.textContent = `${items.filter(i => i.done).length} of ${items.length} covered`;
  }
};
