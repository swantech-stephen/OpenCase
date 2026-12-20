// Function Module: Home inventory (#1107). Rooms and items with a photo or receipt each, totals, the printable list
// and copying lost items into a Property claim. Logic in home-inventory.js.
window.hiExhibitLabel = function hiExhibitLabel(uid) { const ex = CaseDocs.exhibits(caseData).find(e => journalExhibitUid(e) === uid); return ex ? (/^exhibit\b/i.test(String(ex.id)) ? String(ex.id) : `Ex. ${ex.id}`) : ""; };

/** Puts the inventory (or just the lost items) into a draft for printing */
window.draftHomeInventory = function draftHomeInventory(opts = {}) {
  const title = opts.lostOnly ? "Inventory of items lost" : "Home inventory";
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${HomeInventory.listHtml(caseData, { ...opts, exhibitId: hiExhibitLabel })}</div>`);
  saveCaseState();
  return { title };
};

/** Uploads photos or receipts; with an item id they become its proof, otherwise each photo starts a new item */
window.addHomeInventoryFiles = async function addHomeInventoryFiles(files, { itemId = "", room = "" } = {}) {
  if (!files?.length) return [];
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const made = [];
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, HomeInventory.TAG);
    const uid = journalExhibitUid(ex);
    if (itemId) HomeInventory.updateItem(caseData, itemId, { exhibitUid: uid });
    else { const r = HomeInventory.addItem(caseData, { room, what: String(ex.title || ex.name || "Item").replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 80), exhibitUid: uid }); if (r.item) made.push(r.item.id); }
  }
  saveCaseState(); renderAll();
  return itemId ? [itemId] : made;
};

window.renderHomeInventory = function renderHomeInventory(wrap, state) {
  const H = HomeInventory, e = esc, t = H.read(caseData), s = H.summary(caseData);
  const rooms = [...new Set([...H.ROOMS, ...t.items.map(x => x.room)])];
  const shown = t.items.filter(x => !state.room || x.room === state.room);
  const cell = (x, k, l, attrs = "") => `<label class="hi-field hi-field-${k}"><span>${l}</span><input class="field-input" data-hi="${k}" data-id="${e(x.id)}" value="${e(k === "price" ? (x.price ? (x.price / 100).toFixed(2) : "") : x[k])}" aria-label="${l} for ${e(x.what)}" ${attrs}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">List what you own before anything happens. A photo of each item (and its serial label) is the best proof. Walk the house with your phone: the <button type="button" class="btn-link" data-hi-phone>Home inventory phone app</button> takes a photo of each item and its label and sends it here.</p>
    <label class="hi-address">Property address <input class="field-input" data-hi-set="address" value="${e(t.address)}"></label>
    <p class="hi-summary">${s.count} item${s.count === 1 ? "" : "s"} · ${e(H.money(s.total))} paid${s.lost ? ` · <strong>${s.lost} marked lost (${e(H.money(s.lostTotal))})</strong>` : ""}</p>
    <div class="hi-rooms" role="group" aria-label="Rooms"><button type="button" class="btn btn-sm${state.room ? "" : " is-active"}" data-hi-room="">All</button>${rooms.map(r => `<button type="button" class="btn btn-sm${state.room === r ? " is-active" : ""}" data-hi-room="${e(r)}">${e(r)}${s.rooms[r] ? ` (${s.rooms[r].count})` : ""}</button>`).join("")}</div>
    <div class="hi-add"><input class="field-input" id="hiWhat" placeholder="Item, like 55-inch TV" aria-label="New item"><input class="field-input" id="hiPrice" inputmode="decimal" placeholder="Price paid ($)" aria-label="New item price"><input class="field-input" id="hiRoom" list="hiRoomList" value="${e(state.room)}" placeholder="Room" aria-label="New item room"><datalist id="hiRoomList">${rooms.map(r => `<option value="${e(r)}">`).join("")}</datalist><button type="button" class="btn btn-sm" data-hi-act="add">Add item</button>
      <label class="btn btn-sm">Add from photos<input type="file" accept="image/*" multiple hidden class="hi-photos" aria-label="Add items from photos"></label></div>
    <ul class="hi-list">${shown.map(x => `<li class="${x.lost ? "hi-lost" : ""}">
      <div class="hi-row"><strong>${e(x.id)}</strong>${cell(x, "what", "Item")}${cell(x, "brand", "Brand")}${cell(x, "model", "Model")}${cell(x, "serial", "Serial")}${cell(x, "boughtOn", "Bought", 'type="date"')}${cell(x, "price", "Price", 'inputmode="decimal"')}${cell(x, "qty", "Qty", 'inputmode="numeric"')}</div>
      <div class="hi-row hi-row-actions"><span class="hi-room">${e(x.room)}</span>${x.source === "phone" ? '<span class="hi-phone" title="Sent from the Home inventory phone app">phone</span>' : ""}${x.exhibitUid ? `<span class="hi-proof">${e(hiExhibitLabel(x.exhibitUid) || "Proof attached")}${(x.photos || []).length ? ` +${x.photos.length} photo${x.photos.length === 1 ? "" : "s"}` : ""}</span>` : `<label class="btn btn-sm">Add photo or receipt<input type="file" accept="image/*,application/pdf" hidden class="hi-proof-file" data-id="${e(x.id)}" aria-label="Photo or receipt for ${e(x.what)}"></label>`}
        <label class="hi-check"><input type="checkbox" data-hi-lost="${e(x.id)}"${x.lost ? " checked" : ""}> Lost or damaged</label><button type="button" class="btn btn-sm" data-hi-del="${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button></div></li>`).join("") || `<li class="hi-empty">No items${state.room ? " in this room" : ""} yet.</li>`}</ul>
    <div class="hi-actions"><button type="button" class="btn btn-primary" data-hi-act="print">Print inventory</button>${s.lost ? `<button type="button" class="btn" data-hi-act="print-lost">Print items lost</button><button type="button" class="btn" data-hi-act="claim">Copy lost items to Property claim</button>` : ""}</div>
    <div class="hi-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHomeInventory = async function openHomeInventory() {
  const H = HomeInventory, wrap = document.createElement("div"), state = { room: "" };
  wrap.className = "home-inventory";
  const draw = () => renderHomeInventory(wrap, state);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const el = ev.target;
    if (el.matches(".hi-photos")) { const ids = await addHomeInventoryFiles(el.files, { room: state.room }); notify(`Added ${ids.length} item${ids.length === 1 ? "" : "s"} from photos. Fill in what each one is.`, "info"); draw(); return; }
    if (el.matches(".hi-proof-file")) { await addHomeInventoryFiles(el.files, { itemId: el.dataset.id }); draw(); return; }
    if (el.dataset.hiLost) done(H.updateItem(caseData, el.dataset.hiLost, { lost: el.checked }));
    else if (el.dataset.hi) done(H.updateItem(caseData, el.dataset.id, { [el.dataset.hi]: el.value }));
    else if (el.dataset.hiSet) done(H.set(caseData, { [el.dataset.hiSet]: el.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-hi-phone")) { openPhoneApps(); return; }
    const v = id => wrap.querySelector(`#${id}`).value, act = b.dataset.hiAct;
    if (act === "add") done(H.addItem(caseData, { what: v("hiWhat"), price: v("hiPrice"), room: v("hiRoom") || state.room }));
    else if (act === "print" || act === "print-lost") { const r = draftHomeInventory({ lostOnly: act === "print-lost" }); notify(`Drafted "${r.title}".`, "success"); }
    else if (act === "claim") { const r = H.toPropertyClaim(caseData, window.PropertyClaim); if (done(r)) notify(r.added.length ? `Copied ${r.added.length} item${r.added.length === 1 ? "" : "s"} to Property claim.` : "Those items are already in Property claim.", "success"); }
    else if ("hiRoom" in b.dataset) { state.room = b.dataset.hiRoom; draw(); }
    else if (b.dataset.hiDel) done(H.remove(caseData, b.dataset.hiDel));
  });
  await openDialog({ title: "Home inventory", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
