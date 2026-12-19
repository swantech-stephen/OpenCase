// Function Module: Frozen payment app or account (#1059). The provider and balance held, a contact log, unauthorized
// transfers, the agreement's hold and arbitration terms, documents (exhibits) and drafts. Logic in frozen-account.js.
window.fzEsc = function fzEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an error notice ("error"), a demand to release the funds ("demand") or a CFPB complaint ("cfpb") */
window.draftFrozenAccountDoc = function draftFrozenAccountDoc(which = "demand") {
  const F = FrozenAccount, t = F.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.provider || "provider";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "error" ? [`Notice of error: ${who}`, F.errorNoticeHtml(caseData, { name })]
    : which === "demand" ? [`Demand to release funds: ${who}`, F.demandHtml(caseData, { name, label })]
    : which === "cfpb" ? [`CFPB complaint: ${who}`, F.complaintHtml(caseData)] : [];
  if (!title) return { error: "Document is error, demand or cfpb." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files screenshots, emails, statements and the user agreement as exhibits tagged frozen-account */
window.addFrozenAccountDocs = async function addFrozenAccountDocs(files) {
  const F = FrozenAccount;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, F.TAG); ex.frozenAccount = { provider: F.read(caseData).provider, at: new Date().toISOString() }; }
  F.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderFrozenAccount = function renderFrozenAccount(wrap) {
  const F = FrozenAccount, e = fzEsc, t = F.read(caseData), A = F.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-fz="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-fz="${k}" value="${e(t[k])}"></label>`;
  const num = (k, l) => `<label>${l} <input class="field-input" inputmode="numeric" data-fz="${k}" value="${t[k] || ""}"></label>`;
  const sel = (k, l, map, v = t[k], attr = `data-fz="${k}"`) => `<label>${l} <select class="field-input" ${attr}>${Object.entries(map).map(([x, y]) => `<option value="${x}"${x === v ? " selected" : ""}>${e(y)}</option>`).join("")}</select></label>`;
  const tr = A.transfers;
  wrap.innerHTML = `
    <h4 class="fz-first">The account</h4>
    <div class="fz-grid">${txt("provider", "Provider", "PayPal")}${sel("kind", "Kind", F.KINDS)}${txt("account", "Account (last digits or email)")}
      <label>Balance held ($) <input class="field-input" inputmode="decimal" data-fz="balance" value="${t.balance ? (t.balance / 100).toFixed(2) : ""}"></label>${d("frozenOn", "Frozen on")}${txt("reason", "Reason they gave", "Risk review")}</div>
    ${t.frozenOn ? `<p class="fz-total">${A.daysFrozen ? `Frozen <strong>${A.daysFrozen} day${A.daysFrozen === 1 ? "" : "s"}</strong>` : `Frozen since ${e(t.frozenOn)}`}${A.holdEnds ? `; the agreement's hold ends <strong>${e(A.holdEnds)}</strong>` : ""}.</p>` : ""}
    <h4>The user agreement</h4>
    <div class="fz-grid">${num("holdDays", "Hold period (days)")}${txt("arbitration", "Arbitration clause", "Section 14; small claims allowed")}${txt("state", "Your state", "TX")}</div>
    <h4>Contacts</h4>
    <ul class="fz-list">${t.contacts.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(F.CHANNELS[x.channel])}${x.ticket ? ` #${e(x.ticket)}` : ""}: ${e(x.said)}</span><button type="button" class="btn btn-sm" data-fz-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="fz-empty">No contacts logged.</li>`}</ul>
    <div class="fz-add"><input type="date" class="field-input" id="fzOn" aria-label="Contact date">${sel("", "", F.CHANNELS, "chat", 'id="fzCh" aria-label="How"').replace(/^<label> /, "").replace(/<\/label>$/, "")}<input class="field-input" id="fzTicket" placeholder="Ticket #" aria-label="Ticket number"><input class="field-input" id="fzSaid" placeholder="Said it's under review, no timeline" aria-label="What they said"><button type="button" class="btn btn-sm" data-fz-act="contact">Add</button></div>
    <h4>Transfers you didn't make</h4>
    <ul class="fz-list">${tr.map(x => `<li><span><strong>${e(x.id)}</strong> ${x.on ? `${e(x.on)} · ` : ""}${e(F.money(x.amount))}${x.to ? ` to ${e(x.to)}` : ""}${x.creditedOn ? ` · credited ${e(x.creditedOn)}` : x.reportedOn ? ` · reported ${e(x.reportedOn)}, answer by ${e(x.answerBy)}` : x.reportBy ? ` · <em>report by ${e(x.reportBy)}</em>` : ""}</span>
      <span class="fz-row-actions">${x.reportedOn ? "" : `<label class="fz-mini">Reported <input type="date" class="field-input" data-fz-tr="${e(x.id)}" data-fz-field="reportedOn" aria-label="${e(x.id)} reported on"></label>`}${x.creditedOn ? "" : `<label class="fz-mini">Credited <input type="date" class="field-input" data-fz-tr="${e(x.id)}" data-fz-field="creditedOn" aria-label="${e(x.id)} credited on"></label>`}<button type="button" class="btn btn-sm" data-fz-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></li>`).join("") || `<li class="fz-empty">None.</li>`}</ul>
    <div class="fz-add"><input type="date" class="field-input" id="fzTrOn" aria-label="Transfer date"><input class="field-input" inputmode="decimal" id="fzTrAmt" placeholder="Amount ($)" aria-label="Transfer amount"><input class="field-input" id="fzTrTo" placeholder="To" aria-label="Transfer to"><label class="fz-mini">Statement date <input type="date" class="field-input" id="fzTrStmt" aria-label="Statement date"></label><button type="button" class="btn btn-sm" data-fz-act="transfer">Add transfer</button></div>
    <div class="fz-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add screenshots of the freeze notice, emails, statements and the user agreement."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="fz-files" aria-label="Frozen account documents"></label></div>
    <h4>Asking for the money</h4>
    <div class="fz-grid">${d("demandSentOn", "Demand sent on")}${num("responseDays", "Days to answer")}${d("complaintOn", "CFPB complaint filed on")}</div>
    <div class="fz-actions"><button type="button" class="btn btn-primary" data-fz-doc="demand">Draft: demand to release funds</button><button type="button" class="btn" data-fz-doc="error">Draft: notice of error</button><button type="button" class="btn" data-fz-doc="cfpb">Draft: CFPB complaint</button></div>
    <div class="fz-links"><button type="button" class="btn-link" data-fz-open="small">Small claims</button><button type="button" class="btn-link" data-fz-open="deadlines">Deadlines</button></div>
    <div class="fz-warn">${F.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openFrozenAccount = async function openFrozenAccount() {
  const F = FrozenAccount, wrap = document.createElement("div");
  wrap.className = "frozen-account";
  const draw = () => renderFrozenAccount(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".fz-files")) { const n = await addFrozenAccountDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.fzTr) done(F.updateTransfer(caseData, x.dataset.fzTr, { [x.dataset.fzField]: x.value }));
    else if (x.dataset.fz) done(F.set(caseData, { [x.dataset.fz]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.fzAct === "contact") done(F.addContact(caseData, { on: v("fzOn"), channel: v("fzCh"), ticket: v("fzTicket"), said: v("fzSaid") }));
    else if (b.dataset.fzAct === "transfer") done(F.addTransfer(caseData, { on: v("fzTrOn"), amount: v("fzTrAmt"), to: v("fzTrTo"), statementOn: v("fzTrStmt") }));
    else if (b.dataset.fzDel) done(F.remove(caseData, b.dataset.fzDel));
    else if (b.dataset.fzDoc) { const r = draftFrozenAccountDoc(b.dataset.fzDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.fzOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.fzOpen]?.(); }
  });
  await openDialog({ title: "Frozen payment app or account", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
