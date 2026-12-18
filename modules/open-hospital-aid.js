// Function Module: Hospital financial assistance (#1020). The hospital and its policy, household and income, bills,
// collection steps, documents (exhibits) and drafts. Logic in hospital-aid.js.
window.hfaEsc = function hfaEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the application cover letter ("application"), a request to pause collection ("pause") or an appeal ("appeal") */
window.draftHospitalAidDoc = function draftHospitalAidDoc(which = "application") {
  const H = HospitalAid, t = H.read(caseData), name = getDocumentContext?.().activeParty?.name || "", hospital = t.hospital || "hospital";
  const [title, html] = which === "application" ? [`Financial assistance application: ${hospital}`, H.applicationHtml(caseData, { name })]
    : which === "pause" ? [`Request to pause collection: ${hospital}`, H.pauseHtml(caseData, { name })]
    : which === "appeal" ? [`Financial assistance appeal: ${hospital}`, H.appealHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is application, pause or appeal." };
  if (!t.bills.length) return { error: "Add the hospital bills first." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files bills, the policy, proof of income and letters as exhibits tagged hospital-aid */
window.addHospitalAidDocs = async function addHospitalAidDocs(files) {
  const H = HospitalAid;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const hospital = H.read(caseData).hospital;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, H.TAG); ex.hospitalAid = { hospital, at: new Date().toISOString() }; }
  H.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderHospitalAid = function renderHospitalAid(wrap) {
  const H = HospitalAid, e = hfaEsc, t = H.read(caseData), A = H.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const inp = (k, l, type = "text", val = t[k]) => `<label class="hfa-mini">${l}<input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-hfa="${k}" value="${e(val || "")}"></label>`;
  const flag = (on, s) => (on ? ` <em class="hfa-near">${s}</em>` : "");
  wrap.innerHTML = `
    <div class="hfa-fields">${inp("hospital", "Hospital")}<label class="hfa-mini">Hospital type<select class="field-input" data-hfa="nonprofit">${opts(H.NONPROFIT, t.nonprofit)}</select></label>
      ${inp("fullPct", "Free care up to (% of poverty line)", "num")}${inp("discountPct", "Discount up to (%)", "num")}
      ${inp("household", "People in household", "num")}${inp("income", "Yearly household income ($)", "num", t.income ? (t.income / 100).toFixed(2) : "")}</div>
    ${A.level ? `<p class="hfa-total">Income is about <strong>${A.level}%</strong> of the ${H.FPL.year} poverty guideline${A.likely === "full" ? ": <strong>within free care</strong>" : A.likely === "partial" ? ": <strong>within the discount</strong>" : A.likely === "over" ? ": above the policy's limits" : ""}</p>` : ""}
    <h4 class="hfa-first">Bills</h4>
    <ul class="hfa-list">${t.bills.map(x => `<li><div class="hfa-row"><span><strong>${e(x.id)}</strong> ${e(x.date)}${x.account ? ` account ${e(x.account)}` : ""}: ${e(H.money(x.amount))}${x.paid ? `, paid ${e(H.money(x.paid))}` : ""}</span><button type="button" class="btn btn-sm" data-hfa-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="hfa-empty">None yet.</li>`}</ul>
    <div class="hfa-add"><label class="hfa-mini">Bill date<input type="date" class="field-input" id="hfaBillDate"></label><input class="field-input" id="hfaAccount" placeholder="Account #" aria-label="Account number">
      <input class="field-input hfa-short" id="hfaAmount" inputmode="decimal" placeholder="Billed $" aria-label="Amount billed"><input class="field-input hfa-short" id="hfaPaid" inputmode="decimal" placeholder="Paid $" aria-label="Amount paid"><button type="button" class="btn btn-sm" data-hfa-act="bill">Add</button></div>
    ${t.bills.length ? `<p class="hfa-next">Owed ${e(H.money(A.owed))}. First bill ${e(t.firstBillOn)}; apply by ${e(A.applyBy)}${flag(A.near, "window closing")}${flag(A.missed, "window passed")}; no credit reporting or lawsuit before ${e(A.ecaFrom)}</p>` : ""}
    <h4>Application</h4>
    <div class="hfa-fields">${inp("appliedOn", "Applied on", "date")}${inp("docsRequestedOn", "More documents asked for", "date")}${inp("docsSentOn", "Documents sent", "date")}
      <label class="hfa-mini">Decision<select class="field-input" data-hfa="decision">${opts(H.DECISION, t.decision)}</select></label>${inp("decidedOn", "Decision date", "date")}</div>
    ${A.noDecision ? `<p class="hfa-next"><em class="hfa-near">no decision in 30 days</em></p>` : ""}
    <h4>Collection steps</h4>
    <ul class="hfa-list">${t.collections.map(x => `<li><div class="hfa-row"><span><strong>${e(x.id)}</strong> ${e(x.date)} ${e(H.ACTIONS[x.action])}${x.by ? ` by ${e(x.by)}` : ""}${flag(A.tooEarly.includes(x.id), "too early")}${flag(A.whilePending.includes(x.id), "while application pending")}</span><button type="button" class="btn btn-sm" data-hfa-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="hfa-empty">None.</li>`}</ul>
    <div class="hfa-add"><label class="hfa-mini">Date<input type="date" class="field-input" id="hfaColDate"></label><label class="hfa-mini">What happened<select class="field-input" id="hfaAction">${opts(H.ACTIONS, "collector")}</select></label>
      <input class="field-input" id="hfaBy" placeholder="By (collector, court)" aria-label="By"><button type="button" class="btn btn-sm" data-hfa-act="collection">Add</button></div>
    <div class="hfa-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the bills, the hospital's financial assistance policy, proof of income and letters from the hospital or collectors."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="hfa-files" aria-label="Hospital documents"></label></div>
    <div class="hfa-actions"><button type="button" class="btn${t.appliedOn ? "" : " btn-primary"}" data-hfa-doc="application">Draft: application cover letter</button><button type="button" class="btn${A.tooEarly.length || A.whilePending.length ? " btn-primary" : ""}" data-hfa-doc="pause">Draft: pause collection</button>${t.decision === "denied" || t.decision === "partial" ? `<button type="button" class="btn btn-primary" data-hfa-doc="appeal">Draft: appeal</button>` : ""}</div>
    <div class="hfa-links"><button type="button" class="btn-link" data-hfa-open="medical">Medical bills</button><button type="button" class="btn-link" data-hfa-open="credit">Credit report error</button><button type="button" class="btn-link" data-hfa-open="deadlines">Deadlines</button></div>
    <div class="hfa-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHospitalAid = async function openHospitalAid() {
  const H = HospitalAid, wrap = document.createElement("div");
  wrap.className = "hospital-aid";
  const draw = () => renderHospitalAid(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".hfa-files")) { const n = await addHospitalAidDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.hfa) done(H.set(caseData, { [x.dataset.hfa]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.hfaAct === "bill") done(H.addBill(caseData, { date: v("hfaBillDate"), account: v("hfaAccount"), amount: v("hfaAmount"), paid: v("hfaPaid") }));
    else if (b.dataset.hfaAct === "collection") done(H.addCollection(caseData, { date: v("hfaColDate"), action: v("hfaAction"), by: v("hfaBy") }));
    else if (b.dataset.hfaDel) done(H.remove(caseData, b.dataset.hfaDel));
    else if (b.dataset.hfaDoc) { const r = draftHospitalAidDoc(b.dataset.hfaDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.hfaOpen) { wrap.closest("dialog")?.close(); ({ medical: () => openMedicalBills?.(), credit: () => openCreditDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.hfaOpen]?.(); }
  });
  await openDialog({ title: "Hospital financial assistance", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
