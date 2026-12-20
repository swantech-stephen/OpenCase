// Court day, a companion app (issue #1138), served at /companion/companion-court.js for companion.html. One hearing
// on the phone, ready with no signal: where and when, what to bring (ticked on the phone), the outline in large text
// with a quiet timer, the exhibits page by page, common objections as plain information, and quick notes (what the
// judge said, the next date) that wait on the phone and go to SuperSuit's inbox when there's signal again.
// The packet comes from SuperSuit (Court day → Send to my phone) as this app's settings; the exhibits' pages are
// fetched once and kept in this phone's storage (IndexedDB, which works over plain http too).
// Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const key = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${key}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${key}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let packet = read("packet", {});
  let tab = read("tab", "today");

  // ---- Page images kept on this phone ----
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(`opencase-court-${Companion.token}`, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("pages");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction("pages", mode); const out = fn(t.objectStore("pages")); t.oncomplete = () => resolve(out && out.result); t.onerror = () => reject(t.error); }); };
  const keptIds = async () => (await tx("readonly", s => s.getAllKeys()).catch(() => [])) || [];
  const pageBlob = id => tx("readonly", s => s.get(Number(id))).catch(() => null);

  /** Fetches the packet's pages this phone doesn't have yet and lets go of pages no longer in it */
  let saving = null;
  async function keepPages() {
    const want = CompanionApps.packetPages(packet);
    const have = new Set((await keptIds()).map(Number));
    const stale = [...have].filter(id => !want.includes(id));
    if (stale.length) await tx("readwrite", s => stale.forEach(id => s.delete(id))).catch(() => {});
    let got = want.filter(id => have.has(id)).length;
    const missing = want.filter(id => !have.has(id));
    drawReady(got, want.length);
    for (const id of missing) {
      try {
        const r = await fetch(`/api/a/${Companion.token}/packet/${id}`);
        if (!r.ok) continue;
        const blob = await r.blob();
        await tx("readwrite", s => s.put(blob, id));
        got++;
        drawReady(got, want.length);
      } catch { break; }   // no signal: try again next time
    }
    return { got, total: want.length };
  }
  function drawReady(got, total) {
    const el = $("ctReady");
    if (!el) return;
    el.hidden = !packet.key;
    el.className = `ct-ready${total && got < total ? " ct-ready-partial" : ""}`;
    el.textContent = !total ? "Ready with no signal ✓" : got < total ? `Saving the exhibits for no signal: ${got} of ${total} pages…` : `Ready with no signal ✓ (${total} page${total === 1 ? "" : "s"} of exhibits kept on this phone)`;
  }

  // ---- The screens ----
  const TABS = [["today", "Today"], ["outline", "Outline"], ["exhibits", "Exhibits"], ["objections", "Objections"], ["notes", "Notes"]];
  const ticks = () => new Set(read(`ticks-${packet.key}`, []));
  const when = () => {
    if (!packet.date) return "";
    const d = new Date(`${packet.date}T12:00`);
    return `${isNaN(d) ? packet.date : d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}${packet.time ? ` at ${packet.time}` : ""}`;
  };
  const list = (items, cls = "") => (items && items.length ? `<ul class="${cls}">${items.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "");

  function screen() {
    if (tab === "today") {
      const done = ticks();
      return `
        <h2 class="ct-title">${esc(packet.title)}</h2>
        ${packet.caseTitle ? `<p class="ct-case">${esc(packet.caseTitle)}</p>` : ""}
        <p class="ct-when"><strong>${esc(when())}</strong></p>
        <h3>Where</h3>
        <ul>
          ${packet.place ? `<li>${esc(packet.place)}</li>` : ""}
          ${packet.link ? `<li>Video link: <a href="${esc(packet.link)}" target="_blank" rel="noopener">${esc(packet.link)}</a></li>` : ""}
          ${packet.arrive ? `<li>Arrive by <strong>${esc(packet.arrive)}</strong> to get through security and find the room.</li>` : ""}
          ${packet.security ? `<li>${esc(packet.security)}</li>` : ""}
        </ul>
        <h3>Bring</h3>
        <ul class="ct-bring">${(packet.bring || []).map((t, i) => `<li><label><input type="checkbox" data-tick="${i}"${done.has(t) ? " checked" : ""}> <span>${esc(t)}</span></label></li>`).join("")}</ul>
        ${packet.check && packet.check.length ? `<h3>Before you go</h3>${list(packet.check)}` : ""}
        <h3>What usually happens</h3>${list(packet.happens)}
        <h3>In the courtroom</h3>${list(packet.manners)}
        <p class="phone-upload-note">General information, not legal advice. Courts differ; the clerk or a self-help center can explain the procedure.</p>`;
    }
    if (tab === "outline") {
      const big = read("big", false);
      return `
        <div class="ct-timer" role="timer" aria-live="off">
          <span id="ctClock" class="ct-clock">${clockText()}</span>
          <button type="button" class="ct-small" id="ctGo">${timer.running ? "Pause" : timer.ms ? "Resume" : "Start timer"}</button>
          <button type="button" class="ct-small" id="ctReset"${timer.ms || timer.running ? "" : " hidden"}>Reset</button>
          <label class="ct-big-toggle"><input type="checkbox" id="ctBig"${big ? " checked" : ""}> Large text</label>
        </div>
        ${(packet.outline || []).length ? packet.outline.map(o => `<section class="ct-section"><h3>${esc(o.head)}</h3>${o.lines.map(l => `<p>${esc(l).replace(/\n/g, "<br>")}</p>`).join("")}</section>`).join("")
          : `<p class="phone-upload-note">No outline yet. In SuperSuit, make hearing prep cards (or, for a trial, write the opening and closing), then send the hearing to this phone again.</p>`}`;
    }
    if (tab === "exhibits") {
      return (packet.exhibits || []).length
        ? `<ul class="ct-exhibits">${packet.exhibits.map((e, i) => `<li><button type="button" class="ct-exhibit" data-ex="${i}"><strong>${esc(e.label)}</strong> <span>${esc(e.title)}</span> <small>${e.pages.length ? `${e.pages.length} page${e.pages.length === 1 ? "" : "s"}` : "text"}</small></button></li>`).join("")}</ul>`
        : `<p class="phone-upload-note">No exhibits for this hearing yet. In SuperSuit, list them on the hearing prep cards (or pick the trial exhibits), then send the hearing to this phone again.</p>`;
    }
    if (tab === "objections") {
      return `<p class="phone-upload-note">Common objections and how they're usually said, as general information to recognize them, not advice on when to use one. Stand, say it briefly to the judge, and wait for the ruling.</p>
        <ul class="ct-objections">${(packet.objections || []).map(o => `<li><strong>${esc(o.label)}</strong> <small>${esc(o.rule)}</small><br>${esc(o.when)}<br><em>${esc(o.say)}</em></li>`).join("")}</ul>`;
    }
    return `
      <label class="sc-field">Note <textarea id="ctNote" rows="5" maxlength="20000" placeholder="What the judge said or ordered, what to do next"></textarea></label>
      <div class="ct-next">
        <label class="sc-field">Next court date (if one was set) <input type="date" id="ctNextDate"></label>
        <label class="sc-field">For <input type="text" id="ctNextWhat" maxlength="200" placeholder="Status conference, ruling, trial"></label>
      </div>
      <label class="phone-upload-button">Attach a photo<input type="file" id="ctPhoto" accept="image/*" capture="environment" hidden></label>
      <p id="ctAttached" class="phone-upload-note" hidden></p>
      <button type="button" class="phone-upload-button ct-save" id="ctSave">Save note</button>
      <p class="phone-upload-note">Each note keeps the time you saved it. With no signal it waits on this phone and goes to SuperSuit when you're back.</p>`;
  }

  function draw() {
    if (!packet.key) {
      box.innerHTML = `<p class="ct-empty">No hearing on this phone yet. In SuperSuit on your computer, open Court day, pick the hearing and choose <strong>Send to my phone</strong>. Then open this app once with signal, before you leave.</p><p id="ctReady" hidden></p>`;
      return;
    }
    box.innerHTML = `
      <p id="ctReady" class="ct-ready"></p>
      <nav class="ct-tabs" role="tablist">${TABS.map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${tab === id}" class="${tab === id ? "on" : ""}">${label}</button>`).join("")}</nav>
      <div class="ct-screen${read("big", false) && tab === "outline" ? " ct-big" : ""}">${screen()}</div>
      <div id="ctViewer" class="ct-viewer" hidden></div>`;
    keptIds().then(ids => drawReady(CompanionApps.packetPages(packet).filter(id => ids.map(Number).includes(id)).length, CompanionApps.packetPages(packet).length));
    if (tab === "notes") wireNotes();
  }

  // ---- Quiet timer (no sound; the screen only) ----
  const timer = { ms: 0, start: 0, running: false, tick: null };
  const elapsed = () => timer.ms + (timer.running ? Date.now() - timer.start : 0);
  function clockText() { const s = Math.floor(elapsed() / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
  function goTimer() {
    if (timer.running) { timer.ms = elapsed(); timer.running = false; clearInterval(timer.tick); }
    else { timer.start = Date.now(); timer.running = true; timer.tick = setInterval(() => { const c = $("ctClock"); if (c) c.textContent = clockText(); }, 500); }
    draw();
  }

  // ---- Exhibit viewer ----
  let urls = [];
  async function showExhibit(i, page = 0) {
    const e = packet.exhibits[i];
    const v = $("ctViewer");
    if (!e || !v) return;
    urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    const id = e.pages[page];
    const blob = id ? await pageBlob(id) : null;
    const src = blob ? URL.createObjectURL(blob) : "";
    if (src) urls.push(src);
    v.hidden = false;
    document.body.classList.add("ct-viewing");
    v.innerHTML = `
      <div class="ct-viewer-bar"><strong>${esc(e.label)}</strong><span>${e.pages.length > 1 ? `Page ${page + 1} of ${e.pages.length}` : ""}</span><button type="button" class="ct-small" data-close>Close</button></div>
      <div class="ct-viewer-page">${src ? `<img src="${src}" alt="${esc(e.label)}, page ${page + 1}">` : e.pages.length ? `<p class="ct-empty">This page isn't on the phone yet. Open the app once with signal to save it.</p>` : `<pre class="ct-text">${esc(e.text || e.title)}</pre>`}</div>
      ${e.pages.length > 1 ? `<div class="ct-viewer-nav"><button type="button" class="ct-small" data-page="${page - 1}"${page ? "" : " disabled"}>‹ Previous</button><button type="button" class="ct-small" data-page="${page + 1}"${page < e.pages.length - 1 ? "" : " disabled"}>Next ›</button></div>` : ""}`;
    v.onclick = ev => {
      if (ev.target.closest("[data-close]")) { v.hidden = true; document.body.classList.remove("ct-viewing"); urls.forEach(u => URL.revokeObjectURL(u)); urls = []; return; }
      const p = ev.target.closest("[data-page]");
      if (p && !p.disabled) showExhibit(i, Number(p.dataset.page));
      if (ev.target.tagName === "IMG") ev.target.classList.toggle("ct-zoom");
    };
  }

  // ---- Notes ----
  let photo = null;
  function wireNotes() {
    $("ctPhoto").addEventListener("change", ev => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!f) return;
      photo = new File([f], f.name || "Photo.jpg", { type: f.type || "image/jpeg" });
      $("ctAttached").textContent = "Photo attached ✓";
      $("ctAttached").hidden = false;
    });
    $("ctSave").addEventListener("click", async () => {
      const text = $("ctNote").value.trim(), nextDate = $("ctNextDate").value, nextWhat = $("ctNextWhat").value.trim();
      if (!text && !nextDate && !photo) { $("ctNote").focus(); return; }
      const files = photo ? [photo] : [];
      photo = null;
      $("ctNote").value = ""; $("ctNextDate").value = ""; $("ctNextWhat").value = ""; $("ctAttached").hidden = true;
      const title = (text.split("\n")[0] || (nextDate ? `Next date: ${nextDate}` : "Note from the hearing")).slice(0, 120);
      await Companion.save({ kind: "note", title, text, meta: { hearingKey: packet.key, hearingTitle: packet.title, nextDate, nextWhat } }, files);
    });
  }

  box.addEventListener("click", ev => {
    const t = ev.target.closest("[data-tab]");
    if (t) { tab = t.dataset.tab; write("tab", tab); draw(); return; }
    if (ev.target.closest("#ctGo")) return goTimer();
    if (ev.target.closest("#ctReset")) { clearInterval(timer.tick); Object.assign(timer, { ms: 0, running: false }); return draw(); }
    const x = ev.target.closest("[data-ex]");
    if (x) showExhibit(Number(x.dataset.ex));
  });
  box.addEventListener("change", ev => {
    if (ev.target.matches("#ctBig")) { write("big", ev.target.checked); draw(); return; }
    const i = ev.target.dataset && ev.target.dataset.tick;
    if (i != null) {
      const done = ticks(), item = packet.bring[Number(i)];
      if (ev.target.checked) done.add(item); else done.delete(item);
      write(`ticks-${packet.key}`, [...done]);
    }
  });

  // The packet sent from SuperSuit, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config) return;
    const changed = JSON.stringify(out.config) !== JSON.stringify(packet);
    packet = out.config;
    write("packet", packet);
    if (changed) draw();
    if (packet.key) keepPages();
  }).catch(() => {});
  draw();
})();
