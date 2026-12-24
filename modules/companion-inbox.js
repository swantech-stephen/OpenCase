// Function Module: what the companion phone apps sent (issue #1134), waiting for review. Nothing reaches the case
// until it's accepted: accepting a Scanner scan cleans up each page, makes one PDF and adds it as evidence, with
// where it came from (the phone's time, when it arrived, where, and each photo's SHA-256) kept for its chain of
// custody. The window is open-phone-apps.js; the server side companion-server.js.

let companionInboxCache = { items: [], files: [], at: 0 };

/** What's waiting: { items, files }. Each item: { id, app, kind, title, text, at, meta, files: [file ids], receivedAt } */
window.fetchCompanionInbox = async function fetchCompanionInbox() {
  if (window.IS_DEMO) return { items: [], files: [] };
  const res = await fetch("/api/companion/inbox");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  const box = await res.json();
  companionInboxCache = { ...box, at: Date.now() };
  window.companionInboxLast = box;
  updateCompanionBadge(box.items.length);
  // the Stand board app changes only the channel board, so what it sent is taken at once (#1314)
  if (window.takeStandItems && box.items.some(i => i.app === "stand" && i.kind !== "sale")) takeStandItems(box).catch(() => {});
  return box;
};

/** The count on the toolbar's Phone apps button */
window.updateCompanionBadge = function updateCompanionBadge(n) {
  const badge = document.querySelector("#phoneAppsBtn .phone-apps-count");
  if (!badge) return;
  badge.textContent = String(n || 0);
  badge.hidden = !n;
  if (window.renderWaitingBadge) renderWaitingBadge();
};

const ciFile = async (f) => new File([await (await fetch(`/api/companion/inbox/files/${f.id}`)).blob()], f.name, { type: f.type });
const ciDataUrl = file => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(file); });

/** Scanner pages into one PDF, each page straightened and cleaned when that helps (the originals' hashes are kept) */
window.companionScanPdf = async function companionScanPdf(files, title) {
  const { PDFDocument } = await loadPdfLib();
  const pdf = await PDFDocument.create();
  pdf.setTitle(title || "Scan");
  pdf.setCreator("SuperSuit Scanner");
  for (const file of files) {
    let url = await ciDataUrl(file);
    try { const out = await cleanPageImage(url); if (out && out.imageBase64) url = out.imageBase64; } catch { /* keep the photo as it came */ }
    // pdf-lib embeds JPEG and PNG; anything else goes through a canvas first
    if (!/^data:image\/(jpeg|png)/.test(url)) {
      const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(`${file.name} couldn't be read as a picture`)); i.src = url; });
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0); url = c.toDataURL("image/jpeg", 0.9);
    }
    const bytes = Uint8Array.from(atob(url.split(",")[1]), ch => ch.charCodeAt(0));
    const image = /^data:image\/png/.test(url) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    // Letter width, the page as tall as the photo needs
    const w = 612, h = Math.round(612 * image.height / image.width);
    pdf.addPage([w, h]).drawImage(image, { x: 0, y: 0, width: w, height: h });
  }
  return new Uint8Array(await pdf.save());
};

const ciSafeName = s => String(s || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);

