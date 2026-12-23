// Function Module: Start with your papers (#1370). The empty workspace's third way in: hand over what you already
// have. The files go through the ordinary upload (read, OCR where needed); then this window shows what the pile
// holds, by kind, with the dates ahead it found. The person ticks the dates to keep and presses a reader's button
// for a paper one can fill in; nothing is filed on its own. PaperSort (paper-sort.js) does the sorting.

/** The button on the empty workspace: pick the files, then show what they are */
window.startWithPapers = function startWithPapers() {
  paperSortAfterUpload = true;
  document.getElementById("fileInput")?.click();
};

/** Called by handleFiles when a batch of documents has been added: opens the review once, for that batch */
window.paperSortAfterBatch = function paperSortAfterBatch(firstNew, picked = 0) {
  const count = CaseDocs.exhibits(caseData).length;
  // A first pile dropped on an empty records matter (three papers or more) is shown sorted too, without the
  // button. A lawsuit's first upload is often a production or a set of exhibits, so there it waits for the button.
  const firstPile = !MatterType.isCourt(caseData) && firstNew === 0 && picked >= 3 && count >= 3;
  if (!paperSortAfterUpload && !firstPile) return false;
  paperSortAfterUpload = false;
  if (count <= firstNew) return false;
  openPaperSort({ only: Array.from({ length: count - firstNew }, (_, i) => firstNew + i) });
  return true;
};

/** Adds the ticked dates to Dates and renewals, as one change. `picks` is [{ index, n }] into the sorted list. */
window.addPaperDates = function addPaperDates(sorted, picks) {
  const items = sorted.groups.flatMap(g => g.items);
  const wanted = picks.map(p => { const item = items.find(i => i.index === p.index); return item && item.upcoming[p.n] ? PaperSort.renewalFor(item, item.upcoming[p.n]) : null; }).filter(Boolean);
  if (!wanted.length) return 0;
  checkpointCase("adding dates found on your papers");
  let added = 0;
  wanted.forEach(r => { if (!Renewals.add(caseData, r).error) added++; });
  if (added) { saveCaseState(); renderAll(); }
  return added;
};

/** Asks the AI to name one paper (#1382); returns { title, date, payee, amount, kind } or null. One short request. */
window.namePaperWithAi = async function namePaperWithAi(exhibit) {
  const text = DocKinds.textOf(exhibit, 6000);
  if (text.trim().length < 20) return null;
  const work = () => streamFetchJSON({ model: MODEL_NAME, messages: PaperSort.nameMessages(text), temperature: 0, response_format: PaperSort.NAME_SCHEMA }, `Naming ${exhibit.id}`);
  const reply = await (window.agentPool ? agentPool.run(work, { label: `Name · ${exhibit.id}`, group: "paper-sort" }) : work());
  const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
  const read = PaperSort.fromModel(parsed, text);
  return read.title ? read : null;
};

/** Keeps the ticked names and money lines as one change. `names` and `money` are exhibit indexes. Returns counts. */
window.keepPaperReadings = function keepPaperReadings(sorted, { names = [], money = [] } = {}) {
  const items = sorted.groups.flatMap(g => g.items).filter(i => i.ai);
  const docs = CaseDocs.exhibits(caseData);
  const toName = items.filter(i => names.includes(i.index) && docs[i.index]);
  const lines = items.filter(i => money.includes(i.index)).map(i => PaperSort.paymentFor(i, i.ai)).filter(Boolean);
  if (!toName.length && !lines.length) return { named: 0, lines: 0 };
  checkpointCase("naming papers with the AI");
  toName.forEach(i => { docs[i.index].userDescription = i.ai.title; i.title = i.ai.title; });
  const added = lines.length ? Payments.add(caseData, lines) : [];
  saveCaseState();
  renderAll();
  return { named: toName.length, lines: added.length };
};

