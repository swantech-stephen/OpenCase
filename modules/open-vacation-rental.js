// Function Module: Vacation rental or hotel problem (#979). The booking, problems, when each was reported, money,
// documents (exhibits) and drafts. Logic in vacation-rental.js.
window.vrsEsc = function vrsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a platform claim ("claim") or a demand to the host or hotel ("demand") */
window.draftVacationRentalDoc = function draftVacationRentalDoc(which = "claim") {
  const V = VacationRental, t = V.read(caseData), name = getDocumentContext?.().activeParty?.name || "", where = t.place || "stay";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "claim" ? [`${V.PLATFORMS[t.platform]} refund claim: ${where}`, V.claimHtml(caseData, { name, label })]
    : which === "demand" ? [`Demand letter: ${t.host || where}`, V.demandHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is claim or demand." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files photos, the listing, receipts and messages as exhibits tagged vacation-rental */
window.addVacationRentalDocs = async function addVacationRentalDocs(files) {
  const V = VacationRental;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const place = V.read(caseData).place;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, V.TAG); ex.vacationRental = { place, at: new Date().toISOString() }; }
  V.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderVacationRental = function renderVacationRental(wrap) {
  const V = VacationRental, e = vrsEsc, t = V.read(caseData), A = V.analysis(caseData), platform = !["hotel", "direct"].includes(t.platform);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-vrs="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-vrs="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-vrs="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-vrs="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="vrs-first">The booking</h4>
    <div class="vrs-grid">${txt("place", "Place", "Lakeside cabin, Tahoe")}${sel("platform", "Booked through", V.PLATFORMS)}${txt("host", t.platform === "hotel" ? "Hotel" : "Host or owner")}${txt("listingUrl", "Listing link")}
      ${d("bookedOn", "Booked on")}${d("checkIn", "Check-in")}${d("checkOut", "Check-out")}${sel("problem", "What went wrong", V.PROBLEMS)}</div>
    <h4>Problems</h4>
    <ul class="vrs-list">${t.problems.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(x.what)}</span><button type="button" class="btn btn-sm" data-vrs-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="vrs-empty">Nothing yet.</li>`}</ul>
    <div class="vrs-add"><input type="date" class="field-input" id="vrsOn" aria-label="Found on"><input class="field-input" id="vrsWhat" placeholder="No hot water; bedroom had mold; pool closed" aria-label="Problem"><button type="button" class="btn btn-sm" data-vrs-act="problem">Add</button></div>
    <h4>Reporting it</h4>
    <div class="vrs-grid">${d("hostToldOn", t.platform === "hotel" ? "Told the hotel on" : "Told the host on")}${platform ? `${d("platformToldOn", "Reported to the platform on")}<label>Platform's window (hours) <input class="field-input" inputmode="numeric" data-vrs="windowHours" value="${t.windowHours}"></label>` : ""}</div>
    ${A.reportBy ? `<p class="vrs-total">Report to the platform by <strong class="${A.reportedLate ? "vrs-late" : ""}">${e(A.reportBy)}</strong></p>` : ""}
    <h4>Money</h4>
    <div class="vrs-grid">${amt("total", "Paid ($)")}${sel("method", "Paid with", V.METHODS)}${amt("extraCosts", "Other lodging and costs ($)")}${amt("refund", "Refunded so far ($)")}</div>
    ${A.owed ? `<p class="vrs-total">Asking for: <strong>${e(V.money(A.owed))}</strong></p>` : ""}
    <div class="vrs-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add photos, video, the listing, receipts and messages with the host."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="vrs-files" aria-label="Vacation rental documents"></label></div>
    <div class="vrs-grid">${d("demandSentOn", "Demand sent on")}<label>Days to answer <input class="field-input" inputmode="numeric" data-vrs="responseDays" value="${t.responseDays}"></label>${txt("answer", "Their answer")}</div>
    <div class="vrs-actions">${platform ? `<button type="button" class="btn btn-primary" data-vrs-doc="claim">Draft: refund claim to ${e(V.PLATFORMS[t.platform])}</button>` : ""}<button type="button" class="btn${platform ? "" : " btn-primary"}" data-vrs-doc="demand">Draft: demand to the ${t.platform === "hotel" ? "hotel" : "host"}</button></div>
    <div class="vrs-links"><button type="button" class="btn-link" data-vrs-open="capture">Save the listing (Web capture)</button><button type="button" class="btn-link" data-vrs-open="card">Card billing dispute</button><button type="button" class="btn-link" data-vrs-open="small">Small claims</button><button type="button" class="btn-link" data-vrs-open="deadlines">Deadlines</button></div>
    <div class="vrs-warn">${V.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openVacationRental = async function openVacationRental() {
  const V = VacationRental, wrap = document.createElement("div");
  wrap.className = "vacation-rental";
  const draw = () => renderVacationRental(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".vrs-files")) { const n = await addVacationRentalDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.vrs) done(V.set(caseData, { [x.dataset.vrs]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.vrsAct === "problem") done(V.addProblem(caseData, { on: wrap.querySelector("#vrsOn").value, what: wrap.querySelector("#vrsWhat").value }));
    else if (b.dataset.vrsDel) done(V.removeProblem(caseData, b.dataset.vrsDel));
    else if (b.dataset.vrsDoc) { const r = draftVacationRentalDoc(b.dataset.vrsDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.vrsOpen) { wrap.closest("dialog")?.close(); const t = V.read(caseData); ({ capture: () => openWebCapture?.(t.listingUrl), card: () => openBillingDispute?.(), small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.vrsOpen]?.(); }
  });
  await openDialog({ title: "Vacation rental or hotel problem", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
