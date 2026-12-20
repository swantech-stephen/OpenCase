// Function Module: To check (#1215). Every field a reader filled in (pay stubs, estimates, the lease, tax forms,
// notices, loan statements, utility bills) that nobody has checked against the page yet, deadlines first. Checking
// one shows the field next to the page, with the words it was read from marked, and "Right" / "Fix it". Logic in
// to-check.js.

/** The exhibit a field was read from, and the page to show: the one its words are on, else the first */
window.toCheckPage = function toCheckPage(item) {
  const exs = CaseDocs.exhibits(caseData) || [];
  const idx = exs.findIndex(e => item.exhibitUid && e.uid === item.exhibitUid);
  if (idx < 0) return { idx: -1, ex: null, page: null, pageNo: 0, text: "" };
  const ex = exs[idx], pages = ex.pages || [], needles = ToCheck.needles(item).map(s => s.toLowerCase());
  const textOf = p => String((p && (p.rawText || p.text)) || "");
  let pageNo = pages.findIndex(p => needles.some(n => textOf(p).toLowerCase().includes(n)));
  if (pageNo < 0) pageNo = 0;
  return { idx, ex, page: pages[pageNo] || null, pageNo, text: textOf(pages[pageNo]) };
};

/** The page's text with the field's words marked */
window.toCheckMarked = function toCheckMarked(text, item) {
  const needles = ToCheck.needles(item).sort((a, b) => b.length - a.length);
  let html = esc(text.length > 4000 ? `${text.slice(0, 4000)}…` : text);
  for (const n of needles) {
    const re = new RegExp(esc(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (re.test(html)) { html = html.replace(re, m => `<mark class="tc-mark">${m}</mark>`); break; }
  }
  return html;
};

window.renderToCheck = function renderToCheck(wrap, ui) {
  const e = esc, items = ToCheck.pending(caseData), n = ToCheck.counts(caseData);
  const by = x => (x.readBy === "model" ? "the AI model" : x.readBy === "person" ? "you" : "the text reader");
  const kindOf = x => (x.weight === 2 ? `<span class="tc-tag tc-deadline">deadline</span>` : x.weight === 1 ? `<span class="tc-tag tc-amount">amount</span>` : "");
  if (ui.open && !items.some(x => x.id === ui.open)) ui.open = "";
  const cur = ui.open ? items.find(x => x.id === ui.open) : null;
  if (cur) {
    const p = toCheckPage(cur), img = p.page && /^data:image\//.test(String(p.page.imageBase64 || "")) ? p.page.imageBase64 : "";
    wrap.innerHTML = `<button type="button" class="btn btn-small" data-tc-back>← Back to the list</button>
      <div class="tc-check" data-tc-item="${e(cur.id)}">
        <div class="tc-page">${img ? `<img src="${e(img)}" alt="Page ${p.pageNo + 1} of ${e(p.ex.id)}">` : `<p class="muted">No page image${p.ex ? ` for ${e(p.ex.id)}` : ""}.</p>`}
          ${p.text ? `<div class="tc-text" aria-label="The page's text, with the words this was read from marked">${toCheckMarked(p.text, cur)}</div>` : ""}
          ${p.idx >= 0 ? `<button type="button" class="btn btn-small" data-tc-view="${p.idx}" data-tc-pg="${p.pageNo}">Open ${e(p.ex.id)}, page ${p.pageNo + 1}</button>` : ""}</div>
        <div class="tc-field">
          <p class="tc-area">${e(cur.area)} · ${e(cur.recordId)} ${kindOf(cur)}</p>
          <h3>${e(cur.label)}</h3>
          <p class="tc-value">${e(cur.shown)}</p>
          <p class="field-hint">Read by ${by(cur)}${cur.cite ? ` from ${e(cur.cite)}` : p.ex ? ` from ${e(p.ex.id)}` : ""}.${cur.quote ? ` It read: “${e(cur.quote)}”` : ""}</p>
          ${cur.alt != null ? `<div class="tc-disagree" role="note"><b>The two readers disagree.</b> ${cur.altBy === "model" ? "The AI model" : "The page-text reader"} read <b>${e(cur.altShown)}</b> here instead. Look at the page and pick the one it says, or type what it says.</div>` : ""}
          <p>Does the page say this?</p>
          <div class="tc-actions">
            <button type="button" class="btn btn-primary" data-tc-right>Right${cur.alt != null ? `: ${e(cur.shown)}` : ""}</button>
            ${cur.alt != null ? `<button type="button" class="btn" data-tc-alt>It says ${e(cur.altShown)}</button>` : ""}
            <button type="button" class="btn" data-tc-fixopen>Fix it</button>
          </div>
          <div class="tc-fix" ${ui.fixing ? "" : "hidden"}>
            <label>What the page says <input class="field-input" data-tc-value type="${cur.type === "date" ? "date" : "text"}" ${cur.type === "money" || cur.type === "number" ? 'inputmode="decimal"' : ""} value="${e(cur.type === "money" ? (Number(cur.value) / 100).toFixed(2) : String(cur.value))}"></label>
            <button type="button" class="btn btn-primary" data-tc-save>Save the fix</button>
          </div>
          <p class="field-hint">${items.length - 1} more to check after this.</p>
        </div>
      </div>`;
    return;
  }
  wrap.innerHTML = `<p class="field-hint">Readers fill in pay stubs, estimates, your lease, tax forms, notices, loan statements and utility bills from the page. A reader, and a small AI model most of all, can misread a number or a date. Look at each one next to the page once: where the page-text reader and the AI model read it differently comes first, then what starts a deadline, then amounts.</p>
    <p class="tc-counts"><b>${n.toCheck}</b> to check${n.disagree ? ` · ${n.disagree} the readers disagree on` : ""}${n.deadlines ? ` · ${n.deadlines} deadline${n.deadlines === 1 ? "" : "s"}` : ""}${n.amounts ? ` · ${n.amounts} amount${n.amounts === 1 ? "" : "s"}` : ""}${n.checked ? ` · ${n.checked} checked` : ""}</p>
    ${items.length ? `<ul class="tc-list">${items.map(x => `<li class="tc-row">
        <span class="tc-what"><b>${e(x.label)}</b>: ${e(x.shown)}${x.alt != null ? ` <span class="tc-or">or ${e(x.altShown)}?</span>` : ""} ${kindOf(x)}<br><span class="muted">${e(x.area)} · ${e(x.recordId)} · read by ${by(x)}</span></span>
        <button type="button" class="btn btn-small" data-tc-open="${e(x.id)}" aria-label="Check ${e(x.label)}: ${e(x.shown)}">Check</button></li>`).join("")}</ul>`
      : `<p class="tc-empty">Nothing to check: everything a reader filled in has been looked at.</p>`}`;
};

window.openToCheck = async function openToCheck() {
  const wrap = document.createElement("div");
  wrap.className = "to-check";
  const ui = { open: "", fixing: false };
  const draw = () => renderToCheck(wrap, ui);
  const next = () => { const left = ToCheck.pending(caseData); ui.open = left.length ? left[0].id : ""; ui.fixing = false; draw(); };
  draw();
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.tcOpen) { ui.open = b.dataset.tcOpen; ui.fixing = false; return draw(); }
    if (b.hasAttribute("data-tc-back")) { ui.open = ""; return draw(); }
    if (b.dataset.tcView) return openPageViewer("exhibit", Number(b.dataset.tcView), Number(b.dataset.tcPg) || 0, b);
    if (b.hasAttribute("data-tc-fixopen")) { ui.fixing = true; draw(); wrap.querySelector("[data-tc-value]")?.focus(); return; }
    if (b.hasAttribute("data-tc-right")) {
      const r = ToCheck.right(caseData, ui.open, { by: window.currentUserName || "" });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); return next();
    }
    if (b.hasAttribute("data-tc-alt")) {
      const cur = ToCheck.all(caseData).find(x => x.id === ui.open);
      if (!cur || cur.alt == null) return;
      const typed = cur.type === "money" ? (Number(cur.alt) / 100).toFixed(2) : String(cur.alt);
      const r = ToCheck.fix(caseData, ui.open, typed, { by: window.currentUserName || "" });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); notify("Changed to what the page says.", "success"); return next();
    }
    if (b.hasAttribute("data-tc-save")) {
      const r = ToCheck.fix(caseData, ui.open, wrap.querySelector("[data-tc-value]").value, { by: window.currentUserName || "" });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); notify("Fixed.", "success"); return next();
    }
  });
  await openDialog({ title: "To check", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
