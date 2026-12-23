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

/**
 * The next fields to check as the Check phone app's batch (#1229): each with the page text near its words, and the page
 * image to send (the caller uploads it and puts the packet id in item.page). Deadlines and amounts first.
 */
window.toCheckBatch = function toCheckBatch({ count = 20 } = {}) {
  return ToCheck.pending(caseData).slice(0, count).map(x => {
    const p = toCheckPage(x), lower = p.text.toLowerCase();
    const needles = ToCheck.needles(x);
    const at = needles.map(n => lower.indexOf(n.toLowerCase())).find(i => i >= 0);
    const from = at == null ? 0 : Math.max(0, at - 500);
    const text = p.text.slice(from, from + 1200).trim();
    // When the two readers disagree (#1243): the other reading and its words on the page go too
    const other = x.alt != null ? { alt: x.altShown, altBy: x.altBy, altNeedles: ToCheck.needles({ ...x, quote: "", value: x.alt, shown: x.altShown }) } : {};
    return { item: { id: x.id, area: x.area, label: x.label, type: x.type, shown: x.shown, quote: x.quote, cite: x.cite, needles, text: (from ? "…" : "") + text, page: 0, ...other },
      image: p.page && p.page.imageBase64 };
  });
};

/** Sends the next fields to the Check phone app (#1229). Returns { fields, pages, phones } or { error } */
window.sendToCheckToPhone = async function sendToCheckToPhone({ count = 20, onProgress = null } = {}) {
  if (window.IS_DEMO) return { error: "Phone apps connect to SuperSuit running on your own computer, so the demo has none." };
  const batch = toCheckBatch({ count });
  if (!batch.length) return { error: "Nothing to check." };
  try {
    const cleared = await fetch("/api/companion/packet/check", { method: "DELETE" });
    if (!cleared.ok) return { error: (await cleared.json().catch(() => ({}))).error || `HTTP ${cleared.status}` };
    const sent = new Map();   // the same page for several fields goes once
    let pages = 0;
    for (let i = 0; i < batch.length; i++) {
      const b = batch[i];
      if (b.image) {
        if (!sent.has(b.image)) {
          const blob = await courtDayPageImage(b.image);
          if (blob) {
            const r = await fetch("/api/companion/packet/check/file", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
            const out = await r.json().catch(() => ({}));
            if (!r.ok) return { error: out.error || `HTTP ${r.status}` };
            sent.set(b.image, out.id); pages++;
          } else sent.set(b.image, 0);
        }
        b.item.page = sent.get(b.image);
      }
      onProgress?.(i + 1, batch.length);
    }
    const packet = { key: `b${Date.now()}`, caseTitle: (i => i.caseName || [i.plaintiff, i.defendant].filter(Boolean).join(" v. "))(caseData.caseInfo || {}), items: batch.map(b => b.item), sentAt: new Date().toISOString() };
    const r = await fetch("/api/companion/config/check", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(packet) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { error: out.error || `HTTP ${r.status}` };
    const apps = await (await fetch("/api/companion/apps")).json().catch(() => ({ links: [] }));
    return { fields: batch.length, pages, phones: (apps.links || []).filter(l => l.app === "check").length };
  } catch {
    return { error: "SuperSuit couldn't reach its server. Try again." };
  }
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
          ${cur.askedAgain === "kept" || cur.askedAgain === "other" ? `<div class="tc-asked" role="note">The two readers disagreed. Asked again about this field alone, the AI model picked <b>${e(cur.shown)}</b>, and the page has it next to “${e(cur.label)}”. Still worth a look.</div>` : ""}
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
    ${items.length ? `<p class="tc-phone"><button type="button" class="btn" data-tc-phone>Send the next ${Math.min(20, items.length)} to my phone</button> <span class="field-hint">Check them in a spare minute with the Check phone app, even with no signal. Answers come back to Phone apps for you to accept.</span>${ui.sent ? ` <span class="tc-sent" role="status">${e(ui.sent)}</span>` : ""}</p>
      <ul class="tc-list">${items.map(x => `<li class="tc-row">
        <span class="tc-what"><b>${e(x.label)}</b>: ${e(x.shown)}${x.alt != null ? ` <span class="tc-or">or ${e(x.altShown)}?</span>` : ""} ${kindOf(x)}<br><span class="muted">${e(x.area)} · ${e(x.recordId)} · read by ${by(x)}${x.askedAgain === "kept" || x.askedAgain === "other" ? ", asked again" : ""}</span></span>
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
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-tc-phone")) {
      b.disabled = true;
      const r = await sendToCheckToPhone({ onProgress: (d, t) => { b.textContent = `Sending ${d} of ${t}…`; } });
      if (r.error) { notify(r.error, "error"); return draw(); }
      ui.sent = `Sent ${r.fields} field${r.fields === 1 ? "" : "s"}${r.pages ? ` with ${r.pages} page${r.pages === 1 ? "" : "s"}` : ""}. ${r.phones ? "Open Check on your phone to get them." : "Add the Check app in Phone apps, then open it on your phone."}`;
      return draw();
    }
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