/** Accepts one item into the case: { added, error? } */
window.acceptCompanionItem = async function acceptCompanionItem(id, { box = null } = {}) {
  if (window.IS_DEMO) return { error: "Phone apps connect to SuperSuit running on your own computer, so the demo has none." };
  box = box || (companionInboxCache.at && Date.now() - companionInboxCache.at < 30000 ? companionInboxCache : await fetchCompanionInbox());
  const item = box.items.find(i => i.id === Number(id));
  if (!item) return { error: "That's no longer waiting." };
  const fileRows = item.files.map(fid => box.files.find(f => f.id === fid)).filter(Boolean);
  const app = CompanionApps.find(item.app);
  const appName = app ? app.name : item.app;
  const before = new Set(CaseDocs.exhibits(caseData));
  let journalOut = null, serviceOut = null, statementOut = null, noteOut = null, paymentOut = null, tripOut = null, diaryOut = null, exchangeOut = null, roomOut = null, punchOut = null, callOut = null, repairOut = null, farmOut = null, inventoryOut = null;
  // A sale tapped at the stand (#1320) goes in the sales log
  if (item.kind === "sale") {
    const r = Sales.add(caseData, Sales.fromPhone(item));
    if (r.error) return { error: r.error };
    await dismissCompanionItems([item.id]);
    saveCaseState();
    return { added: 1, names: [`a sale: ${r.entry.qty} × ${r.entry.item}, ${Sales.money(Math.round(r.entry.qty * r.entry.cents))}`] };
  }
  if (item.app === "stand") { const t = await takeStandItems({ items: [item], files: box.files }); return t.taken ? { added: 1, names: t.done } : { error: "That couldn't go on the channel board." }; }
  // A phone sweep is looked through with the AI (Phone apps → Look through it), never added as it is
  if (item.kind === "sweep") return { error: "Look through a phone sweep with the AI: Phone apps → Look through it with the AI." };
  // Care visits (#1236): the visit goes to the record of care; its photos become evidence, the payment goes to
  // Payments, the miles to the vehicle log (when there's one vehicle) and the next appointment to the calendar
  if (item.kind === "visit") {
    const m = item.meta || {};
    const check = CareVisits.clean({ on: m.on || String(item.at || item.receivedAt || "").slice(0, 10), provider: m.provider, nextOn: m.nextOn });
    if (check.error) return { error: check.error };
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    shots.forEach(ex => {
      ex.userDescription = [ex.userDescription, `Photo from a care visit: ${CompanionApps.visitLine(item)}.`, item.text].filter(Boolean).join("\n");
      ex.companionSource = { app: item.app, appName, at: item.receivedAt, savedAt: item.at, files: fileRows.map(f => ({ name: f.name, sha256: f.sha256 })) };
    });
    const out = CareVisits.add(caseData, { on: check.fields.on, provider: m.provider, kind: m.careKind, what: m.what, nextOn: m.nextOn, nextTime: m.nextTime, nextWhat: m.nextWhat,
      paid: m.paid, miles: m.miles, note: item.text, photos: shots.map(journalExhibitUid) }, { source: "phone", now: item.at || item.receivedAt || new Date() });
    if (out.error && !shots.length) return { error: out.error };
    const visit = out.visit, names = [CompanionApps.visitLine(item)], also = [];
    if (visit && !out.error) {
      if (visit.paid) {
        const [line] = Payments.add(caseData, [{ date: visit.on, description: `${visit.provider}: ${CareVisits.KINDS[visit.kind].toLowerCase()} visit`, amount: visit.paid, kind: "receipt", cite: shots[0] ? `${shots[0].id}, Pg 1` : "", source: "phone" }]);
        if (line) { line.category = Expenses.guess(line, MatterType.of(caseData)) || line.category; also.push("payment"); }
      }
      if (visit.miles) {
        const cars = VehicleLog.vehicles(caseData);
        if (cars.length === 1) {
          const t = VehicleLog.addTrip(caseData, { vehicleId: cars[0].id, on: visit.on, miles: visit.miles, to: visit.provider, purpose: `Medical care: ${visit.provider} (${visit.id}), there and back` });
          if (!t.error) also.push("trip");
        }
      }
      const ev = CareVisits.calendarEvent(visit);
      if (ev && ExplainText.addToCalendar(caseData, ev)) also.push("appointment");
    }
    await fetch("/api/companion/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [item.id] }) });
    companionInboxCache = { items: box.items.filter(i => i.id !== item.id), files: box.files, at: companionInboxCache.at };
    updateCompanionBadge(companionInboxCache.items.length);
    saveCaseState();
    renderAll?.();
    return { added: (visit && !out.error ? 1 : 0) + shots.length, names, visit: out.error ? null : visit, also, ...(out.error ? { note: out.error } : {}) };
  }
  // A Check answer (#1229): the field is marked checked (or fixed) as the phone said, if it hasn't changed since
  if (item.kind === "checked") {
    const m = item.meta || {}, now = (ToCheck.all(caseData) || []).find(x => x.id === m.fieldId);
    if (!now) return { error: "That field is no longer in the case." };
    if (now.shown !== m.shown) return { error: `${now.label} has changed since it went to the phone (it's ${now.shown} now). Check it again in To check.` };
    const r = m.how === "fixed" ? ToCheck.fix(caseData, m.fieldId, m.value, { by: "phone" }) : ToCheck.right(caseData, m.fieldId, { by: "phone" });
    if (r.error) return { error: r.error };
    await fetch("/api/companion/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [item.id] }) });
    companionInboxCache = { items: box.items.filter(i => i.id !== item.id), files: box.files, at: companionInboxCache.at };
    updateCompanionBadge(companionInboxCache.items.length);
    saveCaseState();
    renderAll?.();
    return { added: 1, names: [CompanionApps.checkLine(item)], checked: r };
  }
  // An answer from the Answers app (#1234): saved as the answer to that question, if it's still waiting
  if (item.kind === "answer") {
    const m = item.meta || {}, q = UserQuestions.get(caseData, m.questionId);
    if (!q) return { error: "That question is no longer in the case." };
    if (q.status !== "open") return { error: `That question was already ${q.status === "answered" ? "answered" : "skipped"} on the computer. Dismiss this one, or reopen the question first.` };
    const r = answerUserQuestion(q.id, item.text, { resume: false, via: "phone" });
    if (r.error) return { error: r.error };
    await fetch("/api/companion/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [item.id] }) });
    companionInboxCache = { items: box.items.filter(i => i.id !== item.id), files: box.files, at: companionInboxCache.at };
    updateCompanionBadge(companionInboxCache.items.length);
    renderAll?.();
    return { added: 1, names: [CompanionApps.answerLine(item)], answered: r.question };
  }
  if (item.kind === "scan") {
    if (!fileRows.length) return { error: "The scan's pages never arrived. Send it again from the phone." };
    const pages = [];
    for (const f of fileRows) pages.push(await ciFile(f));
    const pdf = await companionScanPdf(pages, item.title);
    const day = String(item.at || item.receivedAt || "").slice(0, 10);
    await handleFiles([new File([pdf], `${ciSafeName(item.title) || "Scan"}${day ? ` (${day})` : ""}.pdf`, { type: "application/pdf" })], "exhibits");
  } else if (item.kind === "log") {
    // A Quick log tap: a Testify note at the time it was tapped, with where it was and its photo attached
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const where = item.meta && item.meta.lat != null ? `${item.meta.lat}, ${item.meta.lon}${item.meta.acc != null ? ` (within ${item.meta.acc} m)` : ""}` : "";
    const helper = item.meta && item.meta.helper;
    const out = await addTestifyNote({ at: item.at || item.receivedAt, text: `${helper ? `Logged by ${helper}: ` : ""}${CompanionApps.logLine(item)}`, where, files: shots.map(journalExhibitUid) }, { source: "phone" });
    if (out.error) return { error: out.error };
    out.note.companionSource = { app: item.app, appName, at: item.receivedAt, savedAt: item.at, where, files: fileRows.map(f => ({ name: f.name, sha256: f.sha256 })), ...(helper ? { helper } : {}) };
    journalOut = out.note;
  } else if (item.kind === "statement") {
    // A witness's answers (and their signed declaration) go into that person's statement
    statementOut = await companionStatement(item, fileRows);
    if (statementOut.error) return { error: statementOut.error };
  } else if (item.kind === "note") {
    // A Court day note: kept with its hearing (Court day shows it); a photo with it becomes an exhibit
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const m = item.meta || {};
    const key = m.hearingKey || "";
    noteOut = CourtDay.addNote(caseData, key, { at: item.at || item.receivedAt, text: item.text || (item.title !== `Next date: ${m.nextDate}` ? item.title : ""), nextDate: m.nextDate, nextWhat: m.nextWhat, helper: m.helper, title: m.hearingTitle });
    if (!noteOut && !files.length) return { error: "The note was empty." };
    if (noteOut && /^\d{4}-\d{2}-\d{2}$/.test(m.nextDate || "")) {
      noteOut.deadline = { kind: "date", what: m.nextWhat || `Next date in ${m.hearingTitle || "the case"}`, due: m.nextDate, type: "Hearing",
        steps: [`Noted in court${m.hearingTitle ? ` at ${m.hearingTitle}` : ""} on ${String(item.at || "").slice(0, 10) || "the hearing day"}. Check it against the written order or notice when it comes.`] };
    }
  } else if (item.kind === "mail") {
    // Mail and service: the photos become the proof, and a service-log entry records who, what, how and when
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const proof = CaseDocs.exhibits(caseData).filter(x => !before.has(x))[0];
    serviceOut = await companionService(item, proof, files);
    if (serviceOut.error) return { error: serviceOut.error };
  } else if (item.kind === "trip") {
    // Mileage: a trip in the vehicle log; an odometer photo becomes evidence
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shot = CaseDocs.exhibits(caseData).filter(x => !before.has(x))[0];
    tripOut = companionTrip(item, shot);
    if (tripOut.error) return { error: tripOut.error };
  } else if (item.kind === "diary") {
    // Recovery diary: an entry for the day; its photos become evidence, linked from the entry
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const m = item.meta || {};
    diaryOut = RecoveryDiary.add(caseData, { on: m.on || String(item.at || item.receivedAt || "").slice(0, 10), pain: m.pain, sleep: m.sleep, missed: m.missed === "yes",
      couldnt: m.couldnt, help: m.help, care: m.care, note: item.text, photos: shots.map(journalExhibitUid) }, { source: "phone", now: item.at || item.receivedAt || new Date() });
    if (diaryOut.error) { if (!shots.length) return { error: diaryOut.error }; diaryOut = null; }
    else diaryOut = diaryOut.entry;
  } else if (item.kind === "exchange") {
    // Exchange log: an entry in the parenting time log; its photos become evidence, linked from the entry
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const m = item.meta || {};
    const where = m.lat != null ? `${m.lat}, ${m.lon}${m.acc != null ? ` (within ${m.acc} m)` : ""}` : "";
    const out = ParentingPlan.logExchange(caseData, { on: m.on || String(item.at || item.receivedAt || "").slice(0, 10), time: m.time, who: m.who === "us" ? "us" : "them",
      outcome: m.outcome || "happened", minutesLate: m.minutesLate, handoff: m.handoff, note: [m.helper ? `Logged by ${m.helper}.` : "", item.text].filter(Boolean).join(" "), where,
      photos: shots.map(journalExhibitUid), source: "phone", loggedAt: item.at || item.receivedAt });
    if (out.error) { if (!shots.length) return { error: out.error }; } else exchangeOut = out.entry;
  } else if (item.kind === "call") {
    // Call notes: a phone call in Correspondence; a screenshot of the call log becomes evidence, linked from the entry
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const m = item.meta || {};
    const who = m.with || m.phone || "";
    callOut = Correspondence.add(caseData, { date: m.on || String(item.at || item.receivedAt || "").slice(0, 10), type: m.direction === "me" ? "sent" : "received", method: "Phone call",
      with: m.with, topic: `Phone call${who ? ` ${m.direction === "me" ? "to" : "from"} ${who}` : ""}`, summary: [m.helper ? `Written by ${m.helper}.` : "", item.text].filter(Boolean).join(" "),
      time: m.time, minutes: m.minutes, phone: m.phone, promised: m.promised, followUp: m.promised ? m.promisedBy : "", record: shots[0] ? journalExhibitUid(shots[0]) : "",
      photos: shots.map(journalExhibitUid), source: "phone", loggedAt: item.at || item.receivedAt });
  } else if (item.kind === "farm") {
    // Farm log: field work or an animal treatment in Fields and animals (a spray also in Pesticide records); photos become evidence
    const m = item.meta || {};
    const F = FarmLogs, f = F.state(caseData);
    const on = /^\d{4}-\d{2}-\d{2}$/.test(m.on || "") ? m.on : String(item.at || item.receivedAt || "").slice(0, 10);
    let field = null, herd = [];
    if (m.entry === "treat") {
      const onHand = F.animals(caseData);
      const tags = String(m.tags || "").split(/[\s,;]+/).map(t => t.trim()).filter(Boolean);
      herd = m.group ? onHand.filter(a => a.species.toLowerCase() === String(m.group).toLowerCase()) : onHand.filter(a => tags.some(t => t.toLowerCase() === a.tag.toLowerCase()));
      const missing = m.group ? [] : tags.filter(t => !onHand.some(a => a.tag.toLowerCase() === t.toLowerCase()));
      if (!herd.length && !missing.length) return { error: m.group ? `No ${m.group} on hand in Fields and animals.` : "Which animals? Add their tags on the phone." };
      for (const t of missing) { const r = F.addAnimal(caseData, { tag: t }); if (r.animal) herd.push(r.animal); }
      if (!String(m.product || "").trim()) return { error: "Name the product given." };
    } else {
      field = F.fieldOf(caseData, m.fieldId) || f.fields.find(x => x.name.toLowerCase() === String(m.field || "").trim().toLowerCase()) || null;
      if (!field && String(m.field || "").trim()) field = F.addField(caseData, { name: m.field, acres: m.acres }).field || null;
      if (!field) return { error: "Which field? Pick or type one on the phone." };
    }
    const files = [];
    for (const fr of fileRows) files.push(await ciFile(fr));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const photos = shots.map(journalExhibitUid);
    let out;
    if (m.entry === "treat") {
      out = F.treat(caseData, { animalIds: herd.map(a => a.id), date: on, product: m.product, dose: m.dose, route: m.route, meatDays: m.meatDays, milkDays: m.milkDays, notes: item.text, photos, source: "phone" });
      if (!out.error) out = { what: "treat", treatment: out.treatment, herd };
    } else {
      const what = CompanionApps.FARM.WORK[m.entry] || "note";
      out = F.logField(caseData, { fieldId: field.id, date: on, what, crop: m.crop, product: m.product, epaReg: m.epaReg, amount: m.amount, rate: m.rate, area: m.acres, yieldText: m.yieldText,
        notes: item.text || (what === "note" && photos.length ? "Photo from the field." : ""), photos, source: "phone" });
      if (!out.error) {
        let pest = null;
        if (what === "applied" && typeof PesticideRecords !== "undefined") {
          const r = PesticideRecords.addApplication(caseData, { on, time: m.time, fieldId: field.id, crop: m.crop, product: m.product, epaReg: m.epaReg, rate: m.rate, total: m.amount, acres: m.acres || field.acres, wind: m.wind, temp: m.temp, notes: item.text });
          pest = r.application || null;
        }
        out = { what, entry: out.entry, field, pest };
      }
    }
    if (out.error) { if (!shots.length) return { error: out.error }; } else farmOut = out;
  } else if (item.kind === "repair") {
    // Repairs: a problem in the rental, a report of it to the landlord, or a visit after; photos become evidence
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const ids = shots.map(x => String(x.id));
    const m = item.meta || {};
    const T = TenantRepairs;
    let out;
    if (m.entry === "report" || m.entry === "visit") {
      const p = T.findProblem(caseData, m.key);
      if (!p) return { error: "Add the problem first (it's in the inbox), then this." };
      out = m.entry === "report" ? T.addRequest(caseData, { on: m.on, how: m.how, problemIds: [p.id], answer: item.text, exhibitIds: ids, source: "phone" })
        : T.addVisit(caseData, p.id, { on: m.on, result: m.result, note: item.text, exhibitIds: ids, source: "phone" });
      if (!out.error) out = { entry: m.entry, problem: p, on: m.on, result: m.result };
    } else {
      out = T.addProblem(caseData, { room: m.room, what: m.what, startedOn: m.startedOn, severity: m.severity || "serious", key: m.key, exhibitIds: ids, source: "phone" });
      if (!out.error) out = { entry: "problem", problem: out.problem };
    }
    if (out.error) { if (!shots.length) return { error: out.error }; } else repairOut = out;
  } else if (item.kind === "inventory") {
    // Home inventory: one item with its photos (the item, its label, the receipt) as evidence, tagged for the inventory
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    for (const ex of shots) CaseDocs.addTag(caseData, ex, HomeInventory.TAG);
    const m = item.meta || {};
    const out = HomeInventory.addItem(caseData, { key: m.key, room: m.room, what: m.what, brand: m.brand, model: m.model, serial: m.serial, boughtOn: m.boughtOn, price: m.price, qty: m.qty,
      notes: item.text, photos: shots.map(journalExhibitUid), source: "phone" });
    if (out.error) { if (!shots.length) return { error: out.error }; } else inventoryOut = out;
  } else if (item.kind === "punch") {
    // Work hours: a punch in the time log; a photo becomes evidence, linked from the punch
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const shots = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
    const m = item.meta || {};
    const out = WorkClock.addPunch(caseData, { at: m.at, punch: m.punch, job: m.job, note: item.text, photos: shots.map(journalExhibitUid), source: "phone", loggedAt: item.at || item.receivedAt });
    if (out.error) { if (!shots.length) return { error: out.error }; } else punchOut = out.punch;
  } else if (item.kind === "room") {
    // Walkthrough: one room of a move-in or move-out walkthrough; each photo becomes evidence, linked from its item
    const m = item.meta || {};
    let items = [];
    try { items = JSON.parse(item.text || "[]"); } catch { return { error: "The room's list didn't come through. Send it again from the phone." }; }
    if (!Array.isArray(items)) items = [];
    const uids = [];
    for (const f of fileRows) {
      const was = new Set(CaseDocs.exhibits(caseData));
      await handleFiles([await ciFile(f)], "exhibits");
      const shot = CaseDocs.exhibits(caseData).find(x => !was.has(x));
      const it = items.find(x => x && Array.isArray(x.photos) && x.photos.map(Number).includes(uids.length));
      if (shot) shot.userDescription = [shot.userDescription, `${CompanionApps.WALK.KINDS[m.walkKind] || "Walkthrough"} walkthrough, ${m.on || ""}${m.address ? `, ${m.address}` : ""}: ${m.room || "a room"}${it ? `, ${it.name}${CompanionApps.WALK.STATUS[it.status] ? ` (${CompanionApps.WALK.STATUS[it.status]})` : ""}${it.note ? `: ${it.note}` : ""}` : ""}.`].filter(Boolean).join("\n");
      uids.push(shot ? journalExhibitUid(shot) : "");
    }
    const out = Walkthrough.addRoom(caseData, { key: m.walkKey, kind: m.walkKind, on: m.on || String(item.at || item.receivedAt || "").slice(0, 10), address: m.address, room: m.room,
      items: items.map(x => ({ name: x && x.name, status: x && x.status, note: x && x.note, photos: (Array.isArray(x && x.photos) ? x.photos : []).map(i => uids[Number(i)]).filter(Boolean) })),
      source: "phone", loggedAt: item.at || item.receivedAt });
    if (out.error) { if (!uids.some(Boolean)) return { error: out.error }; } else roomOut = out;
  } else if (item.kind === "receipt") {
    // Receipts: the photo becomes the proof, and a Payments line cited to it, sorted into a category
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    if (files.length) await handleFiles(files, "exhibits");
    const proof = CaseDocs.exhibits(caseData).filter(x => !before.has(x))[0];
    paymentOut = await companionPayment(item, proof, files);
    if (paymentOut.error) return { error: paymentOut.error };
  } else {
    const files = [];
    for (const f of fileRows) files.push(await ciFile(f));
    const link = item.meta && item.meta.url;
    if (link && !files.length) {
      // A shared link: capture the page now, with its screenshot, time and hash (web capture)
      if (!(await captureWebPage(link))) return { error: "The link couldn't be captured. Check that this computer can open it, then try again." };
    } else {
      // Shared text with nothing else becomes a text exhibit, so it keeps when and where it came from
      if (!files.length && item.text) {
        const day = String(item.at || item.receivedAt || "").slice(0, 10);
        files.push(new File([item.text], `${ciSafeName(item.title) || "Shared text"}${day ? ` (${day})` : ""}.txt`, { type: "text/plain" }));
      }
      if (files.length) await handleFiles(files, "exhibits");
    }
  }
  const made = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
  if (!made.length && !journalOut && !serviceOut && !statementOut && !noteOut && !paymentOut && !tripOut && !diaryOut && !exchangeOut && !roomOut && !punchOut && !callOut && !repairOut && !farmOut && !inventoryOut && (fileRows.length || item.text || (item.meta && item.meta.url))) return { error: "It wasn't added (it may already be in the case)." };
  const where = item.meta && item.meta.lat != null ? `${item.meta.lat}, ${item.meta.lon}${item.meta.acc != null ? ` (within ${item.meta.acc} m)` : ""}` : "";
  for (const ex of made) {
    if (item.kind === "room") { /* described as each photo was added */ }
    else if (item.kind === "inventory") ex.userDescription = [ex.userDescription, `Home inventory photo: ${CompanionApps.inventoryLine(item)}.`, item.text].filter(Boolean).join("\n");
    else if (item.kind === "call") ex.userDescription = [ex.userDescription, `Screenshot with the notes of a phone call, ${CompanionApps.callLine(item)}.`].filter(Boolean).join("\n");
    else if (item.kind === "punch") ex.userDescription = [ex.userDescription, `Photo with the ${String(CompanionApps.CLOCK.PUNCHES[item.meta && item.meta.punch] || "punch").toLowerCase()} at ${String((item.meta && item.meta.at) || "").replace("T", " ")}${item.meta && item.meta.job ? ` (${item.meta.job})` : ""}.`, item.text].filter(Boolean).join("\n");
    else if (item.kind === "exchange") ex.userDescription = [ex.userDescription, `Photo from the parenting-time exchange, ${(item.meta && item.meta.on) || String(item.at || "").slice(0, 10)}${item.meta && item.meta.time ? ` ${item.meta.time}` : ""}.`, item.text].filter(Boolean).join("\n");
    else if (item.kind === "diary") ex.userDescription = [ex.userDescription, `Photo from the recovery diary, ${(item.meta && item.meta.on) || String(item.at || "").slice(0, 10)}.`, item.text].filter(Boolean).join("\n");
    else if (item.kind === "note") ex.userDescription = [ex.userDescription, `Photo from Court day${item.meta && item.meta.hearingTitle ? `, ${item.meta.hearingTitle}` : ""}.`, item.text].filter(Boolean).join("\n");
    else if (item.kind !== "statement") ex.userDescription = [ex.userDescription, item.meta && item.meta.helper ? `Added by ${item.meta.helper}, who is helping.` : "", item.title, item.text, item.meta && item.meta.url && !ex.capture ? `Link: ${item.meta.url}` : ""].filter(Boolean).join("\n");
    ex.companionSource = { app: item.app, appName, at: item.receivedAt, savedAt: item.at, where, files: fileRows.map(f => ({ name: f.name, sha256: f.sha256 })), ...(item.meta && item.meta.helper ? { helper: item.meta.helper } : {}) };
    // A recording fingerprinted on the phone when it stopped: whether the file that arrived is the same one
    if (item.meta && item.meta.sha256) Object.assign(ex.companionSource, { phoneSha256: item.meta.sha256, matches: fileRows.length === 1 && fileRows[0].sha256 === item.meta.sha256 });
  }
  // Scanner's "What is it?": the matching reader reads it once its text is recognized; until then the document's
  // card offers that reader ("To check")
  let readerOut = null;
  const readAs = item.kind === "scan" && item.meta && window.DocKinds ? DocKinds.byKind(item.meta.readAs) : null;
  if (readAs && made[0] && typeof window[readAs.open] === "function") {
    made[0].readerWant = readAs.kind;
    // Asked to be read, so its pages are recognized now even when OCR on upload is turned off
    if (!DocKinds.textOf(made[0]).trim() && window.ocrScannedPages && window.OcrPages && OcrPages.pending(caseData, made[0]).length) {
      try { await ocrScannedPages({ doc: made[0], quiet: true }); } catch { /* it waits on its card */ }
    }
    if (DocKinds.textOf(made[0]).trim() && window.readDocAsKind) {
      saveCaseState();
      readerOut = await readDocAsKind(CaseDocs.exhibits(caseData).indexOf(made[0]), readAs.kind, { wait: false });
    } else readerOut = { waiting: readAs.area };
  }
  // What was written in the app is a Testify note too (#1428), dated when it was written, with its photos and the
  // record it filled named, so one list holds everything the person has put down
  let testifyOut = null;
  const words = !journalOut && CompanionApps.testifyText(item);
  if (words) {
    const helper = item.meta && item.meta.helper;
    const noted = await addTestifyNote({ at: item.at || item.receivedAt, text: `${helper ? `Written by ${helper}. ` : ""}${words}`, where, files: made.map(journalExhibitUid) }, { source: "phone", ref: appName });
    if (noted.note) { noted.note.companionSource = { app: item.app, appName, at: item.receivedAt, savedAt: item.at, where, ...(helper ? { helper } : {}) }; testifyOut = noted.note; }
  }
  if (item.kind === "recording") made.forEach(companionTranscribe);
  if (item.kind === "statement") made.filter(x => x.pages && x.pages[0] && x.pages[0].media).forEach(companionTranscribe);
  await fetch("/api/companion/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [item.id] }) });
  companionInboxCache = { items: box.items.filter(i => i.id !== item.id), files: box.files, at: companionInboxCache.at };
  updateCompanionBadge(companionInboxCache.items.length);
  saveCaseState();
  renderAll?.();
  return {
    added: made.length + (journalOut ? 1 : 0) + (paymentOut ? 1 : 0) + (tripOut ? 1 : 0) + (diaryOut ? 1 : 0) + (exchangeOut ? 1 : 0) + (roomOut ? 1 : 0) + (punchOut ? 1 : 0) + (callOut ? 1 : 0) + (repairOut ? 1 : 0) + (farmOut ? 1 : 0) + (inventoryOut ? 1 : 0) + (serviceOut ? 1 : 0) + (statementOut ? 1 : 0) + (noteOut ? 1 : 0),
    ...(testifyOut ? { testify: testifyOut.id } : {}),
    names: [...(journalOut ? [`Testify note ${journalOut.id}`] : []), ...(farmOut ? [farmOut.what === "treat" ? `a treatment of ${farmOut.herd.length} animal${farmOut.herd.length === 1 ? "" : "s"} (${farmOut.treatment.product})` : `${String((FarmLogs.FIELD_WORK.find(w => w.id === farmOut.what) || {}).label || "an entry").toLowerCase()} on ${farmOut.field.name} (${farmOut.entry.date})${farmOut.pest ? `; application ${farmOut.pest.id} in Pesticide records` : ""}`] : []), ...(repairOut ? [repairOut.entry === "report" ? `the report of ${repairOut.on} in Tenant repairs` : repairOut.entry === "visit" ? `the visit of ${repairOut.on} (${TenantRepairs.VISIT[repairOut.result].toLowerCase()}) for ${repairOut.problem.what}` : `${repairOut.problem.what} (${repairOut.problem.id}) in Tenant repairs`] : []), ...(inventoryOut ? [inventoryOut.duplicate ? `more photos for ${inventoryOut.item.what} (${inventoryOut.item.id}) in Home inventory` : `${inventoryOut.item.what} (${inventoryOut.item.id}, ${inventoryOut.item.room}) in Home inventory`] : []), ...(tripOut ? [`a trip in the vehicle log (${tripOut.trip.miles} miles${tripOut.made ? `; ${tripOut.vehicle} was added to Equipment` : ""})`] : []), ...(diaryOut ? [`recovery diary entry ${diaryOut.id} (${diaryOut.on})`] : []), ...(exchangeOut ? [`parenting time log entry ${exchangeOut.id} (${exchangeOut.on})`] : []), ...(callOut ? [`the call of ${callOut.date}${callOut.with ? ` with ${callOut.with}` : ""} in Correspondence${callOut.promised && callOut.followUp ? ` (promise due ${callOut.followUp})` : ""}`] : []), ...(punchOut ? [`${CompanionApps.CLOCK.PUNCHES[punchOut.punch].toLowerCase()} at ${punchOut.at.replace("T", " ")} in the time log`] : []), ...(roomOut ? [`${roomOut.room.name} in walkthrough ${roomOut.walk.id} (${roomOut.walk.kind}, ${roomOut.walk.on})`] : []), ...(paymentOut ? [`a line in Payments${paymentOut.line.category ? ` (${paymentOut.line.category})` : ""}`] : []), ...(noteOut ? [`a note with ${noteOut.title || "the hearing"} (Court day)`] : []), ...(serviceOut ? ["a service log entry"] : []), ...(statementOut ? [`${statementOut.name}'s statement${statementOut.signed ? " (signed)" : ""}`] : []), ...made.map(x => x.name)],
    ...(serviceOut ? { dated: serviceOut.dated, deadline: serviceOut.deadline } : {}),
    ...(noteOut && noteOut.deadline ? { deadline: noteOut.deadline } : {}),
    ...(readerOut ? { reader: readerOut } : {})
  };
};

/** The case's vehicles as the Mileage app offers them: [{ id, name }] */
window.mileageVehicles = function mileageVehicles() {
  return VehicleLog.vehicles(caseData).map(v => ({ id: v.id, name: v.name })).slice(0, 20);
};

/**
 * A Mileage item as a trip in the vehicle log. The vehicle is the one picked on the phone, or one with the name typed
 * there, or the only one in Equipment; a new name typed there is added to Equipment as a vehicle.
 * Returns { trip, vehicle, made } or { error }.
 */
window.companionTrip = function companionTrip(item, shot) {
  const m = item.meta || {};
  const cars = VehicleLog.vehicles(caseData);
  const typed = String(m.vehicle || "").trim();
  let car = cars.find(v => v.id === m.vehicleId) || (typed && cars.find(v => v.name.toLowerCase() === typed.toLowerCase())) || (!typed && cars.length === 1 ? cars[0] : null);
  let made = false;
  if (!car && typed) {
    const out = Equipment.add(caseData, { name: typed, kind: "vehicle" });
    if (out.error) return out;
    car = out.item; made = true;
  }
  if (!car) return { error: "Which vehicle? Add it in Equipment as a vehicle, or type its name on the phone." };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(m.on || "") ? m.on : String(item.at || item.receivedAt || "").slice(0, 10);
  const purpose = [item.title !== "Trip" ? item.title : "", item.text, shot ? `Odometer photo: ${shot.id}.` : ""].filter(Boolean).join(" ");
  const out = VehicleLog.addTrip(caseData, { vehicleId: car.id, on: day, miles: m.miles, start: m.start, end: m.end, from: m.from, to: m.to, purpose, business: m.business === "yes" });
  if (out.error) return out;
  return { trip: out.trip, vehicle: car.name, made };
};

/**
 * A Receipts item as a line in Payments, cited to its photo (page 1), with a category guessed for the year's totals.
 * An amount or store left empty on the phone is read off the photo (the "Total" line and the first line) when OCR
 * can run; the line then says to check it. Returns { line, read } or { error }.
 */
window.companionPayment = async function companionPayment(item, proof, files = []) {
  const m = item.meta || {};
  let amount = CompanionApps.receiptCents(m.amount), vendor = m.vendor || "", read = [];
  const pic = files.find(f => /^image\//.test(f.type));
  if (pic && (!amount || !vendor) && typeof ocrImageText === "function") {
    try {
      const found = Payments.documentTotal(await ocrImageText(await ciDataUrl(pic)), "receipt");
      if (found && !amount && found.amount) { amount = found.amount; read.push("amount"); }
      const store = found ? found.description.replace(/^Receipt:\s*/, "").trim() : "";
      if (found && !vendor && store) { vendor = store; read.push("store"); }
    } catch { /* no OCR here; what was typed stands */ }
  }
  if (!amount) return { error: "No amount was typed and none could be read off the photo. Add the line in Payments by hand." };
  const what = /^(Receipt|Money in)$/.test(item.title || "") ? "" : item.title;
  const description = [vendor, what].filter(Boolean).join(": ") || (m.direction === "in" ? "Money in" : "Receipt");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(m.on || "") ? m.on : String(item.at || item.receivedAt || "").slice(0, 10);
  const [line] = Payments.add(caseData, [{ date: day, description: read.length ? `${description} (${read.join(" and ")} read off the photo; check it)` : description, amount, kind: m.direction === "in" ? "deposit" : "receipt", cite: proof ? `${proof.id}, Pg 1` : "", source: "phone" }]);
  if (!line) return { error: "That line is already in Payments." };
  const category = Expenses.guess(line, MatterType.of(caseData));
  if (category) line.category = category;
  return { line, read };
};

/**
 * A Mail and service item as a service-log entry, with its photo as the proof. A tracking number or date not typed
 * on the phone is read off the first photo (when OCR can run). Returns { entry, dated, deadline } where deadline is
 * the response deadline it starts, for the person to add, unless the deadline engine already counts it.
 */
window.companionService = async function companionService(item, proof, files = []) {
  const m = item.meta || {};
  let tracking = m.tracking || "", on = m.on || "", read = "";
  const pic = files.find(f => /^image\//.test(f.type));
  if (pic && (!tracking || !on) && typeof ocrImageText === "function") {
    try {
      const url = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(pic); });
      const clues = ServiceLog.mailClues(await ocrImageText(url));
      if (!tracking && clues.tracking) { tracking = clues.tracking; read = "tracking number"; }
      if (!on && clues.dates[0]) { on = clues.dates[0]; read = read ? `${read} and date` : "date"; }
    } catch { /* no OCR here; the typed details stand */ }
  }
  const method = ServiceLog.methodOf(m.method) ? m.method : "";
  const note = [item.text, tracking ? `Tracking ${tracking}.` : "", m.method === "other" ? "Served some other way (see the photo)." : "", read ? `The ${read} was read off the photo; check it.` : "", m.helper ? `Logged by ${m.helper} from the Mail and service phone app.` : "Logged from the Mail and service phone app."].filter(Boolean).join(" ");
  const out = recordService({ paper: item.title, kind: m.paperKind, party: m.party || (m.direction === "by-us" ? "" : "Unknown sender"), direction: m.direction === "by-us" ? "by-us" : "on-us", method, on, proof: proof ? journalExhibitUid(proof) : "", note });
  if (out.error) return out;
  // The deadline engine already counts from this date when it dated a matching paper in the case
  const deadline = out.dated ? null : ServiceLog.suggestDeadline(caseData, out.entry);
  return { entry: out.entry, dated: out.dated || 0, deadline };
};

/**
 * A witness link's answers into that person's statement: each answer under its question (questions they were sent
 * that the sheet no longer has are added back), their photos, files and recordings as exhibits, and, when they
 * signed, the paragraphs exactly as signed, the signed text as an exhibit with its fingerprint checked, and the
 * statement marked signed. Returns { name, signed } or { error }.
 */
window.companionStatement = async function companionStatement(item, fileRows) {
  const m = item.meta || {};
  const person = People.list(caseData).find(p => p.id === m.personId);
  if (!person) return { error: "That witness isn't in People any more. Add them back, then add this." };
  let payload = null;
  try { payload = JSON.parse(item.text || "{}"); } catch { payload = null; }
  const answers = payload && Array.isArray(payload.answers) ? payload.answers.filter(x => x && String(x.a || "").trim()) : [];
  if (!answers.length) return { error: "The witness's answers didn't come through. Ask them to send again." };
  const s = WitnessStatements.forPerson(caseData, person.id);
  const questionFor = q => s.questions.find(x => x.q === q) || WitnessStatements.addQuestion(s, q);
  const used = answers.map(x => { const q = questionFor(String(x.q)); if (q) q.a = String(x.a).trim(); return q; }).filter(Boolean);

  // Their photos, files and voice recordings; the signature stays with the statement
  const sig = fileRows.find(f => f.name === "signature.png" && f.type === "image/png");
  const others = [];
  for (const f of fileRows.filter(f => f !== sig)) others.push(await ciFile(f));
  const before = new Set(CaseDocs.exhibits(caseData));
  if (others.length) await handleFiles(others, "exhibits");
  const from = CaseDocs.exhibits(caseData).filter(x => !before.has(x));
  for (const ex of from) ex.userDescription = [ex.userDescription, `From ${person.name}, sent with their witness statement.`].filter(Boolean).join("\n");

  const signed = m.signed === "yes" && payload.declaration && sig;
  if (signed) {
    const text = String(payload.declaration);
    const matches = CompanionApps.sha256Hex(new TextEncoder().encode(text)) === m.sha256;
    s.paragraphs = used.map(q => ({ text: q.a.replace(/\s*\n\s*/g, " "), facts: q.facts.slice(), exhibits: q.exhibits.slice() }));
    const signature = await new Promise(resolve => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => resolve(""); ciFile(sig).then(f => r.readAsDataURL(f)); });
    const stamp = `\n\n---\nSigned on a phone through a SuperSuit witness link by ${m.signer || person.name} on ${m.signedOn || "?"} at ${m.place || "?"}.\nSHA-256 of the text above as signed: ${m.sha256 || "(none)"}${matches ? " (matches what arrived)" : " (DOES NOT match what arrived)"}.`;
    const pre = new Set(CaseDocs.exhibits(caseData));
    await handleFiles([new File([text + stamp], `Declaration of ${ciSafeName(person.name) || "witness"}, signed ${m.signedOn || ""}.txt`, { type: "text/plain" })], "exhibits");
    const ex = CaseDocs.exhibits(caseData).find(x => !pre.has(x));
    if (ex) { ex.userDescription = `Signed declaration of ${person.name} (signed on their phone)`; s.signedExhibit = ex.id; }
    s.phoneSigned = { at: item.receivedAt, signedOn: m.signedOn || "", place: m.place || "", signer: m.signer || "", sha256: m.sha256 || "", matches, signature };
    WitnessStatements.setStatus(s, "signed", m.signedOn || undefined);
  } else if (s.status === "draft") WitnessStatements.setStatus(s, "sent");
  return { name: person.name, signed: !!signed, exhibits: from.map(x => x.id) };
};

/** Adds the deadline a served paper starts to the court calendar; false when it was already there */
window.addServiceDeadline = function addServiceDeadline(d) {
  if (!d || !d.due) return false;
  const added = d.kind === "date"
    ? ExplainText.addToCalendar(caseData, { title: d.what.slice(0, 200), date: d.due, type: d.type || "Hearing", notes: `${d.steps.join(" ")} Added from the Court day app.` })
    : ExplainText.addToCalendar(caseData, { title: `Deadline: ${d.what}`.slice(0, 200), date: d.due, type: "Deadline", notes: `${d.steps.join(" ")} Added from the Mail and service app; check it against the rule.` });
  if (added) { saveCaseState(); renderAll?.(); }
  return added;
};

/** Starts a transcript of a recording that came from a phone, when the transcription service is running (in the background) */
window.companionTranscribe = async function companionTranscribe(ex) {
  const page = ex && ex.pages && ex.pages[0];
  if (!page || !(await transcribeStatus()).available) return;
  try {
    await transcribeRecording(page);
    notify(`Transcribed ${ex.id}: ${page.transcript.segments.length} lines.`, "success");
    renderAll?.();
  } catch (err) { notify(`${ex.id} wasn't transcribed: ${err.message}`, "info"); }
};

/** Quick log's buttons for this case (what the phones show) */
window.quickLogButtons = function quickLogButtons() {
  return CompanionApps.cleanConfig("quicklog", { buttons: (window.caseData && caseData.quickLogButtons) || [] }).buttons;
};

/** Sets Quick log's buttons for this case and for every phone that has it: { buttons } or { error } */
window.setQuickLogButtons = async function setQuickLogButtons(labels) {
  const { buttons } = CompanionApps.cleanConfig("quicklog", { buttons: labels });
  caseData.quickLogButtons = buttons;
  saveCaseState();
  if (window.IS_DEMO) return { buttons };
  try {
    const res = await fetch("/api/companion/config/quicklog", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ buttons }) });
    if (!res.ok) return { error: (await res.json().catch(() => ({}))).error || `HTTP ${res.status}` };
  } catch { return { error: "Saved here, but SuperSuit couldn't reach the phones' settings. Try again." }; }
  return { buttons };
};

/** Lets go of items without adding them: { dismissed } */
window.dismissCompanionItems = async function dismissCompanionItems(ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Number.isInteger);
  if (!list.length) return { dismissed: 0 };
  const res = await fetch("/api/companion/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: list }) });
  if (!res.ok) return { error: "Couldn't clear them." };
  companionInboxCache = { ...companionInboxCache, items: companionInboxCache.items.filter(i => !list.includes(i.id)) };
  updateCompanionBadge(companionInboxCache.items.length);
  return { dismissed: list.length };
};

// While a phone app is set up for this case, check for what it sent every minute and show the count
setInterval(() => {
  if (window.caseData && caseData.companionOn && !document.hidden && !window.IS_DEMO) fetchCompanionInbox().catch(() => {});
}, 60000);
