// Function Module: Contracts (#1091). Each agreement, what each side promised and by when, done or late, promises found
// in the signed copy for the user to accept, a reminder and a notice of breach. Logic in contracts.js.
window.ktEsc = function ktEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** The signed copy's text for contract `id` ("" when none is attached or it has no text) */
window.contractText = function contractText(id) {
  const k = Contracts.read(caseData).find(x => x.id === id), ex = k && CaseDocs.exhibits(caseData).find(e => e.uid === k.exhibitUid);
  return ex ? (ex.pages || []).map(p => (p && (p.rawText || p.textExtract || p.extractedText || p.text)) || "").join("\n\n") : "";
};

/** Promises found in contract `id`'s signed copy, skipping ones already listed */
window.findContractObligations = function findContractObligations(id) {
  const k = Contracts.read(caseData).find(x => x.id === id); if (!k) return { error: `No contract ${id}.` };
  const text = contractText(id); if (!text.trim()) return { error: "Attach the signed copy first (it needs readable text)." };
  const us = getDocumentContext?.().activeParty?.name || "", have = new Set(k.obligations.map(o => o.what));
  return { found: Contracts.findObligations(text, { us, them: k.party }).filter(f => !have.has(f.what)) };
};

/** Drafts a reminder ("reminder") or a notice of breach ("breach") for contract `id`; a breach notice records the date sent */
window.draftContractDoc = function draftContractDoc(id, which = "reminder") {
  const K = Contracts, k = K.read(caseData).find(x => x.id === id); if (!k) return { error: `No contract ${id}.` };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "reminder" ? [`Reminder: ${k.title || k.party}`, K.reminderHtml(caseData, id, { name })] : which === "breach" ? [`Notice of breach: ${k.title || k.party}`, K.breachNoticeHtml(caseData, id, { name })] : [];
  if (!title) return { error: "Document is reminder or breach." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  if (which === "breach" && !k.noticeOn) K.update(caseData, id, { noticeOn: new Date().toISOString().slice(0, 10) });
  saveCaseState();
  return { title };
};

/** Files the signed copy as an exhibit tagged contract and links it */
window.addContractCopy = async function addContractCopy(id, files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, "contract");
  if (added[0]) Contracts.update(caseData, id, { exhibitUid: journalExhibitUid(added[0]) });
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderContracts = function renderContracts(wrap, state) {
  const K = Contracts, e = ktEsc, list = K.read(caseData), A = K.analysis(caseData), k = list.find(x => x.id === state.pick);
  const late = new Set([...A.weLate, ...A.theyLate]);
  const opts = (map, v) => Object.entries(map).map(([x, l]) => `<option value="${x}"${x === v ? " selected" : ""}>${e(l)}</option>`).join("");
  let editor = "";
  if (k) {
    const f = (key, l, type = "text") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="numeric"' : ""} class="field-input" data-kt="${key}" value="${e(k[key])}"></label>`;
    editor = `<div class="kt-editor">
      <div class="kt-grid">${f("title", "Agreement")}${f("party", "Other party")}<label>They are our <select class="field-input" data-kt="side">${opts(K.SIDES, k.side)}</select></label>${f("signedOn", "Signed", "date")}${f("endsOn", "Ends", "date")}${f("cureDays", "Days to fix after notice", "num")}${f("noticeOn", "Notice of breach sent", "date")}</div>
      <label class="kt-wide">Changes agreed later <input class="field-input" data-kt="changes" value="${e(k.changes)}" placeholder="Email 3/2: delivery moved to April"></label>
      <div class="kt-copy">${k.exhibitUid ? `Signed copy: <strong>${e(journalExhibitLabel?.(k.exhibitUid) || "(removed)")}</strong>` : "No signed copy yet."}
        <label class="btn btn-sm">${k.exhibitUid ? "Replace" : "Attach signed copy"}<input type="file" hidden class="kt-file" aria-label="Signed copy"></label>
        <button type="button" class="btn btn-sm" data-kt-act="find"${k.exhibitUid ? "" : " disabled"}>Find promises in it</button></div>
      ${state.found ? `<div class="kt-found"><h4>Found in the signed copy</h4>${state.found.length ? `<ul>${state.found.map((x, i) => `<li><span>${e(x.what)}${x.due ? ` <em>due ${e(x.due)}</em>` : ""}${x.within ? ` <em>${e(x.within)}</em>` : ""}${x.amount ? ` <em>${e(K.money(x.amount))}</em>` : ""}</span>
        <span class="kt-found-actions"><select class="field-input" data-kt-fwho="${i}" aria-label="Who promised ${i + 1}">${opts({ them: "They", us: "We" }, x.who || "them")}</select><button type="button" class="btn btn-sm" data-kt-accept="${i}">Add</button></span></li>`).join("")}</ul>` : "<p>No new promise-like sentences found.</p>"}</div>` : ""}
      <h4>What each side promised</h4>
      <ul class="kt-obs">${k.obligations.map(o => `<li class="${late.has(o.id) ? "kt-late" : ""}${o.done ? " kt-done" : ""}"><label><input type="checkbox" data-kt-done="${e(o.id)}"${o.done ? " checked" : ""} aria-label="Done: ${e(o.what)}"> <span class="kt-who kt-who-${o.who}">${e(K.WHO[o.who])}</span> ${e(o.what)}</label>
        <span>${o.due ? `due ${e(o.due)}` : ""}${o.amount ? ` · ${e(K.money(o.amount))}` : ""}${o.done && o.doneOn ? ` · done ${e(o.doneOn)}` : ""} <button type="button" class="btn btn-sm" data-kt-del="${e(o.id)}" aria-label="Remove ${e(o.id)}">Remove</button></span></li>`).join("") || `<li class="kt-empty">Nothing listed yet.</li>`}</ul>
      <div class="kt-add"><select class="field-input" id="ktWho" aria-label="Who promised">${opts({ them: "They", us: "We" }, "them")}</select><input class="field-input" id="ktWhat" placeholder="Pay invoice 1042 net 30" aria-label="What was promised"><input type="date" class="field-input" id="ktDue" aria-label="Due date"><input class="field-input" inputmode="decimal" id="ktAmount" placeholder="Amount ($)" aria-label="Amount"><button type="button" class="btn btn-sm" data-kt-act="ob">Add</button></div>
      <div class="kt-actions"><button type="button" class="btn btn-primary" data-kt-doc="reminder">Draft: friendly reminder</button><button type="button" class="btn" data-kt-doc="breach">Draft: notice of breach</button><button type="button" class="btn btn-sm" data-kt-del="${e(k.id)}">Remove agreement</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <ul class="kt-list">${list.map(x => { const n = x.obligations.filter(o => late.has(o.id)).length; return `<li class="${x.id === state.pick ? "kt-picked" : ""}"><button type="button" class="btn-link" data-kt-pick="${e(x.id)}">${e(x.title || x.party)}</button><span>${e(x.party)}${n ? ` · <strong>${n} late</strong>` : ""}</span></li>`; }).join("") || `<li class="kt-empty">No agreements yet.</li>`}</ul>
    <div class="kt-add"><input class="field-input" id="ktTitle" placeholder="Hay supply agreement" aria-label="Agreement name"><input class="field-input" id="ktParty" placeholder="Valley Co-op" aria-label="Other party"><button type="button" class="btn btn-sm" data-kt-act="add">Add agreement</button></div>
    ${A.owedToUs || A.weOwe ? `<p class="kt-total">${A.owedToUs ? `Past due to us: <strong>${e(K.money(A.owedToUs))}</strong>` : ""}${A.owedToUs && A.weOwe ? " · " : ""}${A.weOwe ? `We still owe: <strong>${e(K.money(A.weOwe))}</strong>` : ""}</p>` : ""}
    ${editor}
    <div class="kt-links"><button type="button" class="btn-link" data-kt-open="invoice">Unpaid invoices</button><button type="button" class="btn-link" data-kt-open="renewals">Dates and renewals</button><button type="button" class="btn-link" data-kt-open="deadlines">Deadlines</button></div>
    <div class="kt-warn">${K.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openContracts = async function openContracts() {
  const K = Contracts, wrap = document.createElement("div");
  wrap.className = "contracts";
  const state = { pick: K.read(caseData)[0]?.id || "", found: null };
  const draw = () => renderContracts(wrap, state);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".kt-file")) { const n = await addContractCopy(state.pick, x.files); notify(n ? "Signed copy attached." : "No file added.", "info"); draw(); return; }
    if (x.dataset.ktDone) done(K.updateObligation(caseData, x.dataset.ktDone, { done: x.checked }));
    else if (x.dataset.kt) done(K.update(caseData, state.pick, { [x.dataset.kt]: x.dataset.kt === "cureDays" ? Number(x.value) : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.ktAct === "add") { const r = K.add(caseData, { title: v("ktTitle"), party: v("ktParty") }); if (r.contract) { state.pick = r.contract.id; state.found = null; } done(r); }
    else if (b.dataset.ktAct === "ob") done(K.addObligation(caseData, state.pick, { who: v("ktWho"), what: v("ktWhat"), due: v("ktDue"), amount: v("ktAmount") }));
    else if (b.dataset.ktAct === "find") { const r = findContractObligations(state.pick); if (r.error) notify(r.error, "error"); else { state.found = r.found; draw(); } }
    else if (b.dataset.ktAccept) { const i = Number(b.dataset.ktAccept), f = state.found[i], who = wrap.querySelector(`[data-kt-fwho="${i}"]`).value; if (done(K.addObligation(caseData, state.pick, { who, what: f.what, due: f.due, amount: f.amount / 100 }))) { state.found.splice(i, 1); draw(); } }
    else if (b.dataset.ktPick) { state.pick = b.dataset.ktPick; state.found = null; draw(); }
    else if (b.dataset.ktDel) { if (done(K.remove(caseData, b.dataset.ktDel)) && b.dataset.ktDel === state.pick) { state.pick = K.read(caseData)[0]?.id || ""; draw(); } }
    else if (b.dataset.ktDoc) { const r = draftContractDoc(state.pick, b.dataset.ktDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); draw(); }
    else if (b.dataset.ktOpen) { wrap.closest("dialog")?.close(); ({ invoice: () => openUnpaidInvoice?.(), renewals: () => openRenewals?.(), deadlines: () => openDeadlines?.() })[b.dataset.ktOpen]?.(); }
  });
  await openDialog({ title: "Contracts", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
