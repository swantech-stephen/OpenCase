// Function Module: Text message screenshots (#1187). Pick or upload screenshots of a thread, read each one (the AI
// model with the image when set up, else the screenshot's OCR text), check and fix the messages next to the
// screenshot, confirm, and make one numbered message exhibit that cites the screenshot each message came from.
// Logic in text-screenshots.js.

const tsExhibit = uid => CaseDocs.exhibits(caseData).find(x => x.uid === uid) || null;
const tsIndex = uid => CaseDocs.exhibits(caseData).findIndex(x => x.uid === uid);

/** Screenshots in the case that aren't in a thread yet: [{ ex, idx }] */
window.textShotCandidates = function textShotCandidates() {
  const taken = new Set(TextShots.threads(caseData).flatMap(t => t.shots.map(s => s.exhibitUid)));
  return CaseDocs.exhibits(caseData).map((ex, idx) => ({ ex, idx })).filter(x => !(x.ex.uid && taken.has(x.ex.uid)) && !x.ex.messageImport && TextShots.looksLikeShot(x.ex));
};

/** Reads one screenshot of a thread; returns { shot, readBy } or { error } */
window.readTextShot = async function readTextShot(threadId, exhibitUid, { useModel = !!window.aiAvailable, outside = false } = {}) {
  const t = TextShots.find(caseData, threadId), ex = tsExhibit(exhibitUid);
  if (!t || !ex) return { error: "That screenshot isn't in the case any more." };
  const shot = t.shots.find(s => s.exhibitUid === exhibitUid);
  const pg = ex.pages[0] || {};
  const text = String(pg.rawText || pg.textExtract || pg.extractedText || pg.text || "");
  const opts = { shotDate: shot.date || "", year: Number((shot.date || "").slice(0, 4)) || 0 };
  if (useModel) {
    try {
      const msgs = TextShots.messages(text, { hasImage: !!pg.imageBase64 });
      if (pg.imageBase64) msgs[1] = { role: "user", content: [{ type: "text", text: msgs[1].content }, { type: "image_url", image_url: { url: pg.imageBase64 } }] };
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: msgs, temperature: 0, response_format: TextShots.SCHEMA }, `Reading screenshot ${ex.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Text screenshot · ${ex.id}`, group: "text-screenshots", outside }) : work());
      const got = TextShots.fromModel(typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply, opts);
      if (got.messages.length) {
        const r = TextShots.setShot(caseData, threadId, exhibitUid, { messages: got.messages, readBy: "model", contact: got.contact });
        return r.error ? r : { shot: r.shot, readBy: "model", kept: !!r.kept };
      }
    } catch { /* fall back to the OCR text */ }
  }
  const r = TextShots.setShot(caseData, threadId, exhibitUid, { messages: TextShots.readText(text, opts), readBy: "text" });
  return r.error ? r : { shot: r.shot, readBy: "text", kept: !!r.kept };
};

/** Makes (or remakes) the thread's numbered message exhibit from its confirmed screenshots */
window.makeTextShotExhibit = function makeTextShotExhibit(threadId) {
  const t = TextShots.find(caseData, threadId);
  if (!t) return { error: "No such thread." };
  const j = TextShots.joined(t, { confirmedOnly: true });
  if (!j.messages.length) return { error: "Confirm the screenshots first." };
  const pages = TextShots.pages(t, { shotLabel: uid => (tsExhibit(uid) || {}).id || "" });
  let ex = t.exhibitUid ? tsExhibit(t.exhibitUid) : null;
  const title = `Text messages with ${t.contact || "them"} (from screenshots)`;
  const days = j.messages.map(m => m.date).filter(Boolean);
  const desc = `${title}: ${j.messages.length} messages${days.length ? `, ${days[0]} to ${days[days.length - 1]}` : ""}, read from ${t.shots.filter(s => s.status === "confirmed").length} screenshots and checked.`;
  if (!ex) { ex = CaseDocs.add(caseData, { name: `${title}.txt`, userDescription: desc, description: title, relevance: "", pages: [] }, "exhibit"); t.exhibitUid = journalExhibitUid(ex); }
  else ex.userDescription = desc;
  ex.pages = pages.map(p => ({ sourceFile: `${title}.txt`, imageBase64: null, rawText: p.text, messageRange: [p.first, p.last] }));
  ex.pages.forEach((pg, i) => { pg.pageLabel = `${ex.id}, Pg ${i + 1}`; });
  ex.messageImport = { kind: "screenshots", title, count: j.messages.length, participants: [t.me || "Me", t.contact || "Them"], screenshots: t.shots.map(s => s.exhibitUid) };
  reindexExhibits();
  return { exhibit: ex, count: j.messages.length, gaps: j.gaps.length };
};

