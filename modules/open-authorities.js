// Table of authorities and contents (#601): the editor's "Tables" button. Measures which page each paragraph of
// the brief lands on (the editor's 8.5 × 11 page with 1-inch margins), finds every case, statute and rule with
// Authorities, and puts both tables at the cursor, or replaces the ones already in the brief.

const TOA_PAGE_PX = 9 * 96; // 11in page less two 1in margins, at 96px to the inch
const TOA_BLOCKS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, td";

/** { pieces: [{ text, page }], headings: [{ text, level, page }], pages } for some draft html */
window.measureBriefPages = function measureBriefPages(html) {
  const box = document.createElement("div");
  box.className = "pleading-paper";
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute; left:-10000px; top:0; width:8.5in; max-width:8.5in; min-height:0; padding:1in; visibility:hidden;";
  box.innerHTML = sanitizeHTML(html || "");
  box.querySelectorAll("[data-toa]").forEach(el => el.remove()); // the tables don't count toward the brief's pages
  document.body.appendChild(box);
  try {
    const top = box.getBoundingClientRect().top + parseFloat(getComputedStyle(box).paddingTop || "96");
    const pageOf = el => Math.max(1, Math.floor((el.getBoundingClientRect().top - top) / TOA_PAGE_PX) + 1);
    const leaves = [...box.querySelectorAll(TOA_BLOCKS)].filter(el => !el.querySelector(TOA_BLOCKS));
    const pieces = [], headings = [];
    for (const el of leaves) {
      const text = (el.innerText || el.textContent || "").trim();
      if (!text) continue;
      const page = pageOf(el), tag = el.tagName;
      pieces.push({ text, page });
      const boldText = [...el.querySelectorAll("strong, b")].map(b => b.textContent).join("").replace(/\s+/g, "");
      const bold = !!boldText && boldText === text.replace(/\s+/g, "");
      if (Authorities.isHeadingText(text, { tag, bold })) {
        // The numbering says the level when there is one (I. / A. / 1.), else the heading tag
        const level = /^[IVXLC]+\./.test(text) ? 1 : /^[A-Z]\./.test(text) ? 2 : /^\d+\./.test(text) ? 3 : /^H[1-4]$/.test(tag) ? Math.max(1, Number(tag[1]) - 1) : 3;
        headings.push({ text, level, page });
      }
    }
    // Text not in any block (a bare line in the editor) still counts
    if (!pieces.length && box.innerText.trim()) pieces.push({ text: box.innerText, page: 1 });
    const pages = Math.max(1, Math.ceil((box.scrollHeight - 192) / TOA_PAGE_PX));
    return { pieces, headings, pages };
  } finally { box.remove(); }
};

/** The tables for some draft html: { groups, headings, html, text, count } */
window.briefTables = function briefTables(html, { contents = true, authorities = true, exhibits = true } = {}) {
  const m = measureBriefPages(html);
  const groups = authorities ? Authorities.table(m.pieces) : [];
  const headings = contents ? m.headings : [];
  const ex = exhibits ? Authorities.exhibits(m.pieces, caseData) : [];
  return { groups, headings, exhibits: ex, pages: m.pages, count: Authorities.count(groups), html: Authorities.html({ headings, groups, exhibits: ex }), text: Authorities.text({ headings, groups, exhibits: ex }) };
};

// Put the block in place of the old tables, at the cursor, or at the top
function placeTables(container, blockHtml, { atCursor = true } = {}) {
  const tmp = document.createElement("div");
  tmp.innerHTML = blockHtml;
  const block = tmp.firstElementChild;
  const old = container.querySelector("[data-toa]");
  if (old) { old.replaceWith(block); return "updated"; }
  const sel = atCursor && window.getSelection && window.getSelection();
  let node = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
  if (node && container.contains(node) && node !== container) {
    while (node.parentNode !== container) node = node.parentNode;
    container.insertBefore(block, node);
  } else container.insertBefore(block, container.firstChild);
  return "added";
}

/** Put the tables into a draft (the open one by default). Returns { ok, how, count, headings, text } */
window.insertBriefTables = function insertBriefTables({ draftId, contents = true, authorities = true, exhibits = true } = {}) {
  if (typeof flushActiveDraft === "function") flushActiveDraft();
  const id = draftId || activeDraftId;
  const draft = (caseData.drafts || []).find(d => d.id === id);
  if (!draft) return { ok: false, error: "Open a draft first." };
  const t = briefTables(draft.html, { contents, authorities, exhibits });
  if (!t.html) return { ok: false, error: "This draft has no headings or citations to list yet.", ...t };
  const paper = document.getElementById("pleadingPaper");
  const open = paper && id === activeDraftId && document.getElementById("pleadingModal")?.open;
  let how;
  if (open) {
    how = placeTables(paper, t.html);
    flushActiveDraft();
  } else {
    const holder = document.createElement("div");
    holder.innerHTML = sanitizeHTML(draft.html);
    how = placeTables(holder, t.html, { atCursor: false });
    draft.html = holder.innerHTML;
    draft.updatedAt = new Date().toISOString();
    saveCaseState();
  }
  return { ok: true, how, count: t.count, headings: t.headings.length, exhibits: t.exhibits.length, missing: t.exhibits.filter(e => e.missing).map(e => e.label), pages: t.pages, text: t.text };
};

/** The editor button */
window.addBriefTables = function addBriefTables() {
  const r = insertBriefTables();
  if (!r.ok) { notify(r.error, "info"); return r; }
  notify(`${r.how === "updated" ? "Updated" : "Added"} the tables: ${r.headings} heading${r.headings === 1 ? "" : "s"}, ${r.count} authorit${r.count === 1 ? "y" : "ies"}${r.exhibits ? `, ${r.exhibits} exhibit${r.exhibits === 1 ? "" : "s"}` : ""}.${r.missing.length ? ` Not in the case: ${r.missing.join(", ")}.` : ""} Page numbers are estimated, so check them against the printed copy.`, "success");
  return r;
};
