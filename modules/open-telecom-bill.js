// Function Module: Phone, internet or cable bill dispute (#1001). The promised price, bills, equipment, outages, calls,
// documents (exhibits) and drafts. Logic in telecom-bill.js.
window.telEsc = function telEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a dispute to the provider ("dispute"), an FCC or state commission complaint ("fcc") or a card dispute ("card") */
window.draftTelecomBillDoc = function draftTelecomBillDoc(which = "dispute") {
  const T = TelecomBill, t = T.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.provider || "provider";
  const [title, html] = which === "dispute" ? [`Billing dispute: ${who}`, T.disputeHtml(caseData, { name })]
    : which === "fcc" ? [`FCC complaint: ${who}`, T.fccHtml(caseData, { name })]
    : which === "card" ? [`Card dispute: ${who} charges`, T.cardHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute, fcc or card." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files bills, the ad or chat transcript, return receipts and outage notices as exhibits tagged telecom-bill */
window.addTelecomBillDocs = async function addTelecomBillDocs(files) {
  const T = TelecomBill;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const provider = T.read(caseData).provider;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, T.TAG); ex.telecomBill = { provider, at: new Date().toISOString() }; }
  T.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderTelecomBill = function renderTelecomBill(wrap) {
  const T = TelecomBill, e = telEsc, t = T.read(caseData), A = T.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-tel="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-tel="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map, blank) => `<label>${l} <select class="field-input" data-tel="${k}">${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  const del = id => `<button type="button" class="btn btn-sm" data-tel-del="${e(id)}" aria-label="Remove ${e(id)}">Remove</button>`;
  const over = new Map(A.lines.map(x => [x.id, x])), feeIds = new Set(A.fees.map(x => x.id));
  const flag = s => ` <em class="tel-near">${e(s)}</em>`;
  const list = (items, empty) => `<ul class="tel-list">${items.join("") || `<li class="tel-empty">${empty}</li>`}</ul>`;
  wrap.innerHTML = `
    <h4 class="tel-first">The account and the promise</h4>
    <div class="tel-grid">${txt("provider", "Provider", "NetCo")}${txt("account", "Account number")}${sel("service", "Service", T.SERVICES)}
      <label>Promised price ($/month) <input class="field-input" inputmode="decimal" data-tel="promised" value="${t.promised ? (t.promised / 100).toFixed(2) : ""}"></label>${sel("promiseSource", "Promised in", T.SOURCES, "Choose")}${d("promisedUntil", "Promised through")}
      ${d("canceledOn", "Cancelled on")}${sel("payment", "Paid by", T.PAYMENTS)}${d("disputedOn", "Disputed in writing")}</div>
    ${A.total ? `<p class="tel-total">About <strong>${e(T.money(A.total))}</strong> to ask back</p>` : ""}
    <h4>Bills</h4>
    ${list(t.bills.map(x => `<li><span><strong>${e(x.month)}</strong> billed ${e(T.money(x.billed))}${x.statementOn ? `, statement ${e(x.statementOn)}` : ""}${over.has(x.id) ? flag(`${T.money(over.get(x.id).over)} ${over.get(x.id).why}`) : ""}</span>${del(x.id)}</li>`), "None yet.")}
    <div class="tel-add"><input type="month" class="field-input tel-short" id="telMonth" aria-label="Bill month"><input class="field-input tel-short" id="telBilled" inputmode="decimal" placeholder="Billed $" aria-label="Billed"><label class="tel-mini">Statement date <input type="date" class="field-input" id="telStatement"></label><button type="button" class="btn btn-sm" data-tel-act="bill">Add</button></div>
    <h4>Equipment returned</h4>
    ${list(t.equipment.map(x => `<li><span><strong>${e(x.what)}</strong>${x.returnedOn ? `, returned ${e(x.returnedOn)}` : ", not returned"}${x.tracking ? `, tracking ${e(x.tracking)}` : ""}${x.fee ? `, fee ${e(T.money(x.fee))}` : ""}${feeIds.has(x.id) ? flag("fee after return") : ""}</span>${del(x.id)}</li>`), "None yet.")}
    <div class="tel-add"><input class="field-input" id="telEquip" placeholder="Modem and router" aria-label="Equipment"><label class="tel-mini">Returned <input type="date" class="field-input" id="telReturned"></label><input class="field-input tel-short" id="telTracking" placeholder="Tracking #" aria-label="Tracking number"><input class="field-input tel-short" id="telFee" inputmode="decimal" placeholder="Fee charged $" aria-label="Fee charged"><button type="button" class="btn btn-sm" data-tel-act="equipment">Add</button></div>
    <h4>Outages</h4>
    ${list(t.outages.map(x => `<li><span><strong>${e(x.from === x.to ? x.from : `${x.from} to ${x.to}`)}</strong>${x.credited ? " credited" : flag("no credit")}</span><span class="tel-row-actions">${x.credited ? "" : `<button type="button" class="btn btn-sm" data-tel-credit="${e(x.id)}">Credited</button>`}${del(x.id)}</span></li>`), "None yet.")}
    <div class="tel-add"><label class="tel-mini">From <input type="date" class="field-input" id="telFrom"></label><label class="tel-mini">To <input type="date" class="field-input" id="telTo"></label><button type="button" class="btn btn-sm" data-tel-act="outage">Add</button></div>
    <h4>Calls and chats</h4>
    ${list(t.calls.map(x => `<li><span><strong>${e(x.date)}</strong>${x.rep ? ` ${e(x.rep)}` : ""}${x.ref ? ` (ref ${e(x.ref)})` : ""}: ${e(x.said)}</span>${del(x.id)}</li>`), "None yet. Note the date, the rep's name and the reference number every time.")}
    <div class="tel-add"><input type="date" class="field-input tel-short" id="telCallDate" aria-label="Call date"><input class="field-input tel-short" id="telRep" placeholder="Rep name" aria-label="Rep name"><input class="field-input tel-short" id="telRef" placeholder="Reference #" aria-label="Reference number"><input class="field-input" id="telSaid" placeholder="Promised a $30 credit next bill" aria-label="What they said"><button type="button" class="btn btn-sm" data-tel-act="call">Add</button></div>
    <div class="tel-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the bills, the ad or chat transcript, the order confirmation and return receipts."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="tel-files" aria-label="Phone or internet bill documents"></label></div>
    <div class="tel-actions"><button type="button" class="btn btn-primary" data-tel-doc="dispute">Draft: dispute to the provider</button><button type="button" class="btn" data-tel-doc="fcc">Draft: FCC complaint</button>${t.payment !== "other" ? `<button type="button" class="btn" data-tel-doc="card">Draft: card dispute</button>` : ""}</div>
    <div class="tel-links"><button type="button" class="btn-link" data-tel-open="card">Card billing errors</button><button type="button" class="btn-link" data-tel-open="sub">Subscription won't cancel</button><button type="button" class="btn-link" data-tel-open="deadlines">Deadlines</button></div>
    <div class="tel-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTelecomBill = async function openTelecomBill() {
  const T = TelecomBill, wrap = document.createElement("div");
  wrap.className = "telecom-bill";
  const draw = () => renderTelecomBill(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".tel-files")) { const n = await addTelecomBillDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.tel) done(T.set(caseData, { [x.dataset.tel]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const act = b.dataset.telAct;
    if (act === "bill") done(T.addBill(caseData, { month: v("telMonth"), billed: v("telBilled"), statementOn: v("telStatement") }));
    else if (act === "equipment") done(T.addEquipment(caseData, { what: v("telEquip"), returnedOn: v("telReturned"), tracking: v("telTracking"), fee: v("telFee") }));
    else if (act === "outage") done(T.addOutage(caseData, { from: v("telFrom"), to: v("telTo") }));
    else if (act === "call") done(T.addCall(caseData, { date: v("telCallDate"), rep: v("telRep"), ref: v("telRef"), said: v("telSaid") }));
    else if (b.dataset.telCredit) done(T.markCredited(caseData, b.dataset.telCredit));
    else if (b.dataset.telDel) done(T.remove(caseData, b.dataset.telDel));
    else if (b.dataset.telDoc) { const r = draftTelecomBillDoc(b.dataset.telDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.telOpen) { wrap.closest("dialog")?.close(); ({ card: () => openBillingDispute?.(), sub: () => openSubscriptionCancel?.(), deadlines: () => openDeadlines?.() })[b.dataset.telOpen]?.(); }
  });
  await openDialog({ title: "Phone, internet or cable bill", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
