// Function Module: Pet hurt in someone's care (#972). The pet and provider, a timeline, records, a second opinion,
// costs, documents (exhibits) and drafts. Logic in pet-injury.js.
window.vetEsc = function vetEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a records request ("records"), a demand letter ("demand") or a board complaint ("board") */
window.draftPetInjuryDoc = function draftPetInjuryDoc(which = "records") {
  const P = PetInjury, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.provider || "provider";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "records" ? [`Pet records request: ${who}`, P.recordsHtml(caseData, { name })]
    : which === "demand" ? [`Demand letter: ${who}`, P.demandHtml(caseData, { name, label })]
    : which === "board" ? [`${t.providerType === "vet" ? "Veterinary board" : "Consumer"} complaint: ${who}`, P.boardHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is records, demand or board." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files records, bills, photos and a second vet's opinion as exhibits tagged pet-injury */
window.addPetInjuryDocs = async function addPetInjuryDocs(files) {
  const P = PetInjury;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const petName = P.read(caseData).petName;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.petInjury = { pet: petName, at: new Date().toISOString() }; }
  P.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderPetInjury = function renderPetInjury(wrap) {
  const P = PetInjury, e = vetEsc, t = P.read(caseData), A = P.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-vet="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const wide = (k, l, ph = "") => `<label class="vet-wide">${l} <textarea class="field-input" rows="2" data-vet="${k}"${ph ? ` placeholder="${e(ph)}"` : ""}>${e(t[k])}</textarea></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-vet="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-vet="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-vet="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="vet-first">Your pet and the provider</h4>
    <div class="vet-grid">${txt("petName", "Pet's name")}${txt("species", "Species", "Dog")}${txt("breed", "Breed")}<label>Age (years) <input class="field-input" inputmode="decimal" data-vet="ageYears" value="${t.ageYears == null ? "" : t.ageYears}"></label>
      ${txt("provider", "Provider")}${sel("providerType", "Kind", P.PROVIDERS)}${t.providerType === "vet" ? txt("license", "Vet's license number") : ""}${txt("state", "State", "OR")}${d("careOn", "Date of care")}${sel("outcome", "Outcome", P.OUTCOMES)}
      ${wide("whatHappened", "What happened", "Went in for a dental cleaning; came home unable to stand and died two days later.")}</div>
    <h4>Timeline</h4>
    <ul class="vet-list">${t.timeline.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(x.what)}</span><button type="button" class="btn btn-sm" data-vet-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="vet-empty">Nothing yet.</li>`}</ul>
    <div class="vet-add"><input type="date" class="field-input" id="vetOn" aria-label="Event date"><input class="field-input" id="vetWhat" placeholder="Picked up; groomer said she 'slipped'" aria-label="Event"><button type="button" class="btn btn-sm" data-vet-act="event">Add</button></div>
    <h4>Records and a second opinion</h4>
    <div class="vet-grid">${d("recordsAskedOn", "Records asked for")}${d("recordsGotOn", "Records received")}${txt("secondVet", "Second vet")}${d("secondOn", "Seen on")}
      ${wide("secondSays", "What the second vet said", "The fracture is consistent with a fall from the grooming table.")}</div>
    <h4>Costs</h4>
    <div class="vet-grid">${amt("vetBills", "Vet bills ($)")}${amt("value", t.outcome === "died" ? "Pet's value ($)" : "Loss in value ($)")}${amt("otherCosts", "Other costs ($)")}</div>
    ${A.total ? `<p class="vet-total">Total: <strong>${e(P.money(A.total))}</strong></p>` : ""}
    <div class="vet-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add records, bills, photos and the second vet's note."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="vet-files" aria-label="Pet injury documents"></label></div>
    <h4>Asking to be paid</h4>
    <div class="vet-grid">${d("demandSentOn", "Demand sent on")}<label>Days to answer <input class="field-input" inputmode="numeric" data-vet="responseDays" value="${t.responseDays}"></label>${txt("answer", "Their answer")}</div>
    <div class="vet-actions"><button type="button" class="btn btn-primary" data-vet-doc="records">Draft: ask for the records</button><button type="button" class="btn" data-vet-doc="demand">Draft: demand letter</button><button type="button" class="btn" data-vet-doc="board">Draft: ${t.providerType === "vet" ? "veterinary board" : "consumer"} complaint</button></div>
    <div class="vet-links"><button type="button" class="btn-link" data-vet-open="small">Small claims</button><button type="button" class="btn-link" data-vet-open="board">Licensing board complaint</button><button type="button" class="btn-link" data-vet-open="deadlines">Deadlines</button></div>
    <div class="vet-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPetInjury = async function openPetInjury() {
  const P = PetInjury, wrap = document.createElement("div");
  wrap.className = "pet-injury";
  const draw = () => renderPetInjury(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".vet-files")) { const n = await addPetInjuryDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.vet) done(P.set(caseData, { [x.dataset.vet]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.vetAct === "event") done(P.addEvent(caseData, { on: wrap.querySelector("#vetOn").value, what: wrap.querySelector("#vetWhat").value }));
    else if (b.dataset.vetDel) done(P.removeEvent(caseData, b.dataset.vetDel));
    else if (b.dataset.vetDoc) { const r = draftPetInjuryDoc(b.dataset.vetDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.vetOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallClaims?.(), board: () => openBoardComplaint?.(), deadlines: () => openDeadlines?.() })[b.dataset.vetOpen]?.(); }
  });
  await openDialog({ title: "Pet hurt in someone's care", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
