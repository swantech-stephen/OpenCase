// Function Module: Court orders (#1235). Read an order (the text first, then the AI model if set up), see what it
// requires and the dates it sets with the words in the order, keep it, check each date in To check (or confirm it
// all against the paper), and its deadlines go on the calendar. The ruling goes to After a ruling with its entered
// date. Logic in order-reader.js.

const orPages = ex => (ex.pages || []).map((p, i) => ({ text: String(p.rawText || p.textExtract || p.extractedText || p.text || ""), cite: `${ex.id}, Pg ${i + 1}` }));
window.orPending = null;   // { uid, cite, idx, reading, readBy } until it's kept or discarded

/** Reads one exhibit for review; returns { reading, readBy } or { error } */
window.readCourtOrder = async function readCourtOrder(exhibit, { useModel = window.readerUseModel ? readerUseModel("order") : !!window.aiAvailable, outside = false } = {}) {
  if (!exhibit) return { error: "No such exhibit." };
  const pages = orPages(exhibit);
  if (!pages.some(p => p.text.trim())) return { error: `${exhibit.id} has no text to read. Run text recognition on it first.` };
  let reading = OrderReader.readText(pages), readBy = "text";
  if (useModel) {
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: OrderReader.messages(pages), temperature: 0, response_format: OrderReader.SCHEMA }, `Reading the order ${exhibit.id}`);
      const reply = await (window.agentPool ? agentPool.run(work, { label: `Court order · ${exhibit.id}`, group: "order-reader", outside }) : work());
      const parsed = typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
      const merged = OrderReader.merge(reading, OrderReader.fromModel(parsed, pages));
      if (OrderReader.count(merged) > OrderReader.count(reading)) { reading = merged; readBy = "model"; }
    } catch { /* the text reader's reading stands */ }
  }
  if (!OrderReader.count(reading)) return { error: `Nothing from an order was found in ${exhibit.id}.` };
  orPending = { uid: journalExhibitUid(exhibit), cite: exhibit.id, idx: (CaseDocs.exhibits(caseData) || []).indexOf(exhibit), reading, readBy };
  return { reading, readBy };
};

/** Keeps what was read: its fields wait in To check, and the ruling goes to After a ruling. Returns { order } or { error } */
window.keepCourtOrder = function keepCourtOrder() {
  if (!orPending) return { error: "Read an order first." };
  const p = orPending;
  const out = OrderReader.add(caseData, p.reading, { exhibitUid: p.uid, cite: p.cite, readBy: p.readBy });
  const o = out.order;
  const rf = OrderReader.rulingFields(o);
  if (window.AfterRuling && rf.enteredOn) {
    const have = o.rulingId && AfterRuling.find(caseData, o.rulingId);
    if (have) AfterRuling.edit(caseData, have.id, rf);
    else { const r = AfterRuling.add(caseData, rf); if (r.ruling) o.rulingId = r.ruling.id; }
  }
  const ex = (CaseDocs.exhibits(caseData) || []).find(x => journalExhibitUid(x) === p.uid);
  if (ex) CaseDocs.addTag(caseData, ex, "order");
  orPending = null;
  saveCaseState();
  return out;
};

/** Marks every field of an order checked against the paper; its deadlines go on the calendar */
window.confirmCourtOrder = function confirmCourtOrder(id) {
  const o = OrderReader.find(caseData, id);
  if (!o) return { error: `No order ${id}.` };
  for (const x of ToCheck.pending(caseData).filter(x => x.kind === "order" && x.recordId === id)) ToCheck.right(caseData, x.id, { by: window.currentUserName || "" });
  OrderReader.confirm(caseData, id, true);
  saveCaseState();
  return { order: o, entries: OrderReader.deadlineEntries(caseData).filter(e => e.id.startsWith(`order-${id}-`)) };
};