window.openPaperSort = function openPaperSort({ only = null } = {}) {
  const sorted = PaperSort.sort(CaseDocs.exhibits(caseData), { only });
  const box = document.createElement("div");
  box.className = "paper-sort";
  const when = d => (d ? ClerkDates.formatDate(d) : "");
  const dollars = cents => "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ai = { running: false, done: 0, of: 0, ran: false, kept: false };
  const draw = () => {
    box.innerHTML = !sorted.total ? `<p class="muted">${esc(tr("No documents yet. Add papers, photos or scans in the panel on the left, or drop a whole folder there."))}</p>` : `
      <p class="muted">${esc(tr("Sorted by the words on each page. Nothing has been filed or sent; check anything you keep against the paper."))}</p>
      ${sorted.court && !MatterType.isCourt(caseData) ? `<p class="paper-sort-court" role="note">${esc(tr("Some of these are court papers. A lawsuit has its own tools: deadlines, discovery and filings."))}
        <button type="button" class="btn btn-small" data-act="lawsuit">${esc(tr("Make this matter a lawsuit"))}</button></p>` : ""}
      ${sorted.groups.map(g => `<section class="paper-sort-group"><h3>${esc(tr(g.label))} <span class="muted">${g.items.length}</span></h3><ul>
        ${g.items.map(item => `<li>
          <span class="paper-sort-title"><strong>${esc(item.id)}</strong> ${esc(item.title)}${item.date ? ` <span class="muted">· ${esc(when(item.date))}</span>` : ""}</span>
          ${item.reader && item.reader.read ? `<button type="button" class="btn btn-small" data-act="read" data-index="${item.index}" data-kind="${esc(item.reader.kind)}">${esc(tr("Read it as"))} ${esc(tr(item.reader.label))}</button>` : ""}
          ${item.upcoming.map((u, n) => `<label class="paper-sort-date"><input type="checkbox" data-index="${item.index}" data-n="${n}" checked>
            <span><strong>${esc(when(u.date))}</strong> <span class="muted">${esc(u.why)}</span></span></label>`).join("")}
          ${item.ai ? `<label class="paper-sort-ai"><input type="checkbox" data-name="${item.index}" checked${ai.kept ? " disabled" : ""}>
            <span>${esc(tr("Name it"))}: <strong>${esc(item.ai.title)}</strong></span></label>
            ${PaperSort.paymentFor(item, item.ai) ? `<label class="paper-sort-ai"><input type="checkbox" data-money="${item.index}" checked${ai.kept ? " disabled" : ""}>
            <span>${esc(tr("Money"))}: <strong>${esc(dollars(item.ai.amount))}</strong> ${esc(tr(Payments.KINDS[item.ai.kind]))}${item.ai.payee ? ` · ${esc(item.ai.payee)}` : ""}${item.ai.date ? ` · ${esc(when(item.ai.date))}` : ""}</span></label>` : ""}` : ""}
        </li>`).join("")}</ul></section>`).join("")}
      ${window.aiAvailable ? `<p class="paper-sort-ai-bar">
        ${ai.ran && !ai.running ? `<button type="button" class="btn btn-primary" data-act="keep-ai"${ai.kept ? " disabled" : ""}>${esc(tr("Keep the ticked names and amounts"))}</button>`
          : `<button type="button" class="btn" data-act="name-ai"${ai.running ? " disabled" : ""}>${esc(ai.running ? `${tr("Reading")} ${ai.done}/${ai.of}…` : tr("Name and read these with AI"))}</button>`}
        <span class="muted">${esc(tr("One short request per paper, to the AI you set up. An amount or a payee it gives is kept only if it is printed on the page."))}</span></p>` : ""}
      ${sorted.dates ? `<p><button type="button" class="btn btn-primary" data-act="dates">${esc(tr("Add the ticked dates to Dates and renewals"))}</button></p>` : ""}`;
  };
  draw();
  box.addEventListener("click", async ev => {
    const btn = ev.target.closest("[data-act]");
    if (!btn) return;
    if (btn.dataset.act === "lawsuit") { setMatterType("lawsuit"); draw(); notify(tr("This matter is now a lawsuit. The court tools are in the menus."), "success"); }
    if (btn.dataset.act === "name-ai") {
      const items = sorted.groups.flatMap(g => g.items), docs = CaseDocs.exhibits(caseData);
      Object.assign(ai, { running: true, done: 0, of: items.length });
      draw();
      let failed = 0;
      await Promise.all(items.map(async item => {
        try { item.ai = await namePaperWithAi(docs[item.index]); } catch { failed++; }
        ai.done++;
        if (box.isConnected) draw();
      }));
      Object.assign(ai, { running: false, ran: items.some(i => i.ai) });
      draw();
      if (failed) notify(tr("The AI couldn't read {n} of them.").replace("{n}", failed), "error");
      else if (!ai.ran) notify(tr("The AI found nothing to name."), "info");
    }
    if (btn.dataset.act === "keep-ai") {
      const picked = attr => [...box.querySelectorAll(`[data-${attr}]:checked`)].map(el => Number(el.dataset[attr]));
      const out = keepPaperReadings(sorted, { names: picked("name"), money: picked("money") });
      if (!out.named && !out.lines) return notify(tr("Tick at least one name or amount."), "info");
      ai.kept = true;
      draw();
      notify(tr("Named {a} and added {b} to Money. Undo takes it all back.").replace("{a}", out.named).replace("{b}", out.lines), "success");
    }
    if (btn.dataset.act === "dates") {
      const picks = [...box.querySelectorAll(".paper-sort-date input:checked")].map(el => ({ index: Number(el.dataset.index), n: Number(el.dataset.n) }));
      const added = addPaperDates(sorted, picks);
      notify(added ? tr("Added {n} to Dates and renewals.").replace("{n}", added) : tr("Tick at least one date."), added ? "success" : "info");
      if (added) { btn.disabled = true; box.querySelectorAll(".paper-sort-date input").forEach(el => { el.disabled = true; }); }
    }
    if (btn.dataset.act === "read") {
      btn.disabled = true;
      await readDocAsKind(Number(btn.dataset.index), btn.dataset.kind, { wait: false });
    }
  });
  openDialog({ title: "What is in your papers", content: box, actions: [{ label: "Done", value: "close", variant: "primary" }] });
};
