// Move-in / move-out walkthrough (#1174): the condition of a rental, room by room and item by item, on a given day,
// with photos. The Walkthrough phone app sends one room at a time (so a room saved is never lost); a person can also
// fill one in by hand. Builds a condition report and, with a move-in and a move-out of the same place, a side-by-side
// comparison of each item. It records what the person saw; it says nothing about who owes what. Kept as:
//
//   caseData.walkthroughs = [{ id: "W1", key, kind: "move-in"|"move-out", on, address, source, loggedAt,
//                              rooms: [{ name, items: [{ name, status, note, photos: [exhibit uid] }] }] }]
//
// key is the phone's id for the walkthrough, so each room it sends joins the same one. Pure logic with no DOM code,
// shared by the browser (window.Walkthrough) and the tests.
// The rooms, items and statuses live in companion-apps.js (WALK), which the phone app also loads.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./companion-apps"));
  else root.Walkthrough = factory(root.CompanionApps);
})(typeof self !== "undefined" ? self : this, function (CompanionApps) {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");

  const { KINDS, STATUS, COMMON, ROOMS, itemsFor } = CompanionApps.WALK;

  const list = caseData => (caseData && Array.isArray(caseData.walkthroughs) ? caseData.walkthroughs : []);
  const store = caseData => { if (!Array.isArray(caseData.walkthroughs)) caseData.walkthroughs = []; return caseData.walkthroughs; };
  const nextId = l => `W${l.reduce((m, x) => Math.max(m, Number(String(x.id || "").slice(1)) || 0), 0) + 1}`;
  const find = (caseData, id) => list(caseData).find(w => w.id === id || (w.key && w.key === id)) || null;

  const cleanItem = x => {
    const it = { name: str(x && x.name).slice(0, 80), status: STATUS[x && x.status] ? x.status : "", note: str(x && x.note).slice(0, 1000), photos: [] };
    if (Array.isArray(x && x.photos)) it.photos = x.photos.map(str).filter(Boolean).slice(0, 20);
    return it;
  };

  /** Starts a walkthrough: { kind, on, address, key?, source?, loggedAt? } → { walk } or { error } */
  function start(caseData, { kind, on, address = "", key = "", source = "", loggedAt = "" } = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    if (!KINDS[kind]) return { error: "Is it a move-in or a move-out walkthrough? (kind: move-in or move-out)" };
    if (!ISO.test(str(on))) return { error: "What day was it? (YYYY-MM-DD)" };
    const l = store(caseData);
    const walk = { id: nextId(l), kind, on: str(on), address: str(address).slice(0, 300), rooms: [] };
    if (str(key)) walk.key = str(key).slice(0, 60);
    if (source === "phone") { walk.source = "phone"; if (str(loggedAt)) walk.loggedAt = str(loggedAt).slice(0, 40); }
    l.push(walk);
    return { walk };
  }

  /**
   * Adds or replaces a room: { walk (id or phone key), room, items: [{ name, status, note, photos }] }. From the phone,
   * { key, kind, on, address } starts the walkthrough if it doesn't exist yet. Items keep the photos they had when a
   * room is sent again with fewer. Returns { walk, room } or { error }.
   */
  function addRoom(caseData, { walk: wid = "", key = "", kind, on, address, room, items = [], source = "", loggedAt = "" } = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const name = str(room).slice(0, 80);
    if (!name) return { error: "Which room?" };
    let walk = find(caseData, wid || key);
    if (!walk) {
      if (wid && !key) return { error: `No walkthrough ${wid}.` };
      const made = start(caseData, { kind, on, address, key: key || wid, source, loggedAt });
      if (made.error) return made;
      walk = made.walk;
    } else if (str(address) && !walk.address) walk.address = str(address).slice(0, 300);
    const clean = (Array.isArray(items) ? items : []).map(cleanItem).filter(x => x.name).slice(0, 40);
    if (!clean.length) return { error: "Check at least one item in the room." };
    const old = walk.rooms.find(r => r.name.toLowerCase() === name.toLowerCase());
    const r = { name, items: clean.map(x => { const was = old && old.items.find(o => o.name.toLowerCase() === x.name.toLowerCase()); return was && !x.photos.length && was.photos.length ? { ...x, photos: was.photos } : x; }) };
    if (old) walk.rooms[walk.rooms.indexOf(old)] = r; else walk.rooms.push(r);
    return { walk, room: r };
  }

  /** Sets one item's status, note or photos by hand: (caseData, walkId, room, item, { status, note, photos }) */
  function setItem(caseData, walkId, room, item, fields = {}) {
    const walk = find(caseData, walkId);
    if (!walk) return { error: `No walkthrough ${walkId}.` };
    let r = walk.rooms.find(x => x.name.toLowerCase() === str(room).toLowerCase());
    if (!r) { if (!str(room)) return { error: "Which room?" }; r = { name: str(room).slice(0, 80), items: [] }; walk.rooms.push(r); }
    let it = r.items.find(x => x.name.toLowerCase() === str(item).toLowerCase());
    if (!it) { if (!str(item)) return { error: "Which item?" }; it = cleanItem({ name: item }); r.items.push(it); }
    if ("status" in fields) { if (fields.status && !STATUS[fields.status]) return { error: `Status is one of: ${Object.keys(STATUS).join(", ")}.` }; it.status = fields.status || ""; }
    if ("note" in fields) it.note = str(fields.note).slice(0, 1000);
    if (Array.isArray(fields.photos)) it.photos = fields.photos.map(str).filter(Boolean).slice(0, 20);
    return { walk, room: r, item: it };
  }
  function remove(caseData, id) {
    const l = list(caseData), w = find(caseData, id);
    if (!w) return false;
    l.splice(l.indexOf(w), 1);
    return true;
  }

  /** Counts for a walkthrough: { rooms, items, checked, problems, photos } */
  function counts(walk) {
    const items = (walk && walk.rooms || []).flatMap(r => r.items);
    return { rooms: (walk && walk.rooms || []).length, items: items.length, checked: items.filter(x => x.status).length,
      problems: items.filter(x => x.status && x.status !== "ok").length, photos: items.reduce((n, x) => n + x.photos.length, 0) };
  }

  /** The latest move-in and move-out (of the same address when one is given): { moveIn, moveOut } */
  function pair(caseData, { address = "" } = {}) {
    const same = w => !str(address) || str(w.address).toLowerCase() === str(address).toLowerCase();
    const latest = kind => list(caseData).filter(w => w.kind === kind && same(w)).sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0))[0] || null;
    const moveOut = latest("move-out");
    const moveIn = moveOut && moveOut.address ? (list(caseData).filter(w => w.kind === "move-in" && str(w.address).toLowerCase() === str(moveOut.address).toLowerCase()).sort((a, b) => (a.on < b.on ? 1 : -1))[0] || latest("move-in")) : latest("move-in");
    return { moveIn, moveOut };
  }

  /**
   * Each room and item in either walkthrough, side by side: [{ room, item, in, out, changed }], where in and out are
   * the item ({ status, note, photos }) or null. changed: it was OK (or unchecked) at move-in and isn't at move-out.
   */
  function compare(moveIn, moveOut) {
    const rows = [], seen = new Set();
    const roomsOf = w => (w && w.rooms) || [];
    const look = (w, room, item) => { const r = roomsOf(w).find(x => x.name.toLowerCase() === room.toLowerCase()); return (r && r.items.find(x => x.name.toLowerCase() === item.toLowerCase())) || null; };
    [...roomsOf(moveIn), ...roomsOf(moveOut)].forEach(r => r.items.forEach(it => {
      const k = `${r.name.toLowerCase()}|${it.name.toLowerCase()}`;
      if (seen.has(k)) return;
      seen.add(k);
      const a = look(moveIn, r.name, it.name), b = look(moveOut, r.name, it.name);
      rows.push({ room: r.name, item: it.name, in: a, out: b, changed: !!(b && b.status && b.status !== "ok" && (!a || !a.status || a.status === "ok")) });
    }));
    return rows;
  }

  const photoText = (x, name) => (x && x.photos.length ? ` (${x.photos.map(p => esc(name ? name(p) || "photo" : "photo")).join(", ")})` : "");
  const cell = (x, name) => (x ? `${esc(STATUS[x.status] || "Not checked")}${x.note ? `: ${esc(x.note)}` : ""}${photoText(x, name)}` : "Not checked");

  /** A condition report for one walkthrough. exhibitName(uid) names a photo's exhibit (optional). */
  function reportHtml(walk, { name = "", exhibitName = null } = {}) {
    if (!walk) return "";
    const c = counts(walk);
    const rooms = walk.rooms.map(r => `<h3>${esc(r.name)}</h3><table style="width:100%; border-collapse:collapse" border="1" cellpadding="4"><thead><tr><th>Item</th><th>Condition</th></tr></thead><tbody>${r.items.map(x => `<tr><td>${esc(x.name)}</td><td>${cell(x, exhibitName)}</td></tr>`).join("")}</tbody></table>`).join("\n");
    return `<h2 style="text-align:center">${esc(KINDS[walk.kind].toUpperCase())} CONDITION REPORT</h2>
<p>Address: ${esc(walk.address) || "[address]"}<br>Date of the walkthrough: ${esc(longDate(walk.on))}${walk.source === "phone" ? `<br>Recorded room by room on a phone${walk.loggedAt ? `, starting ${esc(walk.loggedAt.replace("T", " ").slice(0, 16))}` : ""}.` : ""}</p>
<p>${c.rooms} room${c.rooms === 1 ? "" : "s"}, ${c.checked} item${c.checked === 1 ? "" : "s"} checked, ${c.problems} noted as not OK, ${c.photos} photo${c.photos === 1 ? "" : "s"}.</p>
${rooms || "<p>No rooms yet.</p>"}
<p>I made this record on the date above by walking through the home.</p>${name ? `<p>${esc(name)}</p>` : ""}`;
  }

  /** Move-in next to move-out, item by item, with the items that changed listed first */
  function compareHtml(moveIn, moveOut, { exhibitName = null } = {}) {
    const rows = compare(moveIn, moveOut);
    const changed = rows.filter(r => r.changed);
    const tr = r => `<tr><td>${esc(r.room)}</td><td>${esc(r.item)}</td><td>${cell(r.in, exhibitName)}</td><td>${cell(r.out, exhibitName)}</td></tr>`;
    const head = `<thead><tr><th>Room</th><th>Item</th><th>Move-in${moveIn ? ` (${esc(longDate(moveIn.on))})` : ""}</th><th>Move-out${moveOut ? ` (${esc(longDate(moveOut.on))})` : ""}</th></tr></thead>`;
    return `<h2 style="text-align:center">MOVE-IN AND MOVE-OUT CONDITION COMPARED</h2>
<p>Address: ${esc((moveOut && moveOut.address) || (moveIn && moveIn.address)) || "[address]"}</p>
${changed.length ? `<h3>Items with a problem at move-out that wasn't noted at move-in (${changed.length})</h3><table style="width:100%; border-collapse:collapse" border="1" cellpadding="4">${head}<tbody>${changed.map(tr).join("")}</tbody></table>` : `<p>No item has a problem at move-out that wasn't noted at move-in.</p>`}
<h3>Every item</h3>
<table style="width:100%; border-collapse:collapse" border="1" cellpadding="4">${head}<tbody>${rows.map(tr).join("") || `<tr><td colspan="4">No items yet.</td></tr>`}</tbody></table>`;
  }

  return { KINDS, STATUS, ROOMS, COMMON, itemsFor, list, find, start, addRoom, setItem, remove, counts, pair, compare, reportHtml, compareHtml };
});
