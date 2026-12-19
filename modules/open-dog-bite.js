// Function Module: Bitten by a dog (#1060). The bite, the dog and its owner, animal control and rabies, treatment,
// costs, photos and records (exhibits), the claim and drafts. Logic in dog-bite.js.
window.dgbEsc = function dgbEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a notice of claim ("notice"), a demand letter ("demand") or a small claims outline ("small") */
window.draftDogBiteDoc = function draftDogBiteDoc(which = "notice") {
  const D = DogBite, t = D.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.owner || "dog owner";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "notice" ? [`Notice of dog bite claim: ${who}`, D.noticeHtml(caseData, { name })]
    : which === "demand" ? [`Dog bite demand: ${t.ownerInsurer || who}`, D.demandHtml(caseData, { name, label })]
    : which === "small" ? [`Small claims outline: dog bite (${who})`, D.smallClaimsHtml(caseData)] : [];
  if (!title) return { error: "Document is notice, demand or small." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files photos, medical records, bills and the animal control report as exhibits tagged dog-bite */
window.addDogBiteDocs = async function addDogBiteDocs(files) {
  const D = DogBite;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, D.TAG); ex.dogBite = { at: new Date().toISOString() }; }
  D.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderDogBite = function renderDogBite(wrap) {
  const D = DogBite, e = dgbEsc, t = D.read(caseData), A = D.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-dgb="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const wide = (k, l, ph = "") => `<label class="dgb-wide">${l} <textarea class="field-input" rows="2" data-dgb="${k}"${ph ? ` placeholder="${e(ph)}"` : ""}>${e(t[k])}</textarea></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-dgb="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-dgb="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-dgb="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="dgb-first">The bite</h4>
    <div class="dgb-grid">${d("bittenOn", "Date of the bite")}${txt("place", "Where", "Oak Park, near the north gate")}${txt("victim", "Who was bitten", "Me")}${txt("state", "State", "GA")}
      ${wide("whatHappened", "What happened", "The dog ran off its leash and bit my left calf.")}${txt("witnesses", "Witnesses")}</div>
    <h4>The dog and its owner</h4>
    <div class="dgb-grid">${txt("dogName", "Dog's name")}${txt("dogDescription", "Dog's description", "Brown pit mix, about 70 lb")}${txt("owner", "Owner")}${txt("ownerAddress", "Owner's address")}
      ${txt("ownerInsurer", "Owner's insurance company")}${txt("policyNumber", "Policy number")}${wide("priorBites", "Earlier bites or complaints about the dog", "Neighbors say it bit a mail carrier last year.")}</div>
    <h4>Animal control and rabies</h4>
    <div class="dgb-grid">${d("animalControlOn", "Reported on")}${txt("reportNumber", "Report number")}${sel("rabies", "Dog's rabies shots", D.RABIES)}</div>
    ${A.observationEnds && t.rabies !== "current" ? `<p class="dgb-flag">Observation period ends ${e(A.observationEnds)}: ask animal control whether the dog stayed healthy.</p>` : ""}
    <h4>Injuries and treatment</h4>
    <div class="dgb-grid">${wide("injuries", "Injuries", "Four puncture wounds, 4 stitches, scar on the left calf")}</div>
    <ul class="dgb-list">${t.visits.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(x.what)}</span><button type="button" class="btn btn-sm" data-dgb-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="dgb-empty">No visits yet.</li>`}</ul>
    <div class="dgb-add"><input type="date" class="field-input" id="dgbOn" aria-label="Visit date"><input class="field-input" id="dgbWhat" placeholder="ER: cleaned, stitches, antibiotics" aria-label="Visit or treatment"><button type="button" class="btn btn-sm" data-dgb-act="visit">Add</button></div>
    <h4>Costs</h4>
    <div class="dgb-grid">${amt("medicalBills", "Medical bills ($)")}${amt("lostWages", "Lost pay ($)")}${amt("otherCosts", "Other costs ($)")}${txt("lienHolder", "Who paid the bills (insurer)", "BlueCross")}</div>
    ${A.total ? `<p class="dgb-total">Total so far: <strong>${e(D.money(A.total))}</strong></p>` : ""}
    <div class="dgb-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add wound photos (as they heal), medical records, bills and the animal control report."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="dgb-files" aria-label="Dog bite documents"></label></div>
    <h4>The claim</h4>
    <div class="dgb-grid">${txt("claimNumber", "Claim number")}${txt("adjuster", "Adjuster")}${d("noticeSentOn", "Notice sent on")}${d("demandSentOn", "Demand sent on")}${amt("demandAmount", "Amount to ask for ($)")}
      <label>Days to answer <input class="field-input" inputmode="numeric" data-dgb="responseDays" value="${t.responseDays}"></label>${txt("offer", "Their offer or answer")}${d("fileBy", "Last day to file (your state's limit)")}</div>
    <div class="dgb-actions"><button type="button" class="btn btn-primary" data-dgb-doc="notice">Draft: notice of claim</button><button type="button" class="btn" data-dgb-doc="demand">Draft: demand letter</button><button type="button" class="btn" data-dgb-doc="small">Draft: small claims outline</button></div>
    <div class="dgb-links"><button type="button" class="btn-link" data-dgb-open="small">Small claims</button><button type="button" class="btn-link" data-dgb-open="limits">Time limits</button><button type="button" class="btn-link" data-dgb-open="deadlines">Deadlines</button></div>
    <div class="dgb-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDogBite = async function openDogBite() {
  const D = DogBite, wrap = document.createElement("div");
  wrap.className = "dog-bite";
  const draw = () => renderDogBite(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".dgb-files")) { const n = await addDogBiteDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.dgb) done(D.set(caseData, { [x.dataset.dgb]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.dgbAct === "visit") done(D.addVisit(caseData, { on: wrap.querySelector("#dgbOn").value, what: wrap.querySelector("#dgbWhat").value }));
    else if (b.dataset.dgbDel) done(D.removeVisit(caseData, b.dataset.dgbDel));
    else if (b.dataset.dgbDoc) { const r = draftDogBiteDoc(b.dataset.dgbDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dgbOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallClaims?.(), limits: () => openLimitations?.(), deadlines: () => openDeadlines?.() })[b.dataset.dgbOpen]?.(); }
  });
  await openDialog({ title: "Bitten by a dog", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
