// Function Module: Move-in / move-out walkthrough (#1174). Lists the walkthroughs (from the Walkthrough phone app or
// typed here), lets a person mark items by hand, and drafts a condition report or the move-in next to the move-out.
// Logic in walkthrough.js.

/** Drafts the condition report for a walkthrough (id), or the comparison ("compare"); returns { title } or { error } */
window.draftWalkthrough = function draftWalkthrough(which = "compare") {
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${body}</div>`;
  const label = uid => journalExhibitLabel(uid) || "";
  if (which === "compare") {
    const { moveIn, moveOut } = Walkthrough.pair(caseData);
    if (!moveIn || !moveOut) return { error: "Record both a move-in and a move-out walkthrough first." };
    const title = `Move-in and move-out compared${moveOut.address ? `, ${moveOut.address}` : ""}`;
    createDraft("walkthrough-compare", title, wrap(Walkthrough.compareHtml(moveIn, moveOut, { exhibitName: label })));
    return { title };
  }
  const w = Walkthrough.find(caseData, which);
  if (!w) return { error: `No walkthrough ${which}.` };
  if (!w.rooms.length) return { error: "That walkthrough has no rooms yet." };
  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : {};
  const title = `${Walkthrough.KINDS[w.kind]} condition report, ${w.on}`;
  createDraft("walkthrough-report", title, wrap(Walkthrough.reportHtml(w, { name: ctx.activeParty || "", exhibitName: label })));
  return { title };
};

window.openWalkthrough = async function openWalkthrough() {
  const wrap = document.createElement("div");
  wrap.className = "walkthrough";
  const e = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const W = Walkthrough;
  let open = (W.list(caseData)[W.list(caseData).length - 1] || {}).id || "";
  const opt = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");

  const draw = () => {
    const list = W.list(caseData), { moveIn, moveOut } = W.pair(caseData);
    const changed = moveIn && moveOut ? W.compare(moveIn, moveOut).filter(r => r.changed) : [];
    const cur = list.find(w => w.id === open);
    wrap.innerHTML = `
      <p class="field-hint">The condition of a rental on the day you moved in or out, room by room. Do it on your phone with the <button type="button" class="btn-link" data-wk-phone>Walkthrough phone app</button> (a photo for each item), or fill it in here.</p>
      ${list.length ? `<ul class="wk-list">${list.map(w => { const c = W.counts(w); return `<li class="${w.id === open ? "is-open" : ""}"><button type="button" class="btn-link" data-wk-open="${e(w.id)}"><strong>${e(w.id)}</strong> ${e(W.KINDS[w.kind])}, ${e(w.on)}${w.address ? `, ${e(w.address)}` : ""}</button> <span class="wk-c">${c.rooms} room${c.rooms === 1 ? "" : "s"} · ${c.problems} not OK · ${c.photos} photo${c.photos === 1 ? "" : "s"}${w.source === "phone" ? " · phone" : ""}</span></li>`; }).join("")}</ul>` : `<p class="wk-empty">No walkthroughs yet.</p>`}
      ${changed.length ? `<p class="wk-changed">${changed.length} item${changed.length === 1 ? " has a problem" : "s have problems"} at move-out that weren't noted at move-in: ${e(changed.slice(0, 8).map(r => `${r.room} ${r.item.toLowerCase()}`).join(", "))}${changed.length > 8 ? "…" : ""}.</p>` : ""}
      <div class="wk-actions">${moveIn && moveOut ? `<button type="button" class="btn btn-primary" data-wk-draft="compare">Draft the move-in and move-out comparison</button>` : ""}${cur && cur.rooms.length ? ` <button type="button" class="btn" data-wk-draft="${e(cur.id)}">Draft the ${e(W.KINDS[cur.kind].toLowerCase())} condition report</button>` : ""}</div>
      ${cur ? `<h3 class="wk-h">${e(cur.id)}: ${e(W.KINDS[cur.kind])}, ${e(cur.on)}</h3>
        ${cur.rooms.map(r => `<details class="wk-room-box" open><summary>${e(r.name)}</summary><table class="wk-table"><tbody>${r.items.map(x => `<tr><td>${e(x.name)}</td>
          <td><select class="field-input" aria-label="${e(r.name)} ${e(x.name)}" data-wk-status data-room="${e(r.name)}" data-item="${e(x.name)}"><option value="">Not checked</option>${opt(W.STATUS, x.status)}</select></td>
          <td><input class="field-input" aria-label="${e(r.name)} ${e(x.name)} note" data-wk-note data-room="${e(r.name)}" data-item="${e(x.name)}" value="${e(x.note)}"></td>
          <td class="wk-ph">${x.photos.map(u => e(journalExhibitLabel(u) || "(removed)")).join(", ")}</td></tr>`).join("")}</tbody></table></details>`).join("")}
        <div class="wk-add-room"><label>Add a room <input class="field-input" data-wk-room placeholder="Kitchen"></label> <button type="button" class="btn" data-wk-add-room>Add the room</button> <button type="button" class="btn btn-link wk-del" data-wk-del="${e(cur.id)}">Remove this walkthrough</button></div>` : ""}
      <h3 class="wk-h">Start one here</h3>
      <div class="wk-new"><label>Which <select class="field-input" data-wk-new="kind">${opt(W.KINDS, "move-out")}</select></label>
        <label>Day <input type="date" class="field-input" data-wk-new="on"></label>
        <label>Address <input class="field-input" data-wk-new="address" placeholder="12 Oak St, Apt 3"></label>
        <button type="button" class="btn" data-wk-start>Start</button></div>`;
  };
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.hasAttribute("data-wk-status")) { const r = W.setItem(caseData, open, t.dataset.room, t.dataset.item, { status: t.value }); if (r.error) notify(r.error, "error"); else saveCaseState(); }
    else if (t.hasAttribute("data-wk-note")) { const r = W.setItem(caseData, open, t.dataset.room, t.dataset.item, { note: t.value }); if (r.error) notify(r.error, "error"); else saveCaseState(); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-wk-phone")) { openPhoneApps(); return; }
    if (b.dataset.wkOpen) { open = b.dataset.wkOpen; draw(); }
    else if (b.dataset.wkDraft) { const r = draftWalkthrough(b.dataset.wkDraft); if (r.error) notify(r.error, "error"); else { notify(`Drafted "${r.title}".`, "success"); wrap.closest("dialog")?.close(); } }
    else if (b.hasAttribute("data-wk-start")) {
      const v = k => wrap.querySelector(`[data-wk-new="${k}"]`).value;
      const r = W.start(caseData, { kind: v("kind"), on: v("on"), address: v("address") });
      if (r.walk) open = r.walk.id;
      done(r);
    } else if (b.hasAttribute("data-wk-add-room")) {
      const name = wrap.querySelector("[data-wk-room]").value.trim();
      if (!name) { notify("Type the room's name.", "error"); return; }
      done(W.addRoom(caseData, { walk: open, room: name, items: W.itemsFor(name).map(n => ({ name: n })) }));
    } else if (b.dataset.wkDel) {
      if (!(await confirmDialog({ title: "Remove this walkthrough?", message: "Its rooms and notes are taken out. Its photos stay in Evidence.", confirmLabel: "Remove" }))) return;
      W.remove(caseData, b.dataset.wkDel); open = ""; done();
    }
  });
  draw();
  const on = wrap.querySelector('[data-wk-new="on"]'); if (on && !on.value) on.value = DiscoveryResponse.todayIso();
  await openDialog({ title: "Move-in and move-out walkthrough", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
