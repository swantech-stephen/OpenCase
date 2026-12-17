// Evidence → Depositions (issue #128): mark transcripts, search them by page:line, quote lines into the chronology
// with a "Smith Dep. 42:7–19" citation, and draft an outline for deposing a person.
window.openDepositions = async function openDepositions() {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const wrap = document.createElement("div");
  wrap.className = "depositions";

  const draw = () => {
    const exhibits = CaseDocs.exhibits(caseData);
    const marked = Depositions.transcripts(caseData);
    const plain = exhibits.filter(ex => !(ex.deposition && ex.deposition.witness));
    const persons = People.kept(caseData);
    wrap.innerHTML = `
      <h3 class="depo-heading">Transcripts</h3>
      ${marked.length ? `<ul class="depo-transcripts">${marked.map(ex => {
        const ls = Depositions.lines(ex);
        const span = ls.length ? `pages ${ls[0].page}–${ls[ls.length - 1].page}, ${ls.length} lines` : "no numbered lines found in its text";
        return `<li><strong>${esc(ex.id)}</strong> ${esc(ex.deposition.witness)}${ex.deposition.date ? `, ${esc(DiscoveryResponse.formatDate(ex.deposition.date) || ex.deposition.date)}` : ""} <span class="muted">(${span})</span>
          <button type="button" class="btn-action" data-errata="${esc(ex.id)}">Errata</button>
          <button type="button" class="btn-action" data-unmark="${esc(ex.id)}" aria-label="Unmark ${esc(ex.id)}">✕</button></li>`;
      }).join("")}</ul>` : `<p class="muted">No transcripts yet. Upload the transcript as evidence, then mark it here.</p>`}
      ${plain.length ? `<div class="depo-mark">
        <select class="field-input" data-mark-exhibit aria-label="Exhibit">${plain.map(ex => `<option value="${esc(ex.id)}">${esc(ex.id)} ${esc(ex.sourceFile || "")}</option>`).join("")}</select>
        <input class="field-input" data-mark-witness list="depo-people" placeholder="Witness" aria-label="Witness">
        <datalist id="depo-people">${persons.map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>
        <input class="field-input" type="date" data-mark-date aria-label="Date of deposition">
        <button type="button" class="btn" data-mark>Mark as transcript</button>
      </div>` : ""}

      ${marked.length ? `<h3 class="depo-heading">Search and quote</h3>
      <div class="depo-search"><input class="field-input" type="search" data-query placeholder="Words to find in the transcripts" aria-label="Search transcripts"></div>
      <ul class="depo-hits" aria-live="polite"></ul>
      <div class="depo-quote">
        <select class="field-input" data-q-exhibit aria-label="Transcript">${marked.map(ex => `<option value="${esc(ex.id)}">${esc(ex.id)} ${esc(ex.deposition.witness)}</option>`).join("")}</select>
        <input class="field-input" data-q-from placeholder="From 42:7" aria-label="From page:line">
        <input class="field-input" data-q-to placeholder="To 42:19" aria-label="To page:line">
        <button type="button" class="btn" data-quote>Add to chronology</button>
      </div>
      <p class="depo-preview muted"></p>` : ""}

      <h3 class="depo-heading">Outline</h3>
      ${persons.length ? `<div class="depo-outline">
        <select class="field-input" data-outline-person aria-label="Person to depose">${persons.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>
        <button type="button" class="btn" data-outline>Draft outline</button>
      </div><small class="field-hint">Built from the chronology (denied facts first, to pin down), the exhibits that mention them, their discovery answers and earlier testimony. In Agent mode, ask the agent to sharpen it.</small>`
        : `<p class="muted">Add the person under Case → People first.</p>`}`;
  };
  draw();

  const preview = () => {
    const el = wrap.querySelector(".depo-preview");
    if (!el) return;
    const from = wrap.querySelector("[data-q-from]").value.trim();
    if (!from) { el.textContent = ""; return; }
    const q = Depositions.quote(caseData, wrap.querySelector("[data-q-exhibit]").value, from, wrap.querySelector("[data-q-to]").value.trim() || from);
    el.textContent = q.error || `“${q.text}” (${q.cite})`;
  };
  wrap.addEventListener("input", ev => {
    if (ev.target.matches("[data-query]")) {
      const hits = Depositions.search(caseData, ev.target.value);
      wrap.querySelector(".depo-hits").innerHTML = hits.map(h =>
        `<li><button type="button" class="btn-link" data-hit="${esc(h.exhibit)}" data-ref="${h.page}:${h.line}">${esc(h.cite)}</button> ${esc(h.text)}</li>`).join("")
        || (ev.target.value.trim() ? `<li class="muted">No lines found.</li>` : "");
    } else if (ev.target.matches("[data-q-from], [data-q-to]")) preview();
  });
  wrap.addEventListener("change", ev => { if (ev.target.matches("[data-q-exhibit]")) preview(); });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.hit) {
      wrap.querySelector("[data-q-exhibit]").value = btn.dataset.hit;
      wrap.querySelector("[data-q-from]").value = btn.dataset.ref;
      wrap.querySelector("[data-q-to]").value = btn.dataset.ref;
      preview();
      return;
    }
    if (btn.dataset.errata) { openDepoErrata(btn.dataset.errata); return; }
    if (btn.hasAttribute("data-mark")) {
      const ex = CaseDocs.exhibits(caseData).find(e => e.id === wrap.querySelector("[data-mark-exhibit]").value);
      const witness = wrap.querySelector("[data-mark-witness]").value.trim();
      if (!ex) return;
      if (!witness) { notify("Name the witness whose deposition this is.", "error"); return; }
      ex.deposition = { witness, date: wrap.querySelector("[data-mark-date]").value };
      const n = Depositions.lines(ex).length;
      notify(n ? `${ex.id} is ${witness}'s deposition: ${n} numbered lines found.` : `${ex.id} is marked, but no numbered lines were found in its text, so it can't be quoted by page:line.`, n ? "success" : "info");
    } else if (btn.dataset.unmark) {
      const ex = CaseDocs.exhibits(caseData).find(e => e.id === btn.dataset.unmark);
      if (ex) delete ex.deposition;
    } else if (btn.hasAttribute("data-quote")) {
      const exId = wrap.querySelector("[data-q-exhibit]").value;
      const from = wrap.querySelector("[data-q-from]").value.trim();
      const q = Depositions.quote(caseData, exId, from, wrap.querySelector("[data-q-to]").value.trim() || from);
      if (q.error) { notify(q.error, "error"); return; }
      const ex = Depositions.find(caseData, exId);
      if (!caseData.timeline) caseData.timeline = [];
      caseData.timeline.push({ ...Depositions.chronologyFact(q, { date: DiscoveryResponse.formatDate(ex.deposition.date) || ex.deposition.date || "" }), servedBy: PartySide.defaultSide("timeline", caseData.partyRole, "manual") });
      notify(`Added to the chronology as Fact ${caseData.timeline.length}: ${q.cite}.`, "success");
      saveCaseState();
      renderAll();
      return;
    } else if (btn.hasAttribute("data-outline")) {
      const person = People.kept(caseData).find(p => p.id === wrap.querySelector("[data-outline-person]").value);
      if (person) { makeDepositionOutline(person); dialog?.close("close"); }
      return;
    } else return;
    saveCaseState();
    draw();
  });

  let dialog = null;
  const shown = openDialog({ title: "Depositions", content: wrap, actions: [{ label: "Close", value: "close" }] });
  dialog = wrap.closest("dialog");
  await shown;
  renderAll();
};

/** A deposition outline for a person, as a draft (work product, so no caption) */
window.makeDepositionOutline = function makeDepositionOutline(person, extraTopics = []) {
  const html = `<div data-template="deposition-outline" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">
    <h2 style="text-align: center;">DEPOSITION OUTLINE: ${String(person.name).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).toUpperCase()}</h2>
    <p style="text-align: center;"><em>Attorney work product</em></p>
    ${Depositions.outlineHtml(caseData, person, [...extraTopics, ...Contradictions.outlineTopics(caseData, person)])}
  </div>`;
  createDraft("deposition-outline", `Deposition outline: ${person.name}`, html);
};