window.renderOrderReader = function renderOrderReader(wrap) {
  const e = esc, O = OrderReader, all = CaseDocs.exhibits(caseData) || [];
  const kept = new Set(O.list(caseData).map(o => o.exhibitUid));
  const looks = all.map((ex, i) => ({ ex, i })).filter(x => !kept.has(journalExhibitUid(x.ex)) && O.looksLike(orPages(x.ex).slice(0, 3).map(p => p.text).join("\n")));
  const order = [...looks.map(x => x.i), ...all.map((_, i) => i).filter(i => !looks.some(x => x.i === i))];
  const quote = q => (q && q.quote ? `“${e(q.quote)}” <span class="or-cite">${e(q.cite || "")}</span>` : "");
  const table = o => `<div class="or-table-wrap"><table class="or-table"><tbody>
    ${Object.keys(O.LABELS).map(k => (o.fields[k] ? `<tr><th>${e(O.LABELS[k])}</th><td>${e(o.fields[k])}</td><td class="or-quote">${quote(o.quotes[k])}</td></tr>` : "")).join("")}
    </tbody></table></div>
    <h4 class="or-h4">What it requires</h4>
    ${(o.reqs || []).length ? `<ul class="or-reqs">${o.reqs.map(q => { const d = O.due(o, q); return `<li><div><strong>${e(q.who || "Someone")}</strong>: ${e(q.what)}</div>
      <div class="or-due">${d ? `Due <strong>${e(d)}</strong> <span class="or-how">(${e(O.dueHow(o, q))})</span>` : `<span class="or-how">No date yet: ${e(O.dueHow(o, q) || "no time limit was found")}</span>`}</div>
      <div class="or-quote">${quote(q)}</div></li>`; }).join("")}</ul>` : `<p class="field-hint">No requirement with a time limit was found. Read the order itself for anything it asks of you.</p>`}
    <h4 class="or-h4">Dates it sets</h4>
    ${(o.dates || []).length ? `<ul class="or-reqs">${o.dates.map(d => `<li><div><strong>${e(d.what)}</strong> on ${e(d.date)}${d.time ? ` at ${e(d.time)}` : ""}</div><div class="or-quote">${quote(d)}</div></li>`).join("")}</ul>` : `<p class="field-hint">No hearing or other date was found.</p>`}`;
  let html = `<p class="field-hint">For an order or ruling from the court: what was granted or denied, what each side must do and by when, and the dates it sets. A reader can miss or misread one. Check every date against the order itself before you rely on it.</p>`;
  const p = orPending;
  if (p) {
    html += `<section class="or-review"><h3 class="or-h">Read from ${p.idx >= 0 ? `<button type="button" class="btn-link" data-or-view="${p.idx}">${e(p.cite)}</button>` : e(p.cite)} by ${p.readBy === "model" ? "the text and the AI model" : "the text"}</h3>
      ${table(p.reading)}
      <div class="or-row"><button type="button" class="btn btn-primary" data-or-keep>Keep it</button><button type="button" class="btn" data-or-discard>Discard</button></div>
      <p class="field-hint">Keeping it puts each date in To check. Its deadlines go on the calendar once you've checked them against the order.</p></section>`;
  } else {
    html += `<div class="or-row"><label>Exhibit <select class="field-input" data-or-ex>${order.map(i => `<option value="${i}">${e(all[i].id)}${all[i].name || all[i].userDescription ? ` · ${e(all[i].name || all[i].userDescription)}` : ""}${looks.some(x => x.i === i) ? " (looks like an order)" : ""}</option>`).join("") || `<option value="">No exhibits yet</option>`}</select></label>
      <button type="button" class="btn" data-or-read${all.length ? "" : " disabled"}>Read the order</button></div>`;
  }
  const list = O.list(caseData);
  const waiting = id => ToCheck.pending(caseData).filter(x => x.kind === "order" && x.recordId === id).length;
  html += `<h3 class="or-h">Orders kept</h3>${list.length ? `<ul class="or-list">${list.map(o => {
    const idx = all.findIndex(x => journalExhibitUid(x) === o.exhibitUid), n = o.confirmed ? 0 : waiting(o.id);
    const on = O.deadlineEntries(caseData).filter(x => x.id.startsWith(`order-${o.id}-`));
    return `<li class="or-item"><div><strong>${e(o.fields.title || o.cite)}</strong>${o.fields.entered ? ` <span class="or-meta">entered ${e(o.fields.entered)}</span>` : ""} ${idx >= 0 ? `<button type="button" class="btn-link" data-or-view="${idx}">${e(all[idx].id)}</button>` : ""}</div>
      ${o.fields.outcome ? `<div class="or-meta">${e(o.fields.outcome)}</div>` : ""}
      <details class="or-more"><summary>What it requires and the dates it sets</summary>${table(o)}</details>
      <div class="or-row">${n ? `<span class="or-badge">${n} to check</span><button type="button" class="btn btn-small" data-or-check>Check them</button><button type="button" class="btn btn-small" data-or-confirm="${e(o.id)}">I checked it all against the order</button>` : `<span class="or-ok">Checked</span>`}
        <span class="or-meta">${on.length ? `${on.length} on the calendar` : "Nothing on the calendar yet"}</span>
        ${o.rulingId && typeof window.openAfterRuling === "function" ? `<button type="button" class="btn btn-small" data-or-ruling>After a ruling</button>` : ""}
        <button type="button" class="btn btn-small" data-or-remove="${e(o.id)}">Remove</button></div></li>`;
  }).join("")}</ul>` : `<p class="field-hint">None yet.</p>`}`;
  wrap.innerHTML = html;
};

window.openOrderReader = async function openOrderReader() {
  const wrap = document.createElement("div");
  wrap.className = "order-reader";
  const draw = () => renderOrderReader(wrap);
  draw();
  const close = () => wrap.closest("dialog")?.close();
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.orView) return openPageViewer("exhibit", Number(b.dataset.orView), 0, b);
    if (b.hasAttribute("data-or-read")) {
      const ex = (CaseDocs.exhibits(caseData) || [])[Number(wrap.querySelector("[data-or-ex]").value)];
      b.disabled = true; b.textContent = "Reading…";
      const r = await readCourtOrder(ex);
      if (r.error) notify(r.error, "error");
      return draw();
    }
    if (b.hasAttribute("data-or-discard")) { orPending = null; return draw(); }
    if (b.hasAttribute("data-or-keep")) {
      const r = keepCourtOrder();
      if (r.error) return notify(r.error, "error");
      notify("Kept. Check its dates against the order next.", "success");
      renderAll?.();
      return draw();
    }
    if (b.dataset.orConfirm) {
      const ok = await confirmDialog({ title: "Checked against the order?", message: "Only if you've read each date and requirement against the order itself. Its deadlines then go on the calendar.", confirmLabel: "Yes, I checked them" });
      if (!ok) return;
      const r = confirmCourtOrder(b.dataset.orConfirm);
      if (r.error) return notify(r.error, "error");
      notify(r.entries.length ? `${r.entries.length} on the calendar.` : "Marked checked.", "success");
      renderAll?.();
      return draw();
    }
    if (b.hasAttribute("data-or-check")) { close(); return openToCheck(); }
    if (b.hasAttribute("data-or-ruling")) { close(); return openAfterRuling(); }
    if (b.dataset.orRemove) {
      const ok = await confirmDialog({ title: "Remove this order?", message: "Its dates come off the calendar. The exhibit stays.", confirmLabel: "Remove" });
      if (!ok) return;
      OrderReader.remove(caseData, b.dataset.orRemove); saveCaseState(); renderAll?.(); return draw();
    }
  });
  await openDialog({ title: "Court orders", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
