// Function Module: Lost or damaged package claim (#1018). Each shipment with its claim window and flags, documents
// (exhibits) and drafts. Logic in package-claim.js.
window.pkgEsc = function pkgEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a carrier claim ("carrier"), a seller refund request ("seller") or a card or bank dispute ("card") */
window.draftPackageClaimDoc = function draftPackageClaimDoc(which = "carrier", id = "") {
  const P = PackageClaim, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const list = t.shipments.filter(x => (id ? x.id === id : x.status === "open" && x.problem));
  if (!["carrier", "seller", "card"].includes(which)) return { error: "Document is carrier, seller or card." };
  if (!list.length) return { error: id ? `No shipment ${id}.` : "Mark the problem on a shipment first." };
  const carrier = [...new Set(list.map(x => P.CARRIERS[x.carrier].label))].join(", "), seller = [...new Set(list.map(x => x.seller).filter(Boolean))].join(", ") || "seller";
  const [title, html] = which === "carrier" ? [`Package claim: ${carrier}${list.length === 1 && list[0].tracking ? ` ${list[0].tracking}` : ""}`, P.carrierHtml(caseData, { id, name })]
    : which === "seller" ? [`Order not received: ${seller}`, P.sellerHtml(caseData, { id, name })]
    : [`Card dispute: ${seller}`, P.cardHtml(caseData, { id, name })];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files receipts, tracking screenshots and photos as exhibits tagged package-claim */
window.addPackageClaimDocs = async function addPackageClaimDocs(files) {
  const P = PackageClaim;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const s = P.read(caseData).shipments[0];
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.packageClaim = { tracking: s?.tracking || "", at: new Date().toISOString() }; }
  P.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderPackageClaim = function renderPackageClaim(wrap) {
  const P = PackageClaim, e = pkgEsc, t = P.read(caseData), A = P.analysis(caseData);
  const opts = (map, cur, blank = "") => `${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(map).filter(([v]) => v || !blank).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(typeof x === "string" ? x : x.label)}</option>`).join("")}`;
  const f = (x, k, l, type = "text") => `<label class="pkg-mini">${l}<input${type === "date" ? ' type="date"' : type === "money" ? ' inputmode="decimal"' : ""} class="field-input" data-pkg-id="${e(x.id)}" data-pkg-field="${k}" value="${type === "money" ? (x[k] ? (x[k] / 100).toFixed(2) : "") : e(x[k])}"></label>`;
  const flag = (r, k, s) => (r[k] ? ` <em class="pkg-near">${s}</em>` : "");
  wrap.innerHTML = `
    <div class="pkg-grid"><label>Paid with <select class="field-input" data-pkg="payWith">${opts(P.PAY_WITH, t.payWith, "Choose")}</select></label></div>
    ${A.owed ? `<p class="pkg-total">Unpaid on open claims: <strong>${e(P.money(A.owed))}</strong></p>` : ""}
    <h4 class="pkg-first">Shipments</h4>
    <ul class="pkg-list">${t.shipments.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="pkg-row"><span><strong>${e(x.id)}</strong> ${e(P.CARRIERS[x.carrier].label)}${x.tracking ? ` ${e(x.tracking)}` : ""}${x.item ? `: ${e(x.item)}` : ""}${x.seller ? ` from ${e(x.seller)}` : ""}${x.value ? `, ${e(P.money(x.value))}` : ""}${flag(r, "near", "claim window closing")}${flag(r, "missed", "window passed")}${flag(r, "tooEarly", "too early to file")}${flag(r, "overCover", "above coverage")}${flag(r, "sellerRefused", "seller won't refund")}${flag(r, "overdue", "no answer in 30 days")}${r.closes && !x.claimOn && x.problem ? `<br><span class="pkg-next">File by ${e(r.closes)}${r.opens ? ` (from ${e(r.opens)})` : ""}</span>` : ""}</span><button type="button" class="btn btn-sm" data-pkg-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="pkg-fields"><label class="pkg-mini">Problem<select class="field-input" data-pkg-id="${e(x.id)}" data-pkg-field="problem">${opts(P.PROBLEMS, x.problem, "None")}</select></label>${f(x, "deliveredOn", "Scanned delivered", "date")}${f(x, "noticedOn", "Noticed on", "date")}${f(x, "insured", "Declared value ($)", "money")}
        ${f(x, "sellerOn", "Asked seller", "date")}<label class="pkg-mini">Seller's answer<select class="field-input" data-pkg-id="${e(x.id)}" data-pkg-field="sellerAnswer">${opts(P.SELLER, x.sellerAnswer)}</select></label>${f(x, "claimOn", "Claim filed", "date")}${f(x, "claimNo", "Claim number")}${f(x, "paid", "Paid or refunded ($)", "money")}
        <label class="pkg-mini">Status<select class="field-input" data-pkg-id="${e(x.id)}" data-pkg-field="status">${opts(P.STATUS, x.status)}</select></label><label class="pkg-check"><input type="checkbox" data-pkg-id="${e(x.id)}" data-pkg-field="proof"${x.proof ? " checked" : ""}> Have proof of value</label></div></li>`; }).join("") || `<li class="pkg-empty">None yet.</li>`}</ul>
    <div class="pkg-add"><label class="pkg-mini">Carrier<select class="field-input" id="pkgCarrier">${opts(P.CARRIERS, "usps")}</select></label><input class="field-input" id="pkgTracking" placeholder="Tracking number" aria-label="Tracking number"><input class="field-input" id="pkgSeller" placeholder="Seller" aria-label="Seller">
      <input class="field-input" id="pkgItem" placeholder="Item" aria-label="Item"><input class="field-input pkg-short" id="pkgValue" inputmode="decimal" placeholder="Value $" aria-label="Value">
      <label class="pkg-mini">Shipped<input type="date" class="field-input" id="pkgShipped"></label><label class="pkg-mini">Expected<input type="date" class="field-input" id="pkgExpected"></label><button type="button" class="btn btn-sm" data-pkg-act="shipment">Add</button></div>
    <div class="pkg-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the receipt or order page, tracking screenshots, the delivery photo and photos of the box, label and item."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="pkg-files" aria-label="Package documents"></label></div>
    <div class="pkg-actions"><button type="button" class="btn btn-primary" data-pkg-doc="carrier">Draft: carrier claim</button><button type="button" class="btn" data-pkg-doc="seller">Draft: refund request to seller</button>${t.payWith ? `<button type="button" class="btn${A.sellerRefused.length ? " btn-primary" : ""}" data-pkg-doc="card">Draft: card dispute</button>` : ""}</div>
    <div class="pkg-links"><button type="button" class="btn-link" data-pkg-open="purchase">Online purchase problem</button><button type="button" class="btn-link" data-pkg-open="billing">Card charge dispute</button><button type="button" class="btn-link" data-pkg-open="deadlines">Deadlines</button></div>
    <div class="pkg-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPackageClaim = async function openPackageClaim() {
  const P = PackageClaim, wrap = document.createElement("div");
  wrap.className = "package-claim";
  const draw = () => renderPackageClaim(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".pkg-files")) { const n = await addPackageClaimDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.pkgId) done(P.updateShipment(caseData, x.dataset.pkgId, { [x.dataset.pkgField]: x.type === "checkbox" ? x.checked : x.value }));
    else if (x.dataset.pkg) done(P.set(caseData, { [x.dataset.pkg]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pkgAct === "shipment") done(P.addShipment(caseData, { carrier: v("pkgCarrier"), tracking: v("pkgTracking"), seller: v("pkgSeller"), item: v("pkgItem"), value: v("pkgValue"), shippedOn: v("pkgShipped"), expectedOn: v("pkgExpected") }));
    else if (b.dataset.pkgDel) done(P.removeShipment(caseData, b.dataset.pkgDel));
    else if (b.dataset.pkgDoc) { const r = draftPackageClaimDoc(b.dataset.pkgDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.pkgOpen) { wrap.closest("dialog")?.close(); ({ purchase: () => openOnlinePurchase?.(), billing: () => openBillingDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.pkgOpen]?.(); }
  });
  await openDialog({ title: "Lost or damaged package", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
