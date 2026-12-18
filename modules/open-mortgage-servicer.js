// Function Module: Mortgage servicer errors (#978). The loan, errors, notices of error and requests for information
// with the servicer's deadlines, documents (exhibits) and drafts. Logic in mortgage-servicer.js.
window.msvEsc = function msvEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts letter L1.. (a notice of error or request for information), or "cfpb" for a CFPB complaint */
window.draftMortgageServicerDoc = function draftMortgageServicerDoc(which) {
  const M = MortgageServicer, t = M.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.servicer || "servicer";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  let title = "", html = "";
  if (which === "cfpb") { title = `CFPB complaint: ${who}`; html = M.cfpbHtml(caseData); }
  else {
    const l = t.letters.find(x => x.id === which);
    if (!l) return { error: `Document is cfpb or a letter id (${t.letters.map(x => x.id).join(", ") || "none yet"}).` };
    title = `${M.TYPES[l.type]} ${l.id}: ${who}`;
    html = l.type === "noe" ? M.noticeHtml(caseData, l.id, { name, label }) : M.requestHtml(caseData, l.id, { name });
  }
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files statements, payment proof, insurance policies and servicer letters as exhibits tagged mortgage-servicer */
window.addMortgageServicerDocs = async function addMortgageServicerDocs(files) {
  const M = MortgageServicer;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const loan = M.read(caseData).loanNumber;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, M.TAG); ex.mortgageServicer = { loan, at: new Date().toISOString() }; }
  M.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderMortgageServicer = function renderMortgageServicer(wrap) {
  const M = MortgageServicer, e = msvEsc, t = M.read(caseData), A = M.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-msv="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-msv="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, v) => Object.entries(map).map(([k, x]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(x)}</option>`).join("");
  const ld = (l, k, lab) => `<label>${lab} <input type="date" class="field-input" data-msv-l="${e(l.id)}" data-k="${k}" value="${e(l[k])}"></label>`;
  const letter = l => {
    const x = A.letters.find(y => y.id === l.id) || {};
    const what = l.type === "noe" ? `Errors: ${l.errors.join(", ") || "none"}` : l.ownerOnly ? "Who owns my loan" : e(l.questions.split(/\n+/).filter(Boolean).join("; "));
    const due = x.from ? `Acknowledge by ${e(x.ackDue)} · answer by <span class="${x.late ? "msv-late" : ""}">${e(x.answerDue)}</span>${x.guessed ? " (estimated)" : ""}` : "Add the date sent to start the clocks.";
    return `<li class="msv-letter"><div class="msv-head"><strong>${e(l.id)} · ${e(M.TYPES[l.type])}</strong><span class="msv-row-actions">
      <button type="button" class="btn btn-sm" data-msv-doc="${e(l.id)}">Draft</button><button type="button" class="btn btn-sm" data-msv-ldel="${e(l.id)}" aria-label="Remove ${e(l.id)}">Remove</button></span></div>
      <span>${what}</span><span class="msv-due">${due}</span>
      <div class="msv-grid">${ld(l, "sentOn", "Sent")}<label>How <select class="field-input" data-msv-l="${e(l.id)}" data-k="method">${opts(M.METHODS, l.method)}</select></label>${ld(l, "receivedOn", "They got it")}${ld(l, "ackOn", "Acknowledged")}${ld(l, "answeredOn", "Answered")}
        ${x.canExtend ? `<label class="msv-check"><input type="checkbox" data-msv-l="${e(l.id)}" data-k="extended"${l.extended ? " checked" : ""}> They extended 15 days</label>` : ""}
        <label class="msv-wide">Their answer <input class="field-input" data-msv-l="${e(l.id)}" data-k="answer" value="${e(l.answer)}"></label></div></li>`;
  };
  wrap.innerHTML = `
    <h4 class="msv-first">The loan</h4>
    <div class="msv-grid">${txt("servicer", "Servicer")}${txt("servicerAddress", "Address for notices of error", "P.O. Box … (from your statement)")}${txt("loanNumber", "Loan number")}${txt("owner", "Borrower")}${txt("property", "Property address")}${d("saleOn", "Foreclosure sale date (if set)")}</div>
    <h4>Errors</h4>
    <ul class="msv-list">${t.errors.map(x => `<li><span><strong>${e(x.id)}</strong> · ${e(M.KINDS[x.kind])}${x.on ? ` · ${e(x.on)}` : ""}: ${e(x.what)}${x.amount ? ` · ${e(M.money(x.amount))}` : ""}${A.unsent.includes(x.id) ? " · <em>not sent yet</em>" : ""}</span><button type="button" class="btn btn-sm" data-msv-edel="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="msv-empty">Nothing yet.</li>`}</ul>
    <div class="msv-add"><select class="field-input" id="msvKind" aria-label="Kind of error">${opts(M.KINDS, "payment")}</select><input type="date" class="field-input" id="msvOn" aria-label="Error date"><input class="field-input" id="msvWhat" placeholder="March payment sent 3/1 not credited; charged a late fee" aria-label="What went wrong"><input class="field-input" id="msvAmt" inputmode="decimal" placeholder="$" aria-label="Amount ($)"><button type="button" class="btn btn-sm" data-msv-act="error">Add error</button></div>
    ${A.totalAmount ? `<p class="msv-total">Amounts in dispute: <strong>${e(M.money(A.totalAmount))}</strong></p>` : ""}
    <h4>Letters to the servicer</h4>
    <ul class="msv-list">${t.letters.map(letter).join("") || `<li class="msv-empty">No letters yet.</li>`}</ul>
    <div class="msv-add"><button type="button" class="btn btn-sm btn-primary" data-msv-act="noe">New notice of error (lists the errors not sent yet)</button></div>
    <div class="msv-add"><textarea class="field-input" rows="2" id="msvQs" placeholder="One per line: full payment history; escrow analysis; copy of the note" aria-label="Information to ask for"></textarea><label class="msv-check"><input type="checkbox" id="msvOwner"> Who owns my loan</label><button type="button" class="btn btn-sm" data-msv-act="rfi">New request for information</button></div>
    <div class="msv-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add statements, bank records of payments, your insurance policy and the servicer's letters."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="msv-files" aria-label="Mortgage servicer documents"></label></div>
    <div class="msv-grid">${d("cfpbOn", "CFPB complaint filed")}</div>
    <div class="msv-actions"><button type="button" class="btn" data-msv-doc="cfpb">Draft: CFPB complaint</button></div>
    <div class="msv-links"><button type="button" class="btn-link" data-msv-open="foreclosure">Foreclosure</button><button type="button" class="btn-link" data-msv-open="credit">Credit report disputes</button><button type="button" class="btn-link" data-msv-open="deadlines">Deadlines</button></div>
    <div class="msv-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openMortgageServicer = async function openMortgageServicer() {
  const M = MortgageServicer, wrap = document.createElement("div");
  wrap.className = "mortgage-servicer";
  const draw = () => renderMortgageServicer(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".msv-files")) { const n = await addMortgageServicerDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.msvL) done(M.updateLetter(caseData, x.dataset.msvL, { [x.dataset.k]: x.type === "checkbox" ? x.checked : x.value }));
    else if (x.dataset.msv) done(M.set(caseData, { [x.dataset.msv]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = s => wrap.querySelector(s).value;
    if (b.dataset.msvAct === "error") done(M.addError(caseData, { kind: v("#msvKind"), on: v("#msvOn"), what: v("#msvWhat"), amount: v("#msvAmt") }));
    else if (b.dataset.msvAct === "noe") { const unsent = M.analysis(caseData).unsent; done(M.addLetter(caseData, { type: "noe", errors: unsent })); }
    else if (b.dataset.msvAct === "rfi") done(M.addLetter(caseData, { type: "rfi", questions: v("#msvQs"), ownerOnly: wrap.querySelector("#msvOwner").checked }));
    else if (b.dataset.msvEdel) done(M.removeError(caseData, b.dataset.msvEdel));
    else if (b.dataset.msvLdel) done(M.removeLetter(caseData, b.dataset.msvLdel));
    else if (b.dataset.msvDoc) { const r = draftMortgageServicerDoc(b.dataset.msvDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.msvOpen) { wrap.closest("dialog")?.close(); ({ foreclosure: () => openForeclosure?.(), credit: () => openCreditDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.msvOpen]?.(); }
  });
  await openDialog({ title: "Mortgage servicer errors", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
