// Function Module: Notices and decision letters (#1211). Read a notice (the AI model if set up, else the text), see
// what it says with the words on the page, put its deadline on the calendar and open the area it belongs in.
// Logic in notice-reader.js.

const ntPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));
window.ntPending = null;   // { uid, cite, idx, reading, readBy, areas } until it's kept or discarded

/** Reads one exhibit for review; returns { reading, readBy, deadline, areas } or { error } */
window.readNoticeLetter = async function readNoticeLetter(exhibit, { useModel = window.readerUseModel ? readerUseModel("notice") : !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = ntPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let reading = NoticeReader.readText(pages), readBy = "text";
  let fromModel = null;
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: NoticeReader.messages(pages), temperature: 0, response_format: NoticeReader.SCHEMA }, `Reading the notice ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Notice · ${exhibit.id}`, group: "notice-reader", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      fromModel = NoticeReader.fromModel(parsed, pages);
      const merged = NoticeReader.merge(reading, fromModel);
      if (Object.keys(merged.fields).length > Object.keys(reading.fields).length) { reading = merged; readBy = "model"; }
    } catch { /* the text reader's reading stands */ }
  }
  if (!Object.keys(reading.fields).length) return { error: `Nothing from a notice was found in ${exhibit.id}.` };
  const areas = NoticeReader.areas(pages).filter(a => typeof window[a.open] === "function");
  ntPending = { uid: journalExhibitUid(exhibit), cite: exhibit.id, idx: (CaseDocs.exhibits(caseData) || []).indexOf(exhibit), reading, readBy, areas,
    alt: fromModel && window.ToCheck ? ToCheck.disagree("notice", fromModel, reading) : null };
  return { reading, readBy, deadline: NoticeReader.deadline(reading), areas };
};

/** Keeps what was read and puts its deadline on the calendar; returns { notice, added } or { error } */
window.keepNoticeLetter = function keepNoticeLetter({ area = "" } = {}) {
  if (!ntPending) return { error: "Read a notice first." };
  const p = ntPending;
  const out = NoticeReader.add(caseData, p.reading, { exhibitUid: p.uid, cite: p.cite, readBy: p.readBy, area: area || (p.areas[0] || {}).area || "" });
  if (out && out.notice && window.ToCheck) ToCheck.setAlt(out.notice, p.alt, "model");
  if (out && out.notice && window.askAgainDisagreements) askAgainDisagreements({ kind: "notice", recordId: out.notice.id }).catch(() => {});
  const ex = (CaseDocs.exhibits(caseData) || []).find(x => journalExhibitUid(x) === p.uid);
  if (ex) CaseDocs.addTag(caseData, ex, "notice");
  ntPending = null;
  saveCaseState();
  return out;
};

