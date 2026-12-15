// "Compare two documents" (issue #348): pick two documents or exhibits (and page ranges), see what changed
// side by side, and save a change to the chronology citing both pages. DocCompare (doc-compare.js) does the work.

/** The two documents' pages, compared; the same function the agent tool calls */
window.compareCaseDocuments = function compareCaseDocuments({ a, b, aFrom, aTo, bFrom, bTo, ignoreCase = false, ignorePunctuation = false }) {
  const pick = (ref, from, to) => {
    const found = DiscoveryAudit.findDocument(caseData, ref);
    if (!found) throw new Error(`No document called "${ref}".`);
    const pages = DocIngest.docPages(found.doc);
    const first = Math.max(1, parseInt(from, 10) || 1), last = Math.min(pages.length, parseInt(to, 10) || pages.length);
    return { label: found.label, pages: pages.slice(first - 1, last) };
  };
  const A = pick(a, aFrom, aTo), B = pick(b, bFrom, bTo);
  if (!A.pages.some(p => String(p.text || "").trim()) || !B.pages.some(p => String(p.text || "").trim())) throw new Error("One of them has no text yet. Read it first (OCR) or type its text.");
  return { labelA: A.label, labelB: B.label, ...DocCompare.compare(A.pages, B.pages, { ignoreCase, ignorePunctuation }) };
};

/** Saves one change as a chronology fact citing both documents' pages */
window.saveComparisonFact = function saveComparisonFact(hunk, labelA, labelB, date = "") {
  caseData.timeline = caseData.timeline || [];
  const event = DocCompare.toFact(hunk, labelA, labelB);
  if (caseData.timeline.some(e => e && e.event === event)) return { error: "That change is already in the chronology." };
  caseData.timeline.push({ date, event, status: "Pending", response: "", servedBy: PartySide.normalizeSide("", PartySide.defaultSide("timeline", caseData.partyRole, "manual")) });
  saveCaseState();
  renderAll();
  return { index: caseData.timeline.length - 1, event };
};

