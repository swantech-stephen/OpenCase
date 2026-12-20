// Walkthrough, a companion app (#1174), served at /companion/companion-walkthrough.js for companion.html. Move-in or
// move-out: the person picks the kind, the day and the address, then goes room by room, marking each item OK, dirty,
// damaged or missing, with a note and a photo. Each room is sent on its own ("Save this room"), so a room saved is
// never lost if the page closes. In SuperSuit, accepting a room adds it to that walkthrough. It records what the person
// saw, nothing more. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const W = CompanionApps.WALK;
  const key = `companion-${Companion.token}-walk`;
  const load = () => { try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; } };
  const keep = v => { try { if (v) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch { /* private mode */ } };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let walk = load();          // { key, kind, on, address, done: [room names] }
  let room = null;            // { name, items: [{ name, status, note, photos: [File] }] }

  const say = msg => { const p = document.getElementById("wkError"); if (p) { p.textContent = msg; p.hidden = !msg; } };

  function drawStart() {
    box.innerHTML = `
      <fieldset class="ex-pick"><legend>Which walkthrough</legend>
        <div class="ex-row" role="radiogroup" aria-label="Which walkthrough">${Object.entries(W.KINDS).map(([k, l]) => `<label class="ex-choice"><input type="radio" name="wkKind" value="${k}"><span>${l}</span></label>`).join("")}</div>
      </fieldset>
      <label class="sc-field">The day <input type="date" id="wkOn"></label>
      <label class="sc-field">Address <input type="text" id="wkAddr" maxlength="300" autocomplete="street-address" placeholder="12 Oak St, Apt 3"></label>
      <p id="wkError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="wkStart" class="phone-upload-button phone-upload-primary sc-save">Start the walkthrough</button>`;
    document.getElementById("wkOn").value = CompanionApps.localDay();
    document.getElementById("wkStart").addEventListener("click", () => {
      const kind = (box.querySelector('input[name="wkKind"]:checked') || {}).value;
      if (!kind) return say("Is it a move-in or a move-out?");
      walk = { key: `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, on: document.getElementById("wkOn").value || CompanionApps.localDay(), address: document.getElementById("wkAddr").value.trim(), done: [] };
      keep(walk);
      drawRooms();
    });
  }

  function drawRooms() {
    const names = [...new Set([...Object.keys(W.ROOMS), ...walk.done])];
    box.innerHTML = `
      <p class="wk-head"><strong>${esc(W.KINDS[walk.kind])}</strong> · ${esc(walk.on)}${walk.address ? ` · ${esc(walk.address)}` : ""}</p>
      <p class="phone-upload-note">Pick a room. Each room is sent when you save it.</p>
      <div class="wk-rooms">${names.map(n => `<button type="button" class="wk-room${walk.done.includes(n) ? " is-done" : ""}" data-room="${esc(n)}">${esc(n)}${walk.done.includes(n) ? " ✓" : ""}</button>`).join("")}</div>
      <div class="wk-other"><input type="text" id="wkNew" maxlength="80" placeholder="Another room (Bedroom 2, Laundry)" aria-label="Another room"><button type="button" id="wkAdd" class="phone-upload-button">Add</button></div>
      <p id="wkError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="wkFinish" class="phone-upload-button wk-finish">${walk.done.length ? `Finish (${walk.done.length} room${walk.done.length === 1 ? "" : "s"} sent)` : "Cancel this walkthrough"}</button>`;
    box.querySelectorAll(".wk-room").forEach(b => b.addEventListener("click", () => openRoom(b.dataset.room)));
    document.getElementById("wkAdd").addEventListener("click", () => { const n = document.getElementById("wkNew").value.trim(); if (!n) return say("Type the room's name."); openRoom(n); });
    document.getElementById("wkFinish").addEventListener("click", () => { walk = null; keep(null); drawStart(); });
  }

  function openRoom(name) {
    room = { name, items: W.itemsFor(name).map(n => ({ name: n, status: "", note: "", photos: [] })) };
    drawRoom();
  }

  function drawRoom() {
    const st = Object.entries(W.STATUS).map(([k, l]) => [k, k === "missing" ? "Missing" : l]);
    box.innerHTML = `
      <p class="wk-head"><button type="button" class="btn-link" id="wkBack">← Rooms</button> <strong>${esc(room.name)}</strong></p>
      <ul class="wk-items">${room.items.map((it, i) => `<li data-i="${i}">
        <div class="wk-name">${esc(it.name)}</div>
        <div class="wk-status" role="radiogroup" aria-label="${esc(it.name)}">${st.map(([k, l]) => `<label class="wk-s wk-${k}"><input type="radio" name="wk${i}" value="${k}"${it.status === k ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
        <div class="wk-more"><input type="text" class="wk-note" maxlength="1000" placeholder="Note" aria-label="${esc(it.name)} note" value="${esc(it.note)}"><label class="wk-cam" aria-label="Photo of ${esc(it.name)}">📷<input type="file" accept="image/*" capture="environment" hidden></label><span class="wk-n">${it.photos.length ? `${it.photos.length} ✓` : ""}</span></div>
      </li>`).join("")}</ul>
      <div class="wk-other"><input type="text" id="wkItem" maxlength="80" placeholder="Another item" aria-label="Another item"><button type="button" id="wkItemAdd" class="phone-upload-button">Add</button></div>
      <p id="wkError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="wkSave" class="phone-upload-button phone-upload-primary sc-save">Save this room</button>`;
    const li = el => room.items[Number(el.closest("li").dataset.i)];
    box.querySelectorAll(".wk-items input[type=radio]").forEach(r => r.addEventListener("change", () => { li(r).status = r.value; say(""); }));
    box.querySelectorAll(".wk-note").forEach(n => n.addEventListener("input", () => { li(n).note = n.value; }));
    box.querySelectorAll(".wk-cam input").forEach(f => f.addEventListener("change", ev => {
      const it = li(f), file = ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      const total = room.items.reduce((n, x) => n + x.photos.length, 0);
      if (total >= 30) return say("At most 30 photos a room. Save this room, then add the rest as another.");
      it.photos.push(new File([file], file.name || `${it.name}.jpg`, { type: file.type || "image/jpeg" }));
      f.closest("li").querySelector(".wk-n").textContent = `${it.photos.length} ✓`;
    }));
    document.getElementById("wkBack").addEventListener("click", () => {
      if (room.items.some(x => x.status || x.note || x.photos.length) && !confirm("Leave this room without saving it?")) return;
      room = null; drawRooms();
    });
    document.getElementById("wkItemAdd").addEventListener("click", () => {
      const n = document.getElementById("wkItem").value.trim();
      if (!n) return say("Type the item's name.");
      room.items.push({ name: n, status: "", note: "", photos: [] });
      drawRoom();
    });
    document.getElementById("wkSave").addEventListener("click", async () => {
      const used = room.items.filter(x => x.status || x.note || x.photos.length);
      if (!used.length) return say("Mark at least one item first.");
      const files = [], items = used.map(x => ({ name: x.name, status: x.status, note: x.note.trim(), photos: x.photos.map(f => files.push(f) - 1) }));
      document.getElementById("wkSave").disabled = true;
      // Marked as sent once it's in the phone's outbox, so a page closed during the upload still shows it
      const name = room.name;
      await Companion.save({ kind: "room", title: `${W.KINDS[walk.kind]} walkthrough: ${name}`, text: JSON.stringify(items),
        meta: { walkKey: walk.key, walkKind: walk.kind, on: walk.on, address: walk.address, room: name } }, files,
      { kept: () => { if (!walk.done.includes(name)) walk.done.push(name); keep(walk); } });
      room = null;
      drawRooms();
    });
  }

  if (walk && walk.key) drawRooms(); else drawStart();
})();
