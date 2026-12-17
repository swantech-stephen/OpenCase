// Function Module: Total-loss offer (#960). The claim and the car, comparable listings against the offer, errors in
// the valuation report with proof (exhibits), and drafts. Logic in total-loss.js.
window.tlvEsc = function tlvEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the counteroffer ("counter"), an appraisal demand ("appraisal") or an insurance department complaint ("complaint") */
window.draftTotalLossDoc = function draftTotalLossDoc(which = "counter") {
  const T = TotalLoss, t = T.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const label = u => journalExhibitLabel?.(u) || "(removed)", where = t.claimNo || [t.year, t.make, t.model].filter(Boolean).join(" ") || "total loss";
  const [title, html] = which === "counter" ? [`Total-loss counteroffer: ${where}`, T.counterHtml(caseData, { name, label })]
    : which === "appraisal" ? [`Demand for appraisal: ${where}`, T.appraisalHtml(caseData, { name })]
    : which === "complaint" ? [`Insurance department complaint: ${where}`, T.complaintHtml(caseData, { name, label })] : [];
  if (!title) return { error: "Document is counter, appraisal or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files proof (window sticker, receipts, photos) as exhibits tagged with the report error and links them to it */
window.addTotalLossProof = async function addTotalLossProof(id, files) {
  const T = TotalLoss, x = T.read(caseData).errors.find(e => e.id === id);
  if (!x || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, T.tagOf(x));
    ex.totalLoss = { id: x.id, what: x.what, at: new Date().toISOString() };
  }
  T.attachDocs(caseData, id, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderTotalLoss = function renderTotalLoss(wrap) {
  const T = TotalLoss, e = tlvEsc, t = T.read(caseData), A = T.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-tlv="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-tlv="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-tlv="${k}" value="${e(t[k])}"></label>`;
  const chk = (k, l) => `<label class="tlv-check"><input type="checkbox" data-tlv="${k}"${t[k] ? " checked" : ""}> ${l}</label>`;
  const labels = list => list.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ");
  wrap.innerHTML = `
    <h4 class="tlv-first">The claim</h4>
    <div class="tlv-grid">${txt("insurer", "Insurance company")}${txt("claimNo", "Claim number")}${txt("policyNo", "Policy number")}${txt("state", "State", "TX")}
      ${d("lossOn", "Date of loss")}${d("offerOn", "Offer dated")}${amt("offer", "Offer ($)")}${amt("deductible", "Deductible ($)")}
      <label>Sales tax rate (%) <input class="field-input" inputmode="decimal" data-tlv="taxRate" value="${t.taxRate || ""}"></label>${amt("fees", "Title and registration fees ($)")}${amt("loanPayoff", "Loan payoff ($)")}${d("respondBy", "Answer by")}
      ${chk("taxIncluded", "Offer includes sales tax")}${chk("feesIncluded", "Offer includes fees")}</div>
    <h4>The car</h4>
    <div class="tlv-grid">${txt("year", "Year")}${txt("make", "Make")}${txt("model", "Model")}${txt("trim", "Trim")}
      <label>Mileage <input class="field-input" inputmode="numeric" data-tlv="mileage" value="${t.mileage || ""}"></label>${txt("condition", "Condition", "Excellent, new tires...")}
      <label class="tlv-wide">Options and packages <input class="field-input" data-tlv="options" value="${e(t.options)}" placeholder="Tech package, tow hitch, leather..."></label></div>
    <h4>Comparable cars for sale</h4>
    ${t.comps.length ? `<table class="tlv-table"><thead><tr><th>Car</th><th>Price ($)</th><th>Miles</th><th>Distance</th><th>Source</th><th></th></tr></thead><tbody>${t.comps.map(c => {
      const f = k => `data-tlv-comp="${e(c.id)}" data-field="${k}"`;
      return `<tr data-id="${e(c.id)}"><td><input class="field-input" ${f("desc")} value="${e(c.desc)}" aria-label="${e(c.id)} description"></td><td><input class="field-input" inputmode="decimal" ${f("price")} placeholder="Price" value="${$(c.price)}" aria-label="${e(c.id)} price"></td><td><input class="field-input" inputmode="numeric" ${f("mileage")} placeholder="Miles" value="${c.mileage || ""}" aria-label="${e(c.id)} miles"></td><td><input class="field-input" inputmode="numeric" ${f("distance")} placeholder="Miles away" value="${c.distance || ""}" aria-label="${e(c.id)} distance"></td><td><input class="field-input" ${f("source")} placeholder="Dealer, site" value="${e(c.source)}" aria-label="${e(c.id)} source"></td><td><button type="button" class="btn btn-sm" data-tlv-comp-remove aria-label="Remove ${e(c.id)}">Remove</button></td></tr>`;
    }).join("")}</tbody></table>` : ""}
    <div class="tlv-add"><input class="field-input" data-new-comp="desc" placeholder="2021 Honda CR-V EX, dealer listing" aria-label="New comparable"><input class="field-input" inputmode="decimal" data-new-comp="price" placeholder="Price" aria-label="New comparable price"><input class="field-input" inputmode="numeric" data-new-comp="mileage" placeholder="Miles" aria-label="New comparable miles"><button type="button" class="btn" data-tlv-comp-add>Add comparable</button></div>
    <h4>Errors in the valuation report</h4>
    ${t.errors.length ? `<ul class="tlv-errors">${t.errors.map(x => `<li data-id="${e(x.id)}"><div class="tlv-grid">
        <label class="tlv-wide">What's wrong <input class="field-input" data-tlv-err="${e(x.id)}" data-field="what" value="${e(x.what)}"></label>
        <label>Report says <input class="field-input" data-tlv-err="${e(x.id)}" data-field="theirs" value="${e(x.theirs)}"></label>
        <label>Actually <input class="field-input" data-tlv-err="${e(x.id)}" data-field="actual" value="${e(x.actual)}"></label></div>
        <div class="tlv-docs"><span>Proof: ${x.docs.length ? labels(x.docs) : "none yet"}</span><label class="btn btn-sm">Add proof<input type="file" multiple hidden class="tlv-files" aria-label="Proof for ${e(x.what)}"></label><button type="button" class="btn btn-sm" data-tlv-err-remove aria-label="Remove ${e(x.what)}">Remove</button></div></li>`).join("")}</ul>` : ""}
    <div class="tlv-add"><input class="field-input" data-new-err="what" placeholder="Wrong trim, missing package, condition rated too low..." aria-label="New report error"><button type="button" class="btn" data-tlv-err-add>Add error</button></div>
    <div class="tlv-info"><p>${A.median ? `Comparables' median <strong>${e(T.money(A.median))}</strong> vs offer ${e(T.money(A.offer))}${A.gap > 0 ? ` · <strong>${e(T.money(A.gap))}</strong> more (${A.gapPct}%)` : ""}` : "Add comparables to compare with the offer"}${A.median || A.offer ? ` · Ask for ${e(T.money(A.ask))} after tax, fees and deductible` : ""}</p></div>
    <div class="tlv-grid tlv-dates">${d("counterSentOn", "Counteroffer sent")}${d("appraisalDemandedOn", "Appraisal demanded")}${d("settledOn", "Settled on")}${amt("settledAmount", "Settled for ($)")}</div>
    <div class="tlv-actions"><button type="button" class="btn btn-primary" data-tlv-doc="counter">Draft: counteroffer</button><button type="button" class="btn" data-tlv-doc="appraisal">Draft: appraisal demand</button><button type="button" class="btn" data-tlv-doc="complaint">Draft: insurance department complaint</button></div>
    <div class="tlv-links"><button type="button" class="btn-link" data-tlv-open="accident">Car accident</button><button type="button" class="btn-link" data-tlv-open="insurance">Insurance claim</button><button type="button" class="btn-link" data-tlv-open="deadlines">Deadlines</button></div>
    <div class="tlv-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTotalLoss = async function openTotalLoss() {
  const T = TotalLoss, wrap = document.createElement("div");
  wrap.className = "total-loss";
  const draw = () => renderTotalLoss(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".tlv-files")) { const n = await addTotalLossProof(x.closest("li").dataset.id, x.files); notify(`Added ${n} file${n === 1 ? "" : "s"} as proof.`, "info"); draw(); return; }
    if (x.dataset.tlv) done(T.set(caseData, { [x.dataset.tlv]: x.type === "checkbox" ? x.checked : x.value }));
    else if (x.dataset.tlvComp) done(T.updateComp(caseData, x.dataset.tlvComp, { [x.dataset.field]: x.value }));
    else if (x.dataset.tlvErr) { if (x.dataset.field === "what" && !x.value.trim()) return; done(T.updateError(caseData, x.dataset.tlvErr, { [x.dataset.field]: x.value })); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const id = b.closest("[data-id]")?.dataset.id;
    const fields = sel => { const f = {}; wrap.querySelectorAll(sel).forEach(i => { f[i.dataset.newComp || i.dataset.newErr] = i.value; }); return f; };
    if ("tlvCompAdd" in b.dataset) done(T.addComp(caseData, fields("[data-new-comp]")));
    else if ("tlvCompRemove" in b.dataset) done(T.removeComp(caseData, id));
    else if ("tlvErrAdd" in b.dataset) done(T.addError(caseData, fields("[data-new-err]")));
    else if ("tlvErrRemove" in b.dataset) done(T.removeError(caseData, id));
    else if (b.dataset.tlvDoc) { const r = draftTotalLossDoc(b.dataset.tlvDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.tlvOpen) { wrap.closest("dialog")?.close(); ({ accident: () => openCarAccident?.(), insurance: () => openInsuranceClaim?.(), deadlines: () => openDeadlines?.() })[b.dataset.tlvOpen]?.(); }
  });
  await openDialog({ title: "Total-loss offer", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