window.openDocCompare = function openDocCompare(preset = {}) {
  const docs = DiscoveryAudit.listDocuments(caseData).filter(d => d.pageCount);
  const content = document.createElement("div");
  content.className = "doc-compare";
  if (docs.length < 2) {
    content.innerHTML = `<p>${esc(tr("Add at least two documents or exhibits with text to compare them."))}</p>`;
    return openDialog({ title: tr("Compare two documents"), content, actions: [{ label: tr("Close"), value: "close" }] });
  }
  const options = sel => docs.map(d => `<option value="${esc(d.label)}"${d.label === sel ? " selected" : ""}>${esc(d.label)}${d.name ? ` · ${esc(d.name)}` : ""} (${d.pageCount} ${tr(d.pageCount === 1 ? "page" : "pages")})</option>`).join("");
  const side = (key, sel) => `
    <fieldset class="dc-side"><legend>${esc(tr(key === "a" ? "First (older)" : "Second (newer)"))}</legend>
      <select class="field-input" data-dc="${key}" aria-label="${esc(tr(key === "a" ? "First document" : "Second document"))}">${options(sel)}</select>
      <label class="dc-range">${esc(tr("Pages"))} <input class="field-input" type="number" min="1" data-dc="${key}From" placeholder="1"> – <input class="field-input" type="number" min="1" data-dc="${key}To" placeholder="${esc(tr("end"))}"></label>
    </fieldset>`;
  content.innerHTML = `
    <div class="dc-pick">${side("a", preset.a || docs[0].label)}${side("b", preset.b || docs[1].label)}</div>
    <label><input type="checkbox" data-dc="ignoreCase"> ${esc(tr("Ignore capital letters"))}</label>
    <label><input type="checkbox" data-dc="ignorePunctuation"> ${esc(tr("Ignore punctuation"))}</label>
    <p><button type="button" class="btn btn-primary" data-dc-go>${esc(tr("Compare"))}</button>
      <label class="dc-only"><input type="checkbox" data-dc="changesOnly" checked> ${esc(tr("Show only the changes"))}</label></p>
    <div class="dc-result" role="region" aria-live="polite"></div>`;
  const val = k => content.querySelector(`[data-dc="${k}"]`);
  let last = null;
  const draw = () => {
    const box = content.querySelector(".dc-result");
    if (!last) return;
    const { hunks, stats, labelA, labelB } = last;
    const only = val("changesOnly").checked;
    const ctx = (t, where) => !t ? "" : where === "before" ? `<span class="dc-context">…${esc(t)}</span> ` : ` <span class="dc-context">${esc(t)}…</span>`;
    const cite = (label, pages) => pages.length ? DocCompare.pageCite(label, pages) : "";
    const rows = hunks.map((h, i) => {
      if (h.type === "same") {
        if (only) return "";
        return `<div class="dc-row dc-same"><div>${esc(h.a.text)}</div><div>${esc(h.b.text)}</div></div>`;
      }
      if (h.type === "moved" && !h.a.words) return `<div class="dc-row dc-moved" data-hunk="${i}"><div class="dc-note">${esc(tr("Moved here from"))} ${esc(cite(labelA, h.movedFrom || []))}</div><div><span class="dc-tag">${esc(tr("moved"))}</span> ${esc(h.b.text)} <span class="dc-cite">${esc(cite(labelB, h.b.pages))}</span></div></div>`;
      return `<div class="dc-row dc-${h.type}" data-hunk="${i}">
        <div>${h.a.words ? `${ctx(h.before, "before")}<del>${esc(h.a.text)}</del>${ctx(h.after, "after")} <div class="dc-cite">${esc(cite(labelA, h.a.pages))}</div>` : `<span class="dc-note">${esc(tr("(not in this one)"))}</span>`}</div>
        <div>${h.b.words ? `${ctx(h.beforeB, "before")}<ins>${esc(h.b.text)}</ins>${ctx(h.afterB, "after")} <div class="dc-cite">${esc(cite(labelB, h.b.pages))}</div>` : h.type === "moved" ? `<span class="dc-note">${esc(tr("Moved to"))} ${esc(cite(labelB, h.movedTo || []))}</span>` : `<span class="dc-note">${esc(tr("(not in this one)"))}</span>`}</div>
        <div class="dc-actions"><span class="dc-tag">${esc(tr(h.type))}</span> <button type="button" class="btn btn-sm" data-dc-save="${i}">${esc(tr("Save as a fact"))}</button></div>
      </div>`;
    }).join("");
    const changes = stats.changed + stats.added + stats.removed + stats.moved;
    box.innerHTML = `
      <p class="dc-stats">${changes ? `${changes} ${esc(tr(changes === 1 ? "change" : "changes"))}: ${stats.changed} ${esc(tr("changed"))}, ${stats.added} ${esc(tr("added"))}, ${stats.removed} ${esc(tr("removed"))}, ${stats.moved} ${esc(tr("moved"))}.` : esc(tr("No differences in the words."))}</p>
      <div class="dc-head"><div>${esc(labelA)}</div><div>${esc(labelB)}</div></div>
      <div class="dc-rows" data-no-translate>${rows}</div>`;
    box.querySelectorAll("[data-dc-save]").forEach(btn => btn.onclick = () => {
      const r = saveComparisonFact(hunks[+btn.dataset.dcSave], labelA, labelB);
      btn.disabled = true;
      btn.textContent = r.error ? tr("Already saved") : tr("Saved");
    });
  };
  content.querySelector("[data-dc-go]").onclick = () => {
    try {
      last = compareCaseDocuments({ a: val("a").value, b: val("b").value, aFrom: val("aFrom").value, aTo: val("aTo").value, bFrom: val("bFrom").value, bTo: val("bTo").value, ignoreCase: val("ignoreCase").checked, ignorePunctuation: val("ignorePunctuation").checked });
      draw();
    } catch (e) {
      last = null;
      content.querySelector(".dc-result").innerHTML = `<p class="field-error">${esc(e.message)}</p>`;
    }
  };
  val("changesOnly").onchange = draw;
  if (preset.run) setTimeout(() => content.querySelector("[data-dc-go]").click());
  const shown = openDialog({ title: tr("Compare two documents"), content, actions: [{ label: tr("Close"), value: "close" }] });
  content.closest("dialog")?.classList.add("doc-compare-dialog");
  return shown;
};
