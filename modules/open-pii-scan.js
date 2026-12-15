// Function Module: Evidence → Find personal info. Lists the Social Security numbers, birth dates, account and card
// numbers and listed names (a minor child's) found in the case's documents, page by page, and blacks out the
// ticked ones with Redact boxes (redactPersonalInfo). It only suggests: nothing is redacted until the person asks.
window.openPiiScan = async function openPiiScan() {
  const box = document.createElement("div");
  box.className = "pii-scan";
  let pages = [];
  const ticked = new Set(); // "p:h"
  const render = () => {
    pages = findPersonalInfo();
    const total = pages.reduce((n, p) => n + p.hits.length, 0);
    box.innerHTML = `
      <p class="field-hint">Court privacy rules (for example Fed. R. Civ. P. 5.2 and the state rules like it) say to leave out or black out these before a paper is filed, and they are worth blacking out before you produce documents too. This list comes from pattern matching, so read each one, and check pages it can't read (handwriting, photos).</p>
      <label class="pii-scan-terms">Also find these names or words <small class="muted">(a minor child's name, a home address; separate with commas)</small>
        <input type="text" class="pii-scan-terms-input" value="${esc(piiTerms().join(", "))}" placeholder="e.g. Jane Doe, 12 Elm Street">
      </label>
      ${total ? `
        <div class="pii-scan-bar">
          <strong>${total} found on ${pages.length} ${pages.length === 1 ? "page" : "pages"}</strong>
          <button type="button" class="btn btn-small" data-act="all">Tick all</button>
          <button type="button" class="btn btn-small" data-act="none">Untick all</button>
          <button type="button" class="btn btn-small btn-primary" data-act="redact">Black out ticked</button>
        </div>
        <ul class="pii-scan-list">
          ${pages.map((p, pi) => `<li class="pii-scan-page">
            <div class="pii-scan-head">
              <button type="button" class="btn-link" data-act="view" data-p="${pi}" title="Open this page">${esc(p.docLabel)}, Pg ${p.page + 1}</button>
              ${p.redacted ? `<span class="muted">${p.redacted} redaction${p.redacted === 1 ? "" : "s"} already</span>` : ""}
              ${p.hasImage ? "" : `<span class="pii-scan-warn" title="This page has text but no page image, so it can't be blacked out here. Fix the original file instead.">No page image</span>`}
            </div>
            ${p.hits.map((h, hi) => `<label class="pii-scan-hit">
              <input type="checkbox" data-key="${pi}:${hi}"${ticked.has(`${pi}:${hi}`) ? " checked" : ""}${p.hasImage ? "" : " disabled"}>
              <span class="pii-scan-kind">${esc(h.label)}</span> <code>${esc(h.text)}</code>
              <small class="muted">${esc(h.keep)}${h.kind === "term" ? "" : `: ${esc(PiiScan.masked(h))}`}</small>
            </label>`).join("")}
          </li>`).join("")}
        </ul>` : `<p class="muted">No Social Security numbers, birth dates, account or card numbers${piiTerms().length ? " or listed names" : ""} found in the text of the case's documents. Pages with no text yet (scans) are only searched after OCR reads them.</p>`}
      <div class="pii-scan-status" aria-live="polite"></div>`;
  };
  render();
  box.addEventListener("change", ev => {
    const t = ev.target;
    if (t.matches(".pii-scan-terms-input")) { setPiiTerms(t.value.split(",")); ticked.clear(); render(); return; }
    if (t.dataset.key) t.checked ? ticked.add(t.dataset.key) : ticked.delete(t.dataset.key);
  });
  const redact = async button => {
    if (!ticked.size) { notify("Tick what to black out first.", "info"); return; }
    const chosen = pages.map((p, pi) => ({ ...p, hits: p.hits.filter((_, hi) => ticked.has(`${pi}:${hi}`)) })).filter(p => p.hits.length);
    const status = box.querySelector(".pii-scan-status");
    button.disabled = true;
    let res;
    try { res = await redactPersonalInfo(chosen, { onProgress: (n, of, where) => { status.textContent = `Reading ${where} (${n} of ${of})…`; } }); }
    finally { button.disabled = false; }
    ticked.clear();
    render();
    const missed = res.missed.length ? ` ${res.missed.length} couldn't be placed (${res.missed.slice(0, 3).map(m => `${m.docLabel} Pg ${m.page + 1}: ${m.why}`).join("; ")}); open the page and draw those boxes yourself.` : "";
    const msg = `Added ${res.boxes} redaction${res.boxes === 1 ? "" : "s"} on ${res.pages} page${res.pages === 1 ? "" : "s"}.${missed} Check each page before you file or produce it.`;
    box.querySelector(".pii-scan-status").textContent = msg;
    notify(msg, res.boxes ? "success" : "error");
  };
  box.addEventListener("click", ev => {
    const b = ev.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "redact") { redact(b); return; }
    if (b.dataset.act === "view") {
      const p = pages[Number(b.dataset.p)];
      openPageViewer(p.kind, p.index, p.page, b);
      return;
    }
    ticked.clear();
    if (b.dataset.act === "all") pages.forEach((p, pi) => p.hasImage && p.hits.forEach((_, hi) => ticked.add(`${pi}:${hi}`)));
    render();
  });
  return openDialog({ title: "Find personal info", content: box, actions: [{ label: "Done", value: "done" }] }).then(v => { renderAll(); return v; });
};