window.renderNoticeReader = function renderNoticeReader(wrap) {
  const e = esc, N = NoticeReader, all = CaseDocs.exhibits(caseData) || [];
  const kept = new Set(N.list(caseData).map(n => n.exhibitUid));
  const looks = all.map((ex, i) => ({ ex, i })).filter(x => !kept.has(journalExhibitUid(x.ex)) && N.looksLike(ntPages(x.ex).slice(0, 2).map(p => p.text).join("\n")));
  const order = [...looks.map(x => x.i), ...all.map((_, i) => i).filter(i => !looks.some(x => x.i === i))];
  const p = ntPending;
  const rows = (fields, quotes) => Object.keys(N.LABELS).map(k => { const v = fields[k], q = quotes[k]; return v == null || v === "" ? "" : `<tr><th>${e(N.LABELS[k])}</th><td>${e(N.show(k, v))}</td><td class="nt-quote">${q && q.quote ? `“${e(q.quote)}” <span class="nt-cite">${e(q.cite)}</span>` : ""}</td></tr>`; }).join("");
  const areaBtn = (a, idx) => `<button type="button" class="btn btn-small" data-nt-open="${e(a.open)}">Open ${e(a.area)}</button>`;
  let html = `<p class="field-hint">For a decision or demand with a date on it: a benefits denial, a tax notice, a VA decision, a FEMA letter, a code violation, an HOA or school letter. Check every date against the paper itself.</p>`;
  if (p) {
    const d = N.deadline(p.reading);
    html += `<section class="nt-review"><h3 class="nt-h">Read from ${p.idx >= 0 ? `<button type="button" class="btn-link" data-nt-view="${p.idx}">${e(p.cite)}</button>` : e(p.cite)} by ${p.readBy === "model" ? "the AI model" : "the text"}</h3>
      <div class="nt-table-wrap"><table class="nt-table"><tbody>${rows(p.reading.fields, p.reading.quotes)}</tbody></table></div>
      ${d ? `<p class="nt-due">Deadline: <strong>${e(d.due)}</strong> (${e(d.how)})</p>` : `<p class="nt-nodue">No deadline was found on it. If it has one, add it to the calendar yourself.</p>`}
      ${p.areas.length ? `<p class="field-hint">It looks like it belongs in <strong>${e(p.areas[0].area)}</strong>${p.areas.length > 1 ? ` (or ${p.areas.slice(1, 3).map(a => e(a.area)).join(", ")})` : ""}.</p>` : ""}
      <div class="nt-row">${p.areas.length ? `<label>Area <select class="field-input" data-nt-area>${p.areas.map(a => `<option>${e(a.area)}</option>`).join("")}<option value="">None</option></select></label>` : ""}
        <button type="button" class="btn btn-primary" data-nt-keep>${d ? "Keep it and add the deadline" : "Keep it"}</button><button type="button" class="btn" data-nt-discard>Discard</button></div></section>`;
  } else {
    html += `<div class="nt-row"><label>Exhibit <select class="field-input" data-nt-ex>${order.map(i => `<option value="${i}">${e(all[i].id)}${all[i].name || all[i].userDescription ? ` · ${e(all[i].name || all[i].userDescription)}` : ""}${looks.some(x => x.i === i) ? " (looks like one)" : ""}</option>`).join("") || `<option value="">No exhibits yet</option>`}</select></label>
      <button type="button" class="btn" data-nt-read${all.length ? "" : " disabled"}>Read the notice</button></div>`;
  }
  const list = N.list(caseData);
  html += `<h3 class="nt-h">Notices kept</h3>${list.length ? `<ul class="nt-list">${list.map(n => {
    const a = N.AREAS.find(x => x[0] === n.area), idx = all.findIndex(x => journalExhibitUid(x) === n.exhibitUid);
    return `<li class="nt-item${n.done ? " nt-done" : ""}"><div><strong>${e(n.fields.from || n.cite)}</strong>${n.fields.date ? ` <span class="nt-meta">dated ${e(n.fields.date)}</span>` : ""} ${idx >= 0 ? `<button type="button" class="btn-link" data-nt-view="${idx}">${e(all[idx].id)}</button>` : ""}</div>
      ${n.fields.decision ? `<div class="nt-meta">${e(n.fields.decision)}</div>` : ""}
      <div class="nt-row">${n.due ? `<span class="nt-badge">Due ${e(n.due)}</span>` : `<span class="nt-meta">No deadline</span>`}
        ${a && typeof window[a[1]] === "function" ? areaBtn({ area: a[0], open: a[1] }) : ""}
        <label class="nt-check"><input type="checkbox" data-nt-done="${e(n.id)}"${n.done ? " checked" : ""}> Answered</label>
        <button type="button" class="btn btn-small" data-nt-remove="${e(n.id)}">Remove</button></div></li>`;
  }).join("")}</ul>` : `<p class="field-hint">None yet.</p>`}`;
  wrap.innerHTML = html;
};

window.openNoticeReader = async function openNoticeReader() {
  const wrap = document.createElement("div");
  wrap.className = "notice-reader";
  const draw = () => renderNoticeReader(wrap);
  draw();
  let close = null;
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.ntDone) { NoticeReader.setDone(caseData, t.dataset.ntDone, t.checked); saveCaseState(); draw(); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.ntView) return openPageViewer("exhibit", Number(b.dataset.ntView), 0, b);
    if (b.hasAttribute("data-nt-read")) {
      const ex = (CaseDocs.exhibits(caseData) || [])[Number(wrap.querySelector("[data-nt-ex]").value)];
      b.disabled = true; b.textContent = "Reading…";
      const r = await readNoticeLetter(ex);
      if (r.error) notify(r.error, "error");
      return draw();
    }
    if (b.hasAttribute("data-nt-discard")) { ntPending = null; return draw(); }
    if (b.hasAttribute("data-nt-keep")) {
      const sel = wrap.querySelector("[data-nt-area]");
      const r = keepNoticeLetter({ area: sel ? sel.value : "" });
      if (r.error) return notify(r.error, "error");
      notify(r.notice.due ? `Kept; ${r.notice.due} is on the calendar.` : "Kept.", "success");
      renderAll?.();
      return draw();
    }
    if (b.dataset.ntRemove) { NoticeReader.remove(caseData, b.dataset.ntRemove); saveCaseState(); return draw(); }
    if (b.dataset.ntOpen) { if (close) close(); return window[b.dataset.ntOpen](); }
  });
  const shown = openDialog({ title: "Notices and decision letters", content: wrap, actions: [{ label: "Close", value: "close" }] });
  close = () => wrap.closest("dialog")?.close();
  await shown;
  renderAll?.();
};
