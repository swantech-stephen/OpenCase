// Court day kit (#506): the window with the kit for one hearing, a picker for the others, and Print. The logic is in
// court-day.js.
const cdkToday = () => DiscoveryResponse.todayIso();
const cdkCaseTitle = () => { const i = caseData.caseInfo || {}; return i.caseName || [i.plaintiff, i.defendant].filter(Boolean).join(" v. "); };

/** The kit for the next hearing on or after date (YYYY-MM-DD), or the soonest from today */
window.courtDayKitFor = function courtDayKitFor(date = "") {
  const h = CourtDay.next(caseData, { today: cdkToday(), date });
  return h ? CourtDay.kit(caseData, h, { today: cdkToday() }) : null;
};

/** Ticks or unticks one thing to bring for a hearing (saved with the case) */
window.tickCourtDayItem = function tickCourtDayItem(key, item, on) {
  const h = HearingPrep.hearings(caseData).find(x => x.key === key);
  if (!h) return;
  CourtDay.setTick(caseData, h, item, on);
  saveCaseState();
};

/** A page image shrunk for a phone screen (at most 1600 px on its long side), as a JPEG blob; null with no image */
window.courtDayPageImage = async function courtDayPageImage(dataUrl) {
  if (!/^data:image\//i.test(String(dataUrl || ""))) return null;
  try {
    const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
  } catch { return null; }
};

/**
 * Sends one hearing to the Court day phone app (#1138): the packet (where, bring, outline, objections) as the app's
 * settings, and each exhibit's pages as images the phone keeps for no signal. Phones pick it up next time they open
 * the app with signal. onProgress(done, total) as pages go. Returns { pages, exhibits, phones } or { error }.
 */
window.sendCourtDayToPhone = async function sendCourtDayToPhone(key, { onProgress = null } = {}) {
  if (window.IS_DEMO) return { error: "Phone apps connect to SuperSuit running on your own computer, so the demo has none." };
  const h = HearingPrep.hearings(caseData).find(x => x.key === key);
  if (!h) return { error: "That hearing isn't on the court calendar." };
  const p = CourtDay.packet(caseData, h, { today: cdkToday(), caseTitle: cdkCaseTitle() });
  const all = CaseDocs.exhibits(caseData);
  const total = p.exhibits.reduce((n, e) => n + Math.min(e.pageCount, 60), 0);
  let done = 0;
  try {
    const cleared = await fetch("/api/companion/packet/court", { method: "DELETE" });
    if (!cleared.ok) return { error: (await cleared.json().catch(() => ({}))).error || `HTTP ${cleared.status}` };
    for (const e of p.exhibits) {
      const ex = all[e.index] || {};
      const pages = (Array.isArray(ex.pages) ? ex.pages : []).slice(0, 60);
      e.pages = [];
      for (const page of pages) {
        const blob = await courtDayPageImage(page && page.imageBase64);
        if (blob) {
          const r = await fetch("/api/companion/packet/court/file", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
          const out = await r.json().catch(() => ({}));
          if (!r.ok) return { error: out.error || `HTTP ${r.status}` };
          e.pages.push(out.id);
        }
        onProgress?.(++done, total);
      }
      // An exhibit with no page images (a text file) goes as its text
      if (!e.pages.length) e.text = pages.map(pg => pg && (pg.rawText || pg.textExtract || pg.extractedText || "")).join("\n\n").trim().slice(0, 4000);
      delete e.index; delete e.pageCount;
    }
    p.sentAt = new Date().toISOString();
    const r = await fetch("/api/companion/config/court", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { error: out.error || `HTTP ${r.status}` };
    const apps = await (await fetch("/api/companion/apps")).json().catch(() => ({ links: [] }));
    const phones = (apps.links || []).filter(l => l.app === "court").length;
    caseData.courtDay = caseData.courtDay || {};
    caseData.courtDay[h.key] = { ...(caseData.courtDay[h.key] || { checked: [] }), sentToPhone: p.sentAt };
    saveCaseState();
    return { pages: p.exhibits.reduce((n, e) => n + e.pages.length, 0), exhibits: p.exhibits.length, phones, outline: p.outline.length };
  } catch {
    return { error: "SuperSuit couldn't reach its server. Try again." };
  }
};

/** The kit in a new window, to print */
window.printCourtDayKit = function printCourtDayKit(key) {
  const h = HearingPrep.hearings(caseData).find(x => x.key === key);
  if (!h) return notify("That hearing isn't on the court calendar.", "error");
  const w = window.open("", "_blank");
  if (!w) return notify("Allow pop-ups to print the kit.", "error");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Court day: ${esc(h.title)}</title><style>
    body { font-family: Georgia, serif; font-size: 11.5pt; line-height: 1.45; margin: 0.7in; color: #111; }
    h1 { font-size: 16pt; margin: 0 0 4px; } h2 { font-size: 12.5pt; margin: 14px 0 4px; border-bottom: 1px solid #999; }
    ul.cdk-bring { list-style: none; padding-left: 0; } .cdk-note { font-size: 9.5pt; color: #444; margin-top: 16px; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>${CourtDay.html(CourtDay.kit(caseData, h, { today: cdkToday() }), { caseTitle: cdkCaseTitle() })}</body></html>`);
  w.document.close();
};

/** Notes sent from the Court day app for this hearing, newest first */
window.cdkNotesHtml = function cdkNotesHtml(key) {
  const notes = CourtDay.notes(caseData, key).reverse();
  if (!notes.length) return "";
  return `<details class="cdk-notes" open><summary>Notes from your phone (${notes.length})</summary><ul>${notes.map(n => `<li><time>${esc(n.at ? new Date(n.at).toLocaleString() : "")}</time>${n.helper ? ` <em>${esc(n.helper)}</em>` : ""} ${esc(n.text).replace(/\n/g, "<br>")}${n.nextDate ? `<br><strong>Next date:</strong> ${esc(DiscoveryResponse.formatDate(n.nextDate))}${n.nextWhat ? `, ${esc(n.nextWhat)}` : ""}` : ""}</li>`).join("")}</ul></details>`;
};

window.cdkSendToPhone = async function cdkSendToPhone(hearing, content) {
  const status = content.querySelector("[data-cdk-phone-status]");
  const btn = content.querySelector("[data-cdk-phone]");
  btn.disabled = true;
  status.textContent = "Getting it ready for your phone…";
  const out = await sendCourtDayToPhone(hearing.key, { onProgress: (n, t) => { status.textContent = `Sending the exhibits' pages: ${n} of ${t}…`; } });
  btn.disabled = false;
  if (out.error) { status.textContent = ""; return notify(out.error, "error"); }
  status.textContent = `Ready: ${out.exhibits} exhibit${out.exhibits === 1 ? "" : "s"} (${out.pages} page${out.pages === 1 ? "" : "s"})${out.outline ? ", the outline" : ""}, and the checklist. ${out.phones ? "Open Court day on your phone once with signal, before you leave, so it's kept there." : "Add Court day to your phone (Phone apps) and open it once with signal."}`;
  if (!out.phones && await confirmDialog({ title: "Add Court day to your phone?", message: "The hearing is ready. Add the Court day app to your phone from Phone apps, then open it once with signal before you leave.", confirmLabel: "Open Phone apps" })) {
    content.closest("dialog")?.close();
    openPhoneApps();
  }
};

window.openCourtDayKit = async function openCourtDayKit(date = "") {
  const content = document.createElement("div");
  content.className = "court-day";
  const list = HearingPrep.hearings(caseData, { today: cdkToday() });
  let picked = CourtDay.next(caseData, { today: cdkToday(), date }) || list[0] || null;
  const render = () => {
    if (!picked) {
      content.innerHTML = `<p>No hearings or trial dates on the court calendar from today on. Add one in Court &amp; clerk → Court calendar (type Hearing or Trial), then come back.</p>`;
      return;
    }
    content.innerHTML = `<div class="cdk-controls">
        <label>Hearing <select class="field-input" data-cdk-pick>${list.map((h, i) => `<option value="${i}"${h.key === picked.key ? " selected" : ""}>${esc(DiscoveryResponse.formatDate(h.date))}${h.time ? ` ${esc(h.time)}` : ""}: ${esc(h.title)}</option>`).join("")}</select></label>
        <button type="button" class="btn btn-primary" data-cdk-print>Print</button>
        <button type="button" class="btn" data-cdk-phone title="The hearing, the outline, the exhibits and common objections on your phone, ready with no signal">Send to my phone</button>
        ${HearingPrep.saved(caseData, picked) ? "" : `<button type="button" class="btn" data-cdk-prep>Make prep cards</button>`}
      </div><p class="cdk-phone-status" data-cdk-phone-status aria-live="polite">${caseData.courtDay?.[picked.key]?.sentToPhone ? `Sent to your phone ${esc(new Date(caseData.courtDay[picked.key].sentToPhone).toLocaleString())}.` : ""}</p>
      ${cdkNotesHtml(picked.key)}${CourtDay.html(CourtDay.kit(caseData, picked, { today: cdkToday() }), { caseTitle: cdkCaseTitle(), tickable: true })}`;
  };
  content.addEventListener("change", ev => {
    if (ev.target.matches("[data-cdk-pick]")) { picked = list[Number(ev.target.value)]; render(); }
    if (ev.target.matches("[data-cdk-tick]")) {
      const kit = CourtDay.kit(caseData, picked, { today: cdkToday() });
      tickCourtDayItem(picked.key, kit.bring[Number(ev.target.dataset.cdkTick)], ev.target.checked);
    }
  });
  content.addEventListener("click", ev => {
    if (ev.target.closest("[data-cdk-print]")) return printCourtDayKit(picked.key);
    if (ev.target.closest("[data-cdk-phone]")) return cdkSendToPhone(picked, content);
    if (ev.target.closest("[data-cdk-prep]")) { content.closest("dialog")?.close(); return openHearingPrep(); }
  });
  render();
  await openDialog({ title: "Court day kit", content, actions: [{ label: "Close", value: "close" }] });
};
