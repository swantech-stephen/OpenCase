// Function Module: Car title or registration problem (#1036). The vehicle, sale, title, lien, contacts, documents
// (exhibits) and drafts. Logic in car-title.js.
window.cttEsc = function cttEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a demand to deliver the title ("title"), a demand to release the lien ("release") or a complaint ("complaint") */
window.draftCarTitleDoc = function draftCarTitleDoc(which = "title") {
  const C = CarTitle, name = getDocumentContext?.().activeParty?.name || "";
  const map = { title: ["Demand to deliver the title", C.titleHtml], release: ["Demand to release the lien", C.releaseHtml], complaint: ["Car title complaint", C.complaintHtml] };
  if (!map[which]) return { error: "Document is title, release or complaint." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the bill of sale, temporary tag, title, payoff letter and messages as exhibits tagged car-title */
window.addCarTitleDocs = async function addCarTitleDocs(files) {
  const C = CarTitle;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, C.TAG); ex.carTitle = { at: new Date().toISOString() }; }
  C.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderCarTitle = function renderCarTitle(wrap) {
  const C = CarTitle, e = cttEsc, t = C.read(caseData), A = C.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const f = (k, l, type = "text") => `<label class="ctt-mini">${l}<input${type === "date" ? ' type="date"' : ""}${type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-ctt-field="${k}" value="${e(k === "price" ? (t.price ? (t.price / 100).toFixed(2) : "") : k === "releaseDays" ? t.releaseDays || "" : t[k])}"></label>`;
  const s = (k, l, map) => `<label class="ctt-mini">${l}<select class="field-input" data-ctt-field="${k}">${opts(map, t[k])}</select></label>`;
  const flag = (on, x) => (on ? ` <em class="ctt-near">${x}</em>` : "");
  wrap.innerHTML = `
    <div class="ctt-fields">${f("vin", "VIN")}${f("year", "Year")}${f("make", "Make")}${f("model", "Model")}</div>
    <h4>The sale${flag(A.notDelivered, "title late")}${flag(A.tagNear, "tag runs out soon")}${flag(A.tagExpired, "tag ran out")}</h4>
    <div class="ctt-fields">${f("seller", "Seller")}${s("sellerKind", "Seller was", C.SELLERS)}${f("boughtOn", "Bought on", "date")}${f("price", "Price $", "num")}${f("tagExpires", "Temporary tag runs out", "date")}</div>
    <h4>The title${flag(A.releaseLate, "lien not released")}${flag(A.hiddenBrand, "brand not disclosed")}</h4>
    <div class="ctt-fields">${s("status", "Title", C.STATUS)}${s("brand", "Brand on the title", C.BRANDS)}<label class="ctt-check"><input type="checkbox" data-ctt-field="disclosed"${t.disclosed ? " checked" : ""}> Seller told me about the brand</label>
      ${f("lender", "Lender")}${f("paidOffOn", "Paid off on", "date")}${f("releaseDays", "Days to release (state rule)", "num")}</div>
    <h4>Contacts</h4>
    <ul class="ctt-list">${t.contacts.map(x => `<li><div class="ctt-row"><span><strong>${e(x.id)}</strong> ${e(x.date)} ${e(C.WHO[x.who])}${x.note ? `: ${e(x.note)}` : ""}</span>
      <button type="button" class="btn btn-sm" data-ctt-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="ctt-empty">None yet.</li>`}</ul>
    <div class="ctt-add"><label class="ctt-mini">Date<input type="date" class="field-input" id="cttDate"></label><label class="ctt-mini">With<select class="field-input" id="cttWho">${opts(C.WHO, "seller")}</select></label>
      <input class="field-input" id="cttNote" placeholder="What they said" aria-label="What they said"><button type="button" class="btn btn-sm" data-ctt-act="contact">Add</button></div>
    <div class="ctt-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the bill of sale, the temporary tag, the title, any payoff letter and messages."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="ctt-files" aria-label="Car title documents"></label></div>
    <div class="ctt-actions"><button type="button" class="btn btn-primary" data-ctt-doc="title">Draft: deliver the title</button><button type="button" class="btn" data-ctt-doc="release">Draft: release the lien</button><button type="button" class="btn" data-ctt-doc="complaint">Draft: complaint</button></div>
    <div class="ctt-links"><button type="button" class="btn-link" data-ctt-open="dealer">Car dealer problems</button><button type="button" class="btn-link" data-ctt-open="deadlines">Deadlines</button></div>
    <div class="ctt-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCarTitle = async function openCarTitle() {
  const C = CarTitle, wrap = document.createElement("div");
  wrap.className = "car-title";
  const draw = () => renderCarTitle(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".ctt-files")) { const n = await addCarTitleDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.cttField) done(C.set(caseData, { [x.dataset.cttField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.cttAct) {
      const r = C.addContact(caseData, { date: v("cttDate"), who: v("cttWho"), note: v("cttNote") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.cttDel) done(C.removeContact(caseData, b.dataset.cttDel));
    else if (b.dataset.cttDoc) { const r = draftCarTitleDoc(b.dataset.cttDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cttOpen) { wrap.closest("dialog")?.close(); ({ dealer: () => openCarDealer?.(), deadlines: () => openDeadlines?.() })[b.dataset.cttOpen]?.(); }
  });
  await openDialog({ title: "Car title or registration", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
