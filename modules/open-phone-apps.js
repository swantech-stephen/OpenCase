// Function Module: the Phone apps window (issue #1134). Every companion app in one place: what each is for, add it to
// a phone (a QR code), which phones have it and turn one off; and what the phones sent, to accept into the case or
// dismiss. The logic is in companion-inbox.js and companion-apps.js; the server side in companion-server.js.

/** The reader a scan was marked for on the phone ("What is it?"), if this build has it */
window.paScanReader = function paScanReader(it) {
  const k = it && it.meta && window.DocKinds ? DocKinds.byKind(it.meta.readAs) : null;
  return k && typeof window[k.open] === "function" ? k : null;
};

const paWhen = s => { const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? s : `${String(s).replace(" ", "T")}Z`); return isNaN(d) ? "" : d.toLocaleString(); };

/** The QR code and address for one phone's link, with what to do if the phone can't reach it */
window.phoneAppLinkHtml = async function phoneAppLinkHtml(link, info) {
  let svg = "";
  try { await loadQrLibrary(); const qr = qrcode(0, "M"); qr.addData(link.url); qr.make(); svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { /* the address still shows */ }
  const hints = [];
  const app = CompanionApps.find(link.app);
  if (app && app.perLink) {
    // A witness's one-time link: sent by text or email, opened once in their browser, nothing to install
    if (info.loopbackOnly || info.noNetwork || info.reachable === false) hints.push("Their phone can't reach this address yet. Open Phone upload on the toolbar and press Let my phone connect, or set PUBLIC_URL on the server. If they aren't on the same network as this computer, the link only works once SuperSuit can be reached from the internet.");
    return `<div class="pa-qr">
      ${svg ? `<div class="phone-qr-code" aria-label="QR code for the link">${svg}</div>` : ""}
      <div class="phone-qr-url">${esc(link.url)}</div>
      <p><button type="button" class="btn btn-sm" onclick="navigator.clipboard.writeText(${esc(JSON.stringify(link.url))}).then(() => notify('Link copied. Send it to them by text or email.', 'success'))">Copy the link</button> Send it by text or email, or let them scan the code.</p>
      ${hints.map(h => `<p class="field-hint">${esc(h)}</p>`).join("")}
      <p class="field-hint">Anyone with this link can see these questions and send answers to this case until it ends, so send it only to them. What they send waits in Phone apps for you to add.</p>
    </div>`;
  }
  if (info.loopbackOnly || info.noNetwork || info.reachable === false) hints.push("Your phone can't reach this address yet. Open Phone upload on the toolbar and press Let my phone connect, or set PUBLIC_URL on the server.");
  if (!info.secure && info.phoneCert) hints.push("The first time, the phone page shows how to trust this computer's SuperSuit certificate. After that it switches to https by itself, so the app installs and opens with no signal.");
  else if (!info.secure) hints.push("This address isn't https, so phones only add a shortcut: the app won't install or open with no signal. What's saved on the phone is still kept there until it's sent.");
  return `<div class="pa-qr">
      ${svg ? `<div class="phone-qr-code" aria-label="QR code for the link">${svg}</div>` : ""}
      <div class="phone-qr-url">${esc(link.url)}</div>
      <p>Scan it with the phone's camera, then install it (Install app, or Share → Add to Home Screen).</p>
      ${hints.map(h => `<p class="field-hint">${esc(h)}</p>`).join("")}
      <p class="field-hint">Anyone with this link can send to this case, so keep it to that phone. What it sends waits here for you to accept.</p>
    </div>`;
};

/** A witness statement from a phone, in a line: how many answers, and whether they signed */
window.paStatementLine = function paStatementLine(it) {
  let n = 0;
  try { n = (JSON.parse(it.text || "{}").answers || []).filter(x => x && String(x.a || "").trim()).length; } catch { n = 0; }
  const m = it.meta || {};
  return `${n} answer${n === 1 ? "" : "s"}${m.signed === "yes" ? `, signed by ${m.signer || "the witness"} on ${m.signedOn || "?"} at ${m.place || "?"}` : ", not signed"}.`;
};

/** A Phone sweep batch in a line: how many files, and which batch of how many */
window.paSweepLine = function paSweepLine(it) {
  const m = it.meta || {};
  const n = (it.files || []).length;
  return `${n} file${n === 1 ? "" : "s"}${Number(m.batches) > 1 ? `, batch ${m.batch} of ${m.batches} (${m.picked} in all)` : ""}. The AI looks through every batch of this sweep together, and you tick what to add.`;
};

/** Offers to put the deadline a served paper starts on the calendar, with how it was counted */
window.paOfferDeadline = async function paOfferDeadline(d) {
  if (!d) return;
  const date = d.kind === "date";
  const ok = await confirmDialog({ title: date ? "Add this court date?" : "Add this deadline?", message: `${d.what}: ${date ? "" : "due "}${DeadlineRules.pretty(d.due)}.\n\n${d.steps.join("\n")}`, confirmLabel: "Add to the calendar" });
  if (ok && addServiceDeadline(d)) notify(`Added to the calendar: ${d.what}, ${date ? "" : "due "}${DeadlineRules.pretty(d.due)}.`, "success");
};

window.openPhoneApps = async function openPhoneApps() {
  if (window.IS_DEMO) { notify("Phone apps connect to SuperSuit running on your own computer, so the demo has none.", "info"); return; }
  const box = document.createElement("div");
  box.className = "phone-apps";
  let state = { apps: [], links: [], hubs: [] }, inbox = { items: [], files: [] }, shown = null, hubEdit = null;
  // The settings an app's phones read from the case (the same for its own link and for a Phone apps home)
  const repairProblems = () => ({ problems: TenantRepairs.read(caseData).problems.filter(p => !p.fixedOn).map(p => ({ id: p.id, what: p.what, room: p.room, key: p.key })) });
  // The farm's fields, animals on hand and the products used before (newest first), for the Farm log app
  const farmConfig = () => {
    const f = FarmLogs.state(caseData), seen = new Map();
    const pests = typeof PesticideRecords !== "undefined" ? PesticideRecords.read(caseData).applications : [];
    const used = [...f.fieldLog.filter(e => e.product).map(e => ({ name: e.product, epaReg: e.epaReg, use: "field", on: e.date })), ...pests.map(a => ({ name: a.product, epaReg: a.epaReg, use: "field", on: a.on })),
      ...f.treatments.map(t => ({ name: t.product, epaReg: "", use: "animal", on: t.date }))].sort((a, b) => String(b.on).localeCompare(String(a.on)));
    for (const p of used) { const k = `${p.use}|${p.name.toLowerCase()}`; if (!seen.has(k)) seen.set(k, { name: p.name, epaReg: p.epaReg || "", use: p.use }); else if (!seen.get(k).epaReg && p.epaReg) seen.get(k).epaReg = p.epaReg; }
    return { fields: f.fields.map(x => ({ id: x.id, name: x.name, acres: x.acres })), animals: FarmLogs.animals(caseData).map(a => ({ id: a.id, tag: a.tag, species: a.species })), products: [...seen.values()].slice(0, 60) };
  };
  const inventoryRooms = () => ({ rooms: HomeInventory.rooms(caseData), address: HomeInventory.read(caseData).address });
  const configFor = id => (id === "inventory" ? inventoryRooms() : id === "quicklog" ? { buttons: quickLogButtons() } : id === "recorder" ? { state: lawId() } : id === "mileage" ? { vehicles: mileageVehicles() } : id === "exchange" ? parentingNames() : id === "card" ? CaseCard.build(caseData) : id === "repairs" ? repairProblems() : id === "farmlog" ? farmConfig() : id === "sweep" ? phoneSweepConfig() : id === "care" ? { providers: CareVisits.providers(caseData) } : id === "answers" ? questionsForPhone() : id === "stand" ? standConfig() : undefined);
  const configsFor = ids => Object.fromEntries(ids.map(id => [id, configFor(id)]).filter(([, c]) => c));

  const load = async () => {
    try { const r = await fetch("/api/companion/apps"); if (r.ok) state = await r.json(); } catch { /* offline */ }
    // The Recorder's note on recording laws follows the case's state, if that changed since the phone was added
    const st = CompanionApps.cleanConfig("recorder", { state: lawId() }).state;
    if (state.links.some(l => l.app === "recorder" && l.config && l.config.state !== st)) {
      fetch("/api/companion/config/recorder", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: st }) }).catch(() => {});
    }
    // Mileage offers the case's vehicles; keep phones' lists current
    const cars = mileageVehicles();
    if (state.links.some(l => l.app === "mileage" && JSON.stringify((l.config && l.config.vehicles) || []) !== JSON.stringify(cars))) {
      fetch("/api/companion/config/mileage", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vehicles: cars }) }).catch(() => {});
    }
    // The Exchange log says whose time it was by the parents' names; keep phones' copies current
    const names = CompanionApps.cleanConfig("exchange", parentingNames());
    if (state.links.some(l => l.app === "exchange" && JSON.stringify(l.config || {}) !== JSON.stringify(names))) {
      fetch("/api/companion/config/exchange", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(names) }).catch(() => {});
    }
    // Repairs lists the problems already in Tenant repairs, so a report or visit can name one
    const probs = CompanionApps.cleanConfig("repairs", repairProblems());
    if (state.links.some(l => l.app === "repairs" && JSON.stringify(l.config || {}) !== JSON.stringify(probs))) {
      fetch("/api/companion/config/repairs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(probs) }).catch(() => {});
    }
    // Home inventory offers the rooms already used; keep phones' lists current
    const inv = CompanionApps.cleanConfig("inventory", inventoryRooms());
    if (state.links.some(l => l.app === "inventory" && JSON.stringify(l.config || {}) !== JSON.stringify(inv))) {
      fetch("/api/companion/config/inventory", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(inv) }).catch(() => {});
    }
    // Farm log offers the farm's fields, animals and products; keep phones' copies current
    const farm = CompanionApps.cleanConfig("farmlog", farmConfig());
    if (state.links.some(l => l.app === "farmlog" && JSON.stringify(l.config || {}) !== JSON.stringify(farm))) {
      fetch("/api/companion/config/farmlog", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(farm) }).catch(() => {});
    }
    // Phone sweep keeps only what's in the case's dates; keep phones' copies current
    const sweep = CompanionApps.cleanConfig("sweep", phoneSweepConfig());
    if (state.links.some(l => l.app === "sweep" && JSON.stringify(l.config || {}) !== JSON.stringify(sweep))) {
      fetch("/api/companion/config/sweep", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sweep) }).catch(() => {});
    }
    // Care visits offers the providers already in the case; keep phones' lists current
    const care = CompanionApps.cleanConfig("care", { providers: CareVisits.providers(caseData) });
    if (state.links.some(l => l.app === "care" && JSON.stringify(l.config || {}) !== JSON.stringify(care))) {
      fetch("/api/companion/config/care", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(care) }).catch(() => {});
    }
    // Answers lists the open questions; keep phones' copies current
    syncQuestionsToPhone(state);
    try { inbox = await fetchCompanionInbox(); } catch { inbox = { items: [], files: [] }; }
  };
  const fileOf = id => inbox.files.find(f => f.id === id);
  const itemHtml = it => {
    const app = CompanionApps.find(it.app);
    const pics = it.files.map(fileOf).filter(f => f && /^image\//.test(f.type)).slice(0, 4);
    return `<li class="pa-item" data-id="${it.id}">
      <div class="pa-item-head"><span class="pa-app">${esc(app ? `${app.icon} ${app.name}` : it.app)}</span> <strong>${esc(it.title || "(untitled)")}</strong>${it.meta && it.meta.helper ? ` <span class="pa-helper-tag">from ${esc(it.meta.helper)}</span>` : ""}</div>
      ${it.text && it.kind !== "statement" && it.kind !== "room" && it.kind !== "sweep" ? `<p class="pa-item-text">${esc(it.text.length > 600 ? `${it.text.slice(0, 600)}…` : it.text)}</p>` : ""}
      ${it.kind === "mail" ? `<p class="pa-item-text">${esc(CompanionApps.mailLine(it))}</p>` : ""}
      ${it.kind === "diary" ? `<p class="pa-item-text">${esc(CompanionApps.diaryLine(it))}</p>` : ""}
      ${it.kind === "room" ? `<p class="pa-item-text">${esc(CompanionApps.roomLine(it))}</p>` : ""}
      ${it.kind === "call" ? `<p class="pa-item-text">${esc(CompanionApps.callLine(it))}</p>` : ""}
      ${it.kind === "farm" ? `<p class="pa-item-text">${esc(CompanionApps.farmLine(it))}</p>` : ""}
      ${it.kind === "repair" ? `<p class="pa-item-text">${esc(CompanionApps.repairLine(it))}</p>` : ""}
      ${it.kind === "inventory" ? `<p class="pa-item-text">${esc(CompanionApps.inventoryLine(it))}</p>` : ""}
      ${it.kind === "punch" ? `<p class="pa-item-text">${esc(CompanionApps.punchLine(it))}</p>` : ""}
      ${it.kind === "exchange" ? `<p class="pa-item-text">${esc(CompanionApps.exchangeLine(it, parentingNames()))}</p>` : ""}
      ${it.kind === "trip" ? `<p class="pa-item-text">${esc(CompanionApps.tripLine(it))}</p>` : ""}
      ${it.kind === "sweep" ? `<p class="pa-item-text">${esc(paSweepLine(it))}</p>` : ""}
      ${it.kind === "receipt" ? `<p class="pa-item-text">${esc(CompanionApps.receiptLine(it))}</p>` : ""}
      ${it.kind === "statement" ? `<p class="pa-item-text">${esc(paStatementLine(it))}</p>` : ""}
      ${it.kind === "note" && it.meta ? `<p class="pa-item-text">${esc([it.meta.hearingTitle ? `At ${it.meta.hearingTitle}` : "", it.meta.nextDate ? `next date ${it.meta.nextDate}${it.meta.nextWhat ? ` (${it.meta.nextWhat})` : ""}` : ""].filter(Boolean).join("; "))}</p>` : ""}
      ${it.meta && it.meta.url ? `<p class="pa-item-link">Link: <span>${esc(it.meta.url)}</span></p>` : ""}
      ${pics.length ? `<div class="pa-thumbs">${pics.map(f => `<img src="/api/companion/inbox/files/${f.id}" alt="${esc(f.name)}" loading="lazy">`).join("")}${it.files.length > pics.length ? `<span>+${it.files.length - pics.length}</span>` : ""}</div>` : ""}
      <p class="field-hint">${esc([it.at ? `Saved on the phone ${it.at.replace("T", " ")}` : "", `arrived ${paWhen(it.receivedAt)}`, it.files.length ? `${it.files.length} file${it.files.length === 1 ? "" : "s"}` : "", it.meta && it.meta.lat != null ? "with where it was saved" : "", it.meta && it.meta.sha256 ? (it.files.length === 1 && (fileOf(it.files[0]) || {}).sha256 === it.meta.sha256 ? "fingerprint matches what the phone took ✓" : "fingerprint doesn't match what the phone took") : ""].filter(Boolean).join(" · "))}</p>
      <div class="pa-item-actions"><button type="button" class="btn btn-primary pa-accept">${it.kind === "scan" ? (paScanReader(it) ? `Add and read in ${esc(paScanReader(it).area)}` : "Add as evidence (one PDF)") : it.kind === "recording" ? "Add the recording as evidence" : it.kind === "log" ? "Add to the incident journal" : it.kind === "mail" ? "Add to the service log" : it.kind === "receipt" ? "Add to Payments" : it.kind === "sale" ? "Add to the sales log" : it.kind === "trip" ? "Add to the vehicle log" : it.kind === "diary" ? "Add to the recovery diary" : it.kind === "visit" ? "Add to the record of care" : it.kind === "exchange" ? "Add to the parenting time log" : it.kind === "room" ? "Add to the walkthrough" : it.kind === "punch" ? "Add to the time log" : it.kind === "repair" ? "Add to Tenant repairs" : it.kind === "inventory" ? "Add to Home inventory" : it.kind === "farm" ? "Add to Fields and animals" : it.kind === "call" ? "Add to Correspondence" : it.kind === "statement" ? "Add to their statement" : it.kind === "note" ? "Keep with the hearing" : it.kind === "checked" ? (it.meta && it.meta.how === "fixed" ? "Use the fix" : "Mark it checked") : it.kind === "answer" ? "Save the answer" : it.kind === "sweep" ? "Look through it with the AI" : it.meta && it.meta.url && !it.files.length ? "Capture the page as evidence" : "Add as evidence"}</button><button type="button" class="btn pa-dismiss">Dismiss</button></div>
    </li>`;
  };
  const appHtml = a => {
    const phones = state.links.filter(l => l.app === a.id);
    return `<section class="pa-app-card" data-app="${a.id}">
      <h3><span aria-hidden="true">${a.icon}</span> ${esc(a.name)}</h3>
      <p>${esc(a.blurb)}</p>
      ${phones.length ? `<ul class="pa-phones">${phones.map(l => `<li data-token="${l.token}"><span>${esc(l.label || "A phone")}${l.helper ? ` <span class="pa-helper-tag">helper</span>` : ""}</span><small>${esc(`added ${paWhen(l.createdAt)}${l.lastUsed ? ` · last sent ${paWhen(l.lastUsed)}` : ""}`)}</small>
        <button type="button" class="btn-link pa-show">Show QR</button><button type="button" class="btn-link pa-remove">Turn off</button></li>`).join("")}</ul>` : ""}
      ${a.id === "quicklog" ? `<details class="pa-config"${phones.length ? "" : " open"}><summary>Buttons</summary>
        <label class="field-hint" for="paQuickButtons">One per line, up to 12: what keeps happening, said the way you'd tell it.</label>
        <textarea id="paQuickButtons" rows="4" placeholder="They didn't show for the exchange&#10;No heat this morning&#10;Noise after 11 pm">${esc(quickLogButtons().join("\n"))}</textarea>
        <button type="button" class="btn pa-save-config">Save buttons${phones.length ? " (phones pick them up when they next have signal)" : ""}</button></details>` : ""}
      ${a.id === "card" && phones.length ? `<button type="button" class="btn pa-card-send">Update the case card on my phones</button>` : ""}
      <div class="pa-link-slot"></div>
      ${a.perLink ? `<p class="field-hint">Made for one witness at a time, from their statement.</p><button type="button" class="btn pa-witness">Open witness statements</button>` : `<button type="button" class="btn pa-add">Add to a phone</button>`}
      ${a.perLink || a.noHelper ? "" : `<details class="pa-helper"><summary>For someone helping you</summary>
        <p class="field-hint">A spouse, parent or friend can ${a.id === "scanner" ? "scan papers" : a.id === "share" ? "send screenshots and files" : a.id === "quicklog" ? "log what they see" : a.id === "recorder" ? "record" : a.id === "receipts" ? "snap receipts" : a.id === "mileage" ? "log drives" : "log mail"} into your inbox with their own link. They can't see your case. What they send is marked with their name, and you can turn their link off any time.</p>
        <label class="field-hint">Their name <input type="text" class="field-input pa-helper-name" maxlength="60" placeholder="Mom, Sam, my neighbor"></label>
        <button type="button" class="btn pa-add-helper">Add to their phone</button>
      </details>`}
    </section>`;
  };
  // One link for all of them (#1162): a Phone apps home on the phone, with the apps ticked here
  const hubApps = () => state.apps.filter(a => !a.perLink);
  const hubPicker = (on, name) => `<fieldset class="pa-hub-pick"><legend class="field-hint">Apps on this phone</legend>${hubApps().map(a => `<label><input type="checkbox" name="${name}" value="${a.id}"${on.includes(a.id) ? " checked" : ""}> <span aria-hidden="true">${a.icon}</span> ${esc(a.name)}</label>`).join("")}</fieldset>`;
  const hubHtml = () => `<section class="pa-hub" data-hub>
      <h3><span aria-hidden="true">▦</span> All your apps on one link</h3>
      <p>One QR code puts one icon on your phone that opens the apps you tick here. Change them later and the phone picks it up the next time it has signal.</p>
      ${(state.hubs || []).length ? `<ul class="pa-phones">${state.hubs.map(h => `<li data-token="${h.token}"><span>${esc(h.label || "Phone apps home")}</span><small>${esc(`${h.config.apps.map(a => a.name).join(", ") || "No apps"} · added ${paWhen(h.createdAt)}`)}</small>
        <button type="button" class="btn-link pa-show">Show QR</button><button type="button" class="btn-link pa-hub-edit">Change apps</button><button type="button" class="btn-link pa-remove">Turn off</button>
        ${hubEdit === h.token ? `<div class="pa-hub-form">${hubPicker(h.config.apps.map(a => a.app), "paHubEdit")}<button type="button" class="btn btn-primary pa-hub-save">Save apps</button></div>` : ""}</li>`).join("")}</ul>` : ""}
      <div class="pa-link-slot"></div>
      <details class="pa-hub-new"${(state.hubs || []).length ? "" : " open"}><summary class="btn">${(state.hubs || []).length ? "Add to another phone" : "Choose apps"}</summary>
        ${hubPicker(hubApps().map(a => a.id), "paHubNew")}
        <button type="button" class="btn btn-primary pa-hub-add">Add to my phone</button>
      </details>
    </section>`;
  const draw = () => {
    box.innerHTML = `
      ${inbox.items.length ? `<section class="pa-inbox"><h3>Waiting from your phones (${inbox.items.length})</h3>
        <p class="field-hint">Nothing goes into the case until you add it.</p>
        <ul class="pa-items">${inbox.items.map(itemHtml).join("")}</ul>
        ${inbox.items.length > 1 ? `<button type="button" class="btn pa-accept-all">Add all ${inbox.items.length}</button>` : ""}</section>`
        : `<p class="pa-empty">Nothing is waiting from your phones.</p>`}
      <h3 class="pa-apps-title">Apps for your phone</h3>
      <p class="field-hint">Each installs from a QR code, works with no signal and sends here when it can.</p>
      ${hubHtml()}
      <h3 class="pa-apps-title">Or one app at a time</h3>
      <div class="pa-apps">${state.apps.map(appHtml).join("")}
        ${CompanionApps.OTHERS.map(o => `<section class="pa-app-card" data-other="${o.id}"><h3><span aria-hidden="true">${o.icon}</span> ${esc(o.name)}</h3><p>${esc(o.blurb)}</p><button type="button" class="btn pa-other">${esc(o.button || `Open ${o.name}'s phone link`)}</button></section>`).join("")}
      </div>`;
    if (shown) {
      const slot = box.querySelector(shown.link.app === "hub" ? ".pa-hub .pa-link-slot" : `.pa-app-card[data-app="${shown.link.app}"] .pa-link-slot`);
      if (slot) slot.innerHTML = shown.html;
    }
  };
  const act = async (fn, btn) => { if (btn) btn.disabled = true; try { await fn(); } finally { if (btn && btn.isConnected) btn.disabled = false; } };

  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const itemEl = b.closest(".pa-item"), card = b.closest(".pa-app-card"), phone = b.closest("li[data-token]");
    if (b.classList.contains("pa-accept")) return act(async () => {
      const sweep = inbox.items.find(i => i.id === Number(itemEl.dataset.id) && i.kind === "sweep");
      if (sweep) { const d = box.closest("dialog"); if (d) d.close("close"); return siftPhoneSweep(sweep.meta && sweep.meta.sweepKey, { box: inbox }); }
      const out = await acceptCompanionItem(Number(itemEl.dataset.id), { box: inbox });
      if (out.error) return notify(out.error, "error");
      notify(`Added to the case: ${(out.names || []).join(", ") || "done"}.${out.reader && out.reader.waiting ? ` Its text isn't recognized yet, so it waits on its card to be read in ${out.reader.waiting}.` : ""}${out.dated ? ` ${out.dated} deadline${out.dated === 1 ? " now counts" : "s now count"} from that date.` : ""}`, "success");
      inbox.items = inbox.items.filter(i => i.id !== Number(itemEl.dataset.id)); draw();
      await paOfferDeadline(out.deadline);
    }, b);
    if (b.classList.contains("pa-accept-all")) return act(async () => {
      let added = 0;
      const deadlines = [];
      // A phone sweep is looked through with the AI, not added as it is
      for (const it of inbox.items.filter(i => i.kind !== "sweep")) { const out = await acceptCompanionItem(it.id, { box: inbox }); if (!out.error) { added++; inbox.items = inbox.items.filter(i => i.id !== it.id); if (out.deadline) deadlines.push(out.deadline); } }
      notify(`Added ${added} from your phones.`, "success"); draw();
      for (const d of deadlines) await paOfferDeadline(d);
    }, b);
    if (b.classList.contains("pa-dismiss")) return act(async () => {
      if (!(await confirmDialog({ title: "Dismiss this?", message: "It won't be added to the case, and it's removed from the inbox.", confirmLabel: "Dismiss" }))) return;
      await dismissCompanionItems([Number(itemEl.dataset.id)]);
      inbox.items = inbox.items.filter(i => i.id !== Number(itemEl.dataset.id)); draw();
    }, b);
    if (b.classList.contains("pa-add") || b.classList.contains("pa-add-helper")) return act(async () => {
      const helper = b.classList.contains("pa-add-helper") ? card.querySelector(".pa-helper-name").value.trim() : "";
      if (b.classList.contains("pa-add-helper") && !helper) { card.querySelector(".pa-helper-name").focus(); return notify("Type the helper's name first, so what they send is marked as theirs.", "error"); }
      const res = await fetch("/api/companion/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: card.dataset.app, helper, config: configFor(card.dataset.app) }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) return notify(out.error || `HTTP ${res.status}`, "error");
      caseData.companionOn = true; saveCaseState();
      state.links.push(out.link);
      shown = { link: out.link, html: await phoneAppLinkHtml(out.link, out) };
      draw();
    }, b);
    if (b.classList.contains("pa-hub-add") || b.classList.contains("pa-hub-save")) return act(async () => {
      const edit = b.classList.contains("pa-hub-save");
      const apps = [...box.querySelectorAll(`input[name="${edit ? "paHubEdit" : "paHubNew"}"]:checked`)].map(i => i.value);
      if (!apps.length) return notify("Tick at least one app for the phone.", "error");
      const res = await fetch(edit ? `/api/companion/hub/${phone.dataset.token}` : "/api/companion/hub", { method: edit ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apps, configs: configsFor(apps) }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) return notify(out.error || `HTTP ${res.status}`, "error");
      caseData.companionOn = true; saveCaseState();
      await load();
      if (edit) { hubEdit = null; notify("Saved. The phone shows the change the next time it has signal.", "success"); }
      else shown = { link: out.link, html: await phoneAppLinkHtml(out.link, out) };
      draw();
    }, b);
    if (b.classList.contains("pa-hub-edit")) { hubEdit = hubEdit === phone.dataset.token ? null : phone.dataset.token; return draw(); }
    if (b.classList.contains("pa-card-send")) return act(async () => {
      const out = await sendCaseCardToPhone();
      if (out.error) return notify(out.error, "error");
      notify(`Sent. ${out.phones} phone${out.phones === 1 ? "" : "s"} pick${out.phones === 1 ? "s" : ""} it up the next time ${out.phones === 1 ? "it has" : "they have"} signal.`, "success");
    }, b);
    if (b.classList.contains("pa-witness")) { box.closest("dialog")?.close(); return openWitnessStatement(); }
    if (b.classList.contains("pa-save-config")) return act(async () => {
      const out = await setQuickLogButtons(box.querySelector("#paQuickButtons").value.split("\n"));
      if (out.error) return notify(out.error, "error");
      notify(`Saved ${out.buttons.length} button${out.buttons.length === 1 ? "" : "s"}.`, "success");
    }, b);
    if (b.classList.contains("pa-show")) return act(async () => {
      const link = [...state.links, ...(state.hubs || [])].find(l => l.token === phone.dataset.token);
      shown = { link, html: await phoneAppLinkHtml(link, state) };
      draw();
    }, b);
    if (b.classList.contains("pa-remove")) return act(async () => {
      await fetch(`/api/companion/links/${phone.dataset.token}`, { method: "DELETE" });
      state.links = state.links.filter(l => l.token !== phone.dataset.token);
      if ((state.hubs || []).some(h => h.token === phone.dataset.token)) await load();
      if (shown && shown.link.token === phone.dataset.token) shown = null;
      draw();
    }, b);
    if (b.classList.contains("pa-other")) {
      const dlg = box.closest("dialog");
      if (dlg) dlg.querySelector("button[value='close']")?.click();
      ({ testify: () => openTestifyPhoneLink(), calendar: () => openCalendarFeed() })[card.dataset.other]?.();
    }
  });

  await load();
  draw();
  await openDialog({ title: "Phone apps", content: box, actions: [{ label: "Close", value: "close" }] });
};
