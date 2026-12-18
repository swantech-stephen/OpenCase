// Function Module: Rent increase notice (#998). The notice, old and new rent, lease, caps, repair requests,
// documents (exhibits) and drafts. Logic in rent-increase.js.
window.rinEsc = function rinEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a letter asking to correct the notice ("correct"), a rent board complaint ("board") or a payment under protest ("protest") */
window.draftRentIncreaseDoc = function draftRentIncreaseDoc(which = "correct") {
  const R = RentIncrease, t = R.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.landlord || "landlord";
  const [title, html] = which === "correct" ? [`Rent increase: letter to ${who}`, R.correctHtml(caseData, { name })]
    : which === "board" ? ["Rent increase: complaint to the rent board", R.boardHtml(caseData, { name })]
    : which === "protest" ? [`Rent paid under protest: ${who}`, R.protestHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is correct, board or protest." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the notice, the lease, repair requests and rent receipts as exhibits tagged rent-increase */
window.addRentIncreaseDocs = async function addRentIncreaseDocs(files) {
  const R = RentIncrease;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const landlord = R.read(caseData).landlord;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, R.TAG); ex.rentIncrease = { landlord, at: new Date().toISOString() }; }
  R.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderRentIncrease = function renderRentIncrease(wrap) {
  const R = RentIncrease, e = rinEsc, t = R.read(caseData), A = R.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-rin="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-rin="${k}" value="${e(t[k])}"></label>`;
  const cash = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-rin="${k}" value="${t[k] ? (t[k] / 100).toFixed(2) : ""}"></label>`;
  const sel = (k, l, map, blank) => `<label>${l} <select class="field-input" data-rin="${k}">${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="rin-first">The notice</h4>
    <div class="rin-grid">${txt("landlord", "Landlord or manager")}${txt("address", "Rental address")}${txt("state", "State and city", "Oregon, Portland")}${d("noticeOn", "Notice received")}${sel("delivered", "How it came", R.DELIVERED, "Choose")}
      ${cash("oldRent", "Current rent ($/month)")}${cash("newRent", "New rent ($/month)")}${d("effectiveOn", "Takes effect")}
      <label>Notice required (days) <input class="field-input" inputmode="numeric" data-rin="noticeDays" value="${t.noticeDays || ""}" placeholder="30"></label></div>
    ${A.raise ? `<p class="rin-total">Up <strong>${e(R.money(A.raise))}</strong> a month (${A.pct}%), ${e(R.money(A.raiseYear))} a year${A.given != null ? `; notice gave ${A.given} days` : ""}</p>` : ""}
    <h4>Lease and limits</h4>
    <div class="rin-grid">${sel("leaseKind", "Lease", R.LEASES)}${t.leaseKind === "fixed" ? d("leaseEnds", "Lease ends") : ""}${sel("capped", "Rent cap", R.CAPPED)}${t.capped === "yes" ? `<label>Cap (% a year) <input class="field-input" inputmode="decimal" data-rin="capPct" value="${t.capPct || ""}" placeholder="5"></label>` : ""}</div>
    <h4>Repair requests or complaints before the notice</h4>
    <ul class="rin-list">${t.complaints.map(x => `<li><span><strong>${e(x.date)}</strong> ${e(x.what)}${A.recent.includes(x.id) ? ` <em class="rin-near">close to the notice</em>` : ""}</span><button type="button" class="btn btn-sm" data-rin-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="rin-empty">None yet.</li>`}</ul>
    <div class="rin-add"><input type="date" class="field-input" id="rinDate" aria-label="Request date"><input class="field-input" id="rinWhat" placeholder="Texted the manager that the heater is broken" aria-label="What you asked for or reported"><button type="button" class="btn btn-sm" data-rin-act="complaint">Add</button></div>
    <div class="rin-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the notice, the envelope or photo of how it came, the lease, repair requests and rent receipts."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="rin-files" aria-label="Rent increase documents"></label></div>
    <div class="rin-actions"><button type="button" class="btn btn-primary" data-rin-doc="correct">Draft: letter to the landlord</button><button type="button" class="btn" data-rin-doc="board">Draft: rent board complaint</button><button type="button" class="btn" data-rin-doc="protest">Draft: pay under protest</button></div>
    <div class="rin-links"><button type="button" class="btn-link" data-rin-open="repairs">Repairs for a tenant</button><button type="button" class="btn-link" data-rin-open="eviction">Being evicted</button><button type="button" class="btn-link" data-rin-open="deadlines">Deadlines</button></div>
    <div class="rin-warn">${R.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openRentIncrease = async function openRentIncrease() {
  const R = RentIncrease, wrap = document.createElement("div");
  wrap.className = "rent-increase";
  const draw = () => renderRentIncrease(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".rin-files")) { const n = await addRentIncreaseDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.rin) done(R.set(caseData, { [x.dataset.rin]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.rinAct === "complaint") done(R.addComplaint(caseData, { date: wrap.querySelector("#rinDate").value, what: wrap.querySelector("#rinWhat").value }));
    else if (b.dataset.rinDel) done(R.removeComplaint(caseData, b.dataset.rinDel));
    else if (b.dataset.rinDoc) { const r = draftRentIncreaseDoc(b.dataset.rinDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.rinOpen) { wrap.closest("dialog")?.close(); ({ repairs: () => openTenantRepairs?.(), eviction: () => openEviction?.(), deadlines: () => openDeadlines?.() })[b.dataset.rinOpen]?.(); }
  });
  await openDialog({ title: "Rent increase notice", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
