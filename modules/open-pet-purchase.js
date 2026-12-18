// Function Module: Sick pet from a breeder or store (#1041). The seller, the purchase, the state's windows, vet visits,
// documents (exhibits) and drafts. Logic in pet-purchase.js.
window.pupEsc = function pupEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a demand to the seller ("demand"), a state agency complaint ("complaint") or a small claims outline ("claims") */
window.draftPetPurchaseDoc = function draftPetPurchaseDoc(which = "demand") {
  const P = PetPurchase, name = getDocumentContext?.().activeParty?.name || "";
  const map = { demand: ["Demand to pet seller", P.demandHtml], complaint: ["Pet seller complaint", P.complaintHtml], claims: ["Small claims outline: sick pet", P.smallClaimsHtml] };
  if (!map[which]) return { error: "Document is demand, complaint or claims." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the bill of sale, vet records, certification, papers and messages as exhibits tagged pet-purchase */
window.addPetPurchaseDocs = async function addPetPurchaseDocs(files) {
  const P = PetPurchase;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.petPurchase = { at: new Date().toISOString() }; }
  P.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderPetPurchase = function renderPetPurchase(wrap) {
  const P = PetPurchase, e = pupEsc, p = P.read(caseData), A = P.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const val = k => (k === "price" ? (p.price ? (p.price / 100).toFixed(2) : "") : ["illnessDays", "congenitalDays", "noticeDays"].includes(k) ? p[k] || "" : p[k]);
  const f = (k, l, type = "text") => `<label class="pup-mini">${l}<input${type === "date" ? ' type="date"' : ""}${type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-pup-field="${k}" value="${e(val(k))}"></label>`;
  const c = (k, l) => `<label class="pup-check"><input type="checkbox" data-pup-field="${k}"${p[k] ? " checked" : ""}> ${l}</label>`;
  const flag = (on, x) => (on ? ` <em class="pup-near">${x}</em>` : "");
  wrap.innerHTML = `
    <div class="pup-fields">${f("seller", "Seller")}<label class="pup-mini">Seller was<select class="field-input" data-pup-field="sellerKind">${opts(P.SELLERS, p.sellerKind)}</select></label>${f("pet", "Pet (breed, name)")}${f("boughtOn", "Got the pet on", "date")}${f("price", "Price $", "num")}
      ${c("papersPromised", "Papers were promised")}${c("papersReceived", "Got the papers")}</div>
    <h4>State rule${flag(A.usedDefaults, "using common numbers")}${flag(A.noticeLate, "notice late")}</h4>
    <div class="pup-fields">${f("illnessDays", `Days for illness (default ${P.DEFAULTS.illnessDays})`, "num")}${f("congenitalDays", `Days for congenital (default ${P.DEFAULTS.congenitalDays})`, "num")}${f("noticeDays", "Days to tell seller after vet", "num")}${f("notifiedOn", "Told seller on", "date")}</div>
    <h4>Vet visits${A.vetTotal ? ` (${e(P.money(A.vetTotal))})` : ""}</h4>
    <ul class="pup-list">${A.visits.map(x => `<li><div class="pup-row"><span><strong>${e(x.id)}</strong> ${e(x.date)} ${e(x.diagnosis)}${x.congenital ? " (congenital)" : ""}${x.cost ? `, ${e(P.money(x.cost))}` : ""}${x.after != null ? ` <em class="pup-${x.inWindow ? "ok" : "near"}">${x.inWindow ? "in window" : "outside window"}</em>` : ""}</span>
      <label class="pup-check"><input type="checkbox" data-pup-cert="${e(x.id)}"${x.certified ? " checked" : ""}> Vet certified</label>
      <button type="button" class="btn btn-sm" data-pup-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="pup-empty">None yet.</li>`}</ul>
    <div class="pup-add"><label class="pup-mini">Date<input type="date" class="field-input" id="pupDate"></label><input class="field-input" id="pupDiag" placeholder="Diagnosis" aria-label="Diagnosis">
      <input class="field-input" id="pupCost" inputmode="decimal" placeholder="Cost $" aria-label="Vet cost"><label class="pup-check"><input type="checkbox" id="pupCong"> Congenital or hereditary</label>
      <button type="button" class="btn btn-sm" data-pup-act="visit">Add</button></div>
    <div class="pup-docs"><span>${p.docs.length ? `<strong>Documents: ${p.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the bill of sale or contract, vet records and certification, any health guarantee, papers and messages with the seller."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="pup-files" aria-label="Pet purchase documents"></label></div>
    <div class="pup-actions"><button type="button" class="btn btn-primary" data-pup-doc="demand">Draft: demand to seller</button><button type="button" class="btn" data-pup-doc="complaint">Draft: agency complaint</button><button type="button" class="btn" data-pup-doc="claims">Draft: small claims outline</button></div>
    <div class="pup-links"><button type="button" class="btn-link" data-pup-open="claims">Small claims</button><button type="button" class="btn-link" data-pup-open="deadlines">Deadlines</button></div>
    <div class="pup-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPetPurchase = async function openPetPurchase() {
  const P = PetPurchase, wrap = document.createElement("div");
  wrap.className = "pet-purchase";
  const draw = () => renderPetPurchase(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".pup-files")) { const n = await addPetPurchaseDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.pupCert) done(P.updateVisit(caseData, x.dataset.pupCert, { certified: x.checked }));
    else if (x.dataset.pupField) done(P.set(caseData, { [x.dataset.pupField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pupAct) {
      const r = P.addVisit(caseData, { date: v("pupDate"), diagnosis: v("pupDiag"), cost: v("pupCost"), congenital: !!wrap.querySelector("#pupCong")?.checked });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.pupDel) done(P.removeVisit(caseData, b.dataset.pupDel));
    else if (b.dataset.pupDoc) { const r = draftPetPurchaseDoc(b.dataset.pupDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.pupOpen) { wrap.closest("dialog")?.close(); ({ claims: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.pupOpen]?.(); }
  });
  await openDialog({ title: "Sick pet from a seller", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