window.renderTextShots = function renderTextShots(wrap) {
  const e = esc, cand = textShotCandidates(), list = TextShots.threads(caseData);
  const thumb = ex => { const pg = (ex && ex.pages || [])[0]; return pg && pg.imageBase64 ? `<img class="ts-thumb" src="${e(pg.imageBase64)}" alt="${e(ex.id)}">` : `<div class="ts-thumb ts-thumb-none">No image</div>`; };
  const msgRow = (m, i) => `<div class="ts-msg ts-side-${e(m.side === "?" ? "unknown" : m.side)}" data-ts-msg="${i}">
      <select class="field-input" data-k="side" aria-label="Who sent message ${i + 1}"><option value="?"${m.side === "?" ? " selected" : ""}>Who sent it?</option><option value="me"${m.side === "me" ? " selected" : ""}>Me</option><option value="them"${m.side === "them" ? " selected" : ""}>Them</option></select>
      <input type="date" class="field-input" data-k="date" value="${e(m.date)}" aria-label="Date of message ${i + 1}">
      <input type="time" class="field-input" data-k="time" value="${e(m.time)}" aria-label="Time of message ${i + 1}">
      <textarea class="field-input" rows="2" data-k="text" aria-label="Text of message ${i + 1}">${e(m.text)}</textarea>
      <button type="button" class="btn btn-small" data-ts-del="${i}" aria-label="Remove message ${i + 1}">×</button></div>`;
  const threadHtml = t => {
    const j = TextShots.joined(t), joinAt = new Map(j.joins.map(x => [x.after, x.overlap])), gapAt = new Set(j.gaps.map(g => g.after));
    const all = t.shots.every(s => s.status === "confirmed");
    const made = t.exhibitUid ? tsExhibit(t.exhibitUid) : null;
    return `<section class="ts-thread" data-ts-thread="${e(t.id)}">
      <div class="ts-thread-head">
        <label>With <input class="field-input" data-ts-contact value="${e(t.contact)}" placeholder="Their name"></label>
        <label>Your name <input class="field-input" data-ts-me value="${e(t.me)}"></label>
        <span class="field-hint">${j.messages.length} message${j.messages.length === 1 ? "" : "s"} from ${t.shots.length} screenshot${t.shots.length === 1 ? "" : "s"}${j.unconfirmed ? ` · ${j.unconfirmed} to check` : " · all checked"}</span>
      </div>
      ${t.shots.map((s, si) => { const ex = tsExhibit(s.exhibitUid); return `
        <article class="ts-shot${s.status === "confirmed" ? " is-confirmed" : ""}" data-ts-shot="${e(s.exhibitUid)}">
          <button type="button" class="ts-view" data-ts-view="${tsIndex(s.exhibitUid)}" title="Open the screenshot">${thumb(ex)}<span>${e(ex ? ex.id : "Missing")}</span></button>
          <div class="ts-body">
            <label class="ts-date">Day of the first message (if the screenshot doesn't show it) <input type="date" class="field-input" data-ts-shotdate value="${e(s.date)}"${s.status === "confirmed" ? " disabled" : ""}></label>
            <fieldset class="ts-msgs"${s.status === "confirmed" ? " disabled" : ""}><legend class="sr-only">Messages</legend>${s.messages.map(msgRow).join("") || `<p class="field-hint">Not read yet.</p>`}</fieldset>
            <p class="field-hint">${s.status === "confirmed" ? "✓ Checked against the screenshot." : `Read by ${s.readBy === "model" ? "the AI model" : s.readBy === "person" ? "you" : "the text reader (set who sent each)"}. Compare with the screenshot, fix anything that's off, then confirm.`}</p>
            <div class="ts-actions">
              ${s.status === "confirmed" ? `<button type="button" class="btn btn-small" data-ts-unconfirm>Edit again</button>` : `<button type="button" class="btn btn-small btn-primary" data-ts-confirm>Messages match the screenshot</button><button type="button" class="btn btn-small" data-ts-add>Add a message</button><button type="button" class="btn btn-small" data-ts-read>Read again</button>`}
              <button type="button" class="btn btn-small" data-ts-move="-1"${si === 0 ? " disabled" : ""} aria-label="Move ${e(ex ? ex.id : "")} earlier">↑</button><button type="button" class="btn btn-small" data-ts-move="1"${si === t.shots.length - 1 ? " disabled" : ""} aria-label="Move ${e(ex ? ex.id : "")} later">↓</button>
            </div>
          </div>
        </article>
        ${joinAt.has(si) ? `<p class="ts-join">↕ ${joinAt.get(si)} message${joinAt.get(si) === 1 ? "" : "s"} also on the next screenshot, shown once.</p>` : ""}
        ${gapAt.has(si) ? `<p class="ts-gap">⚠ These two screenshots don't overlap: messages may be missing between them. Add a screenshot of that part if you have it.</p>` : ""}`; }).join("")}
      <div class="ts-actions">
        <button type="button" class="btn btn-primary" data-ts-make${all ? "" : " disabled"}>${made ? `Update ${e(made.id)}` : "Make a message exhibit"}</button>
        ${all ? "" : `<span class="field-hint">Confirm every screenshot first.</span>`}
        <button type="button" class="btn btn-small" data-ts-remove-thread>Forget this thread</button>
      </div>
    </section>`;
  };
  wrap.innerHTML = `
    <p class="field-hint">Have your texts as screenshots? Read them into messages you can cite. Put the screenshots in order, check each one's messages against the picture, and confirm. Overlapping screenshots are joined so no message is counted twice, and places where they don't overlap are pointed out. The screenshots stay as the evidence; each message points to the one it came from.</p>
    <div class="ts-pick">
      <label class="btn">Add screenshots<input type="file" accept="image/*" multiple hidden data-ts-upload></label>
      <span class="field-hint">${window.aiAvailable ? "Uses your AI model (with the picture if it can see images)." : "AI isn't set up, so the screenshot's text is used and you set who sent each message."}</span>
    </div>
    ${cand.length ? `<fieldset class="ts-cands"><legend>Screenshots not read yet (tick one thread's, in order)</legend>
      ${cand.map(c => `<label class="ts-cand"><input type="checkbox" data-ts-cand="${c.idx}" checked>${thumb(c.ex)}<span>${e(c.ex.id)}${c.ex.name ? ` · ${e(c.ex.name)}` : ""}</span></label>`).join("")}
      <div class="ts-new"><label>With <input class="field-input" data-ts-newcontact placeholder="Their name or number"></label><button type="button" class="btn btn-primary" data-ts-start>Read into a thread</button></div>
    </fieldset>` : list.length ? "" : `<p class="field-hint">No screenshots found yet. Add them above.</p>`}
    ${list.map(threadHtml).join("")}`;
};

window.openTextShots = async function openTextShots() {
  const wrap = document.createElement("div");
  wrap.className = "text-shots";
  const draw = () => renderTextShots(wrap);
  draw();
  const threadOf = el => el.closest("[data-ts-thread]")?.dataset.tsThread;
  const shotOf = el => el.closest("[data-ts-shot]")?.dataset.tsShot;
  const collect = shotEl => [...shotEl.querySelectorAll("[data-ts-msg]")].map(row => Object.fromEntries([...row.querySelectorAll("[data-k]")].map(f => [f.dataset.k, f.value])));
  const start = async idxs => {
    const all = CaseDocs.exhibits(caseData), uids = idxs.map(i => journalExhibitUid(all[i]));
    const r = TextShots.addThread(caseData, { contact: wrap.querySelector("[data-ts-newcontact]")?.value || "", exhibitUids: uids });
    if (r.error) return notify(r.error, "error");
    await Promise.all(r.thread.shots.map(s => readTextShot(r.thread.id, s.exhibitUid)));
    saveCaseState(); draw();
    notify(`Read ${r.thread.shots.length} screenshot${r.thread.shots.length === 1 ? "" : "s"}. Check each against its picture before confirming.`, "success");
  };
  wrap.addEventListener("change", async ev => {
    const t = ev.target;
    if (t.matches("[data-ts-upload]")) {
      const files = [...t.files];
      if (!files.length) return;
      const before = new Set(CaseDocs.exhibits(caseData));
      await handleFiles(files, "exhibits");
      const all = CaseDocs.exhibits(caseData), idxs = all.map((x, i) => (before.has(x) ? -1 : i)).filter(i => i >= 0);
      draw();
      if (idxs.length) notify(`${idxs.length} screenshot${idxs.length === 1 ? "" : "s"} added. Tick them in order and read them into a thread.`, "success");
      return;
    }
    const id = threadOf(t), th = id && TextShots.find(caseData, id);
    if (!th) return;
    if (t.matches("[data-ts-contact]")) th.contact = t.value.trim().slice(0, 120);
    else if (t.matches("[data-ts-me]")) th.me = t.value.trim().slice(0, 60) || "Me";
    else if (t.matches("[data-ts-shotdate]")) TextShots.setShot(caseData, id, shotOf(t), { date: t.value });
    else if (t.closest("[data-ts-msg]")) TextShots.setShot(caseData, id, shotOf(t), { messages: collect(t.closest("[data-ts-shot]")), readBy: "person" });
    else return;
    saveCaseState();
    if (t.matches("[data-ts-shotdate]") || t.dataset.k === "side") draw();
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.tsView != null) { if (Number(b.dataset.tsView) >= 0) openPageViewer("exhibit", Number(b.dataset.tsView), 0, b); return; }
    if (b.hasAttribute("data-ts-start")) {
      const idxs = [...wrap.querySelectorAll("[data-ts-cand]:checked")].map(x => Number(x.dataset.tsCand));
      if (!idxs.length) return notify("Tick the screenshots of one thread.", "info");
      b.disabled = true; b.textContent = "Reading…";
      return start(idxs);
    }
    const id = threadOf(b), uid = shotOf(b);
    if (!id) return;
    const shotEl = b.closest("[data-ts-shot]");
    if (b.dataset.tsDel != null) { const msgs = collect(shotEl); msgs.splice(Number(b.dataset.tsDel), 1); TextShots.setShot(caseData, id, uid, { messages: msgs, readBy: "person" }); }
    else if (b.hasAttribute("data-ts-add")) { const msgs = collect(shotEl); msgs.push({ side: "?", date: "", time: "", text: "…" }); TextShots.setShot(caseData, id, uid, { messages: msgs, readBy: "person" }); }
    else if (b.hasAttribute("data-ts-confirm")) { const r = TextShots.confirmShot(caseData, id, uid); if (r.error) return notify(r.error, "error"); }
    else if (b.hasAttribute("data-ts-unconfirm")) TextShots.confirmShot(caseData, id, uid, false);
    else if (b.hasAttribute("data-ts-read")) { b.disabled = true; await readTextShot(id, uid); }
    else if (b.dataset.tsMove) TextShots.moveShot(caseData, id, uid, Number(b.dataset.tsMove));
    else if (b.hasAttribute("data-ts-remove-thread")) TextShots.removeThread(caseData, id);
    else if (b.hasAttribute("data-ts-make")) {
      const r = makeTextShotExhibit(id);
      if (r.error) return notify(r.error, "error");
      notify(`${r.exhibit.id}: ${r.count} messages, each citing its screenshot.${r.gaps ? ` ${r.gaps} place${r.gaps === 1 ? "" : "s"} where messages may be missing are noted.` : ""}`, "success");
    } else return;
    saveCaseState(); draw();
  });
  await openDialog({ title: "Text message screenshots", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
