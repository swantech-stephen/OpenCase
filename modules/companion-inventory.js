// Home inventory, a companion app (#1191), served at /companion/companion-inventory.js for companion.html. Walk the
// home with the phone: pick a room, photograph each item (and its serial label or the receipt), and note what it is,
// when it was bought and what it cost. Each item is sent on its own; accepting it in SuperSuit adds it to Home
// inventory with its photos as evidence. The rooms come with the app's settings (the ones Home inventory already
// uses); rooms added here and the items sent from this phone are kept here, so the totals by room work with no
// signal. Not imported in modules/index.js.
(function () {
  const box = document.getElementById("cpApp");
  const store = `companion-${Companion.token}`;
  const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`${store}-${k}`)) || fallback; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(`${store}-${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const USUAL = ["Living room", "Kitchen", "Bedroom", "Bathroom", "Garage", "Office", "Basement", "Outdoors"];
  const SHOTS = { item: "Photo of the item", label: "Serial or model label", receipt: "Receipt" };
  const money = c => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  let caseRooms = read("case-rooms", []);   // from SuperSuit
  let myRooms = read("rooms", []);          // added on this phone
  // Kept under "items": "sent" is the key the phone page keeps its own list of what was sent under, and sharing it
  // wiped that list on every save. Items an older copy kept there are picked up once.
  let sent = read("items", null) || read("sent", []).filter(x => x && typeof x.what === "string" && typeof x.room === "string");              // [{ room, what, cents, qty }] sent from this phone
  let room = read("room", "");
  let files = [];                           // [{ kind, file }]

  const rooms = () => [...new Set([...USUAL, ...caseRooms, ...myRooms])];
  const totals = r => sent.filter(x => !r || x.room === r).reduce((t, x) => ({ n: t.n + x.qty, c: t.c + x.cents * x.qty }), { n: 0, c: 0 });

  box.innerHTML = `
    <div id="hvRooms" class="hv-rooms" role="radiogroup" aria-label="Room"></div>
    <div class="sc-row hv-newroom"><input type="text" id="hvRoomName" maxlength="60" autocomplete="off" placeholder="Another room (Attic, Shed…)" aria-label="Another room"><button type="button" id="hvRoomAdd" class="phone-upload-button">Add room</button></div>
    <p id="hvTotal" class="hv-total"></p>
    <div id="hvForm">
      <label class="sc-field">What is it <input type="text" id="hvWhat" maxlength="160" autocomplete="off" placeholder="55-inch TV, couch, drill"></label>
      <div class="hv-two"><label class="sc-field">Brand <input type="text" id="hvBrand" maxlength="80" autocomplete="off"></label><label class="sc-field">Model <input type="text" id="hvModel" maxlength="80" autocomplete="off"></label></div>
      <label class="sc-field">Serial number (optional) <input type="text" id="hvSerial" maxlength="80" autocomplete="off"></label>
      <div class="hv-two"><label class="sc-field">When you got it <input type="month" id="hvBought"></label><label class="sc-field">How many <input type="number" id="hvQty" min="1" max="9999" value="1" inputmode="numeric"></label></div>
      <label class="sc-field">What you paid, each (a guess is fine) <input type="text" id="hvPrice" inputmode="decimal" autocomplete="off" placeholder="$"></label>
      <div class="hv-shots">${Object.entries(SHOTS).map(([k, l]) => `<label class="phone-upload-button hv-shot" data-hv-shot="${k}"><span>${esc(l)}</span><input type="file" accept="image/*" capture="environment" hidden data-kind="${k}"></label>`).join("")}</div>
      <p id="hvCount" class="phone-upload-note" hidden></p>
      <label class="sc-field">Notes (optional) <textarea id="hvNote" rows="2" maxlength="2000"></textarea></label>
      <p id="hvError" class="phone-upload-note" role="alert" hidden></p>
      <button type="button" id="hvSave" class="phone-upload-button phone-upload-primary">Save item</button>
    </div>
    <ul id="hvSent" class="hv-sent" aria-label="Items sent from this room"></ul>
    <p class="phone-upload-note">A photo of each item, and of its label, is the best proof you owned it. Prices are what you paid, as you enter them.</p>`;
  const $ = id => document.getElementById(id);
  const say = msg => { $("hvError").textContent = msg; $("hvError").hidden = !msg; };

  function drawRooms() {
    if (!room || !rooms().includes(room)) room = rooms()[0];
    $("hvRooms").innerHTML = rooms().map(r => { const t = totals(r); return `<label class="ex-choice"><input type="radio" name="hvRoom" value="${esc(r)}"${r === room ? " checked" : ""}><span>${esc(r)}${t.n ? ` <em>${t.n}</em>` : ""}</span></label>`; }).join("");
    const all = totals(""), here = totals(room);
    $("hvTotal").textContent = all.n ? `${room}: ${here.n} item${here.n === 1 ? "" : "s"}${here.c ? `, ${money(here.c)}` : ""} · All rooms: ${all.n}${all.c ? `, ${money(all.c)}` : ""}` : `${room}: nothing yet. Start with the most expensive things.`;
    const list = sent.filter(x => x.room === room).slice(-30).reverse();
    $("hvSent").innerHTML = list.map(x => `<li>${x.qty > 1 ? `${x.qty} × ` : ""}${esc(x.what)}${x.cents ? ` <span>${esc(money(x.cents * x.qty))}</span>` : ""}</li>`).join("");
  }
  const counted = () => {
    for (const el of box.querySelectorAll("[data-hv-shot]")) el.classList.toggle("is-done", files.some(f => f.kind === el.dataset.hvShot));
    $("hvCount").textContent = files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} attached ✓` : "";
    $("hvCount").hidden = !files.length;
  };

  $("hvRooms").addEventListener("change", ev => { if (ev.target.name === "hvRoom") { room = ev.target.value; write("room", room); drawRooms(); } });
  $("hvRoomAdd").addEventListener("click", () => {
    const name = $("hvRoomName").value.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!name) return;
    if (!rooms().some(r => r.toLowerCase() === name.toLowerCase())) { myRooms = [...myRooms, name].slice(-40); write("rooms", myRooms); }
    room = rooms().find(r => r.toLowerCase() === name.toLowerCase());
    write("room", room);
    $("hvRoomName").value = "";
    drawRooms();
  });
  box.addEventListener("change", ev => {
    const el = ev.target;
    if (!el.dataset.kind) return;
    const f = el.files[0]; el.value = "";
    if (!f) return;
    if (files.length >= 4) return say("Four photos at most for one item.");
    const name = `${SHOTS[el.dataset.kind]} ${files.filter(x => x.kind === el.dataset.kind).length + 1}.${(f.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`;
    files.push({ kind: el.dataset.kind, file: new File([f], name, { type: f.type || "image/jpeg" }) });
    counted();
  });
  box.addEventListener("input", () => say(""));
  $("hvSave").addEventListener("click", async () => {
    const what = $("hvWhat").value.trim();
    if (!what) return say("Say what the item is, even a word or two.");
    const qty = Math.max(1, Math.min(9999, Math.round(Number($("hvQty").value) || 1)));
    const price = $("hvPrice").value.trim(), cents = CompanionApps.receiptCents(price);
    if (price && !cents) return say("The price should be a number, like 450 or 89.99.");
    const key = `i-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const meta = { key, room, what, brand: $("hvBrand").value.trim(), model: $("hvModel").value.trim(), serial: $("hvSerial").value.trim(),
      boughtOn: $("hvBought").value ? `${$("hvBought").value}-01` : "", price: cents ? (cents / 100).toFixed(2) : "", qty: String(qty) };
    const item = { kind: "inventory", title: `${room}: ${qty > 1 ? `${qty} × ` : ""}${what}`, text: $("hvNote").value.trim(), meta };
    const sending = files.map(f => f.file);
    files = []; counted();
    for (const id of ["hvWhat", "hvBrand", "hvModel", "hvSerial", "hvBought", "hvPrice", "hvNote"]) $(id).value = "";
    $("hvQty").value = "1";
    sent = [...sent, { room, what, cents, qty }].slice(-500);
    write("items", sent);
    drawRooms();
    $("hvSave").disabled = true;
    await Companion.save(item, sending);
    $("hvSave").disabled = false;
    $("hvWhat").focus();
  });

  // The rooms Home inventory already uses, kept for when there's no signal
  fetch(`/api/a/${Companion.token}/ping`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out || !out.config || !Array.isArray(out.config.rooms)) return;
    caseRooms = out.config.rooms;
    write("case-rooms", caseRooms);
    drawRooms();
  }).catch(() => {});
  drawRooms();
  counted();
})();
