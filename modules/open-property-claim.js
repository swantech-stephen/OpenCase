// Function Module: Homeowners or renters insurance claim (#1030). The policy, the claim, the contents inventory,
// documents (exhibits) and drafts. Logic in property-claim.js.
window.prcEsc = function prcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a proof of loss cover letter ("proof"), a claim file request ("file"), an appraisal demand ("appraisal") or an insurance department complaint ("complaint") */
window.draftPropertyClaimDoc = function draftPropertyClaimDoc(which = "proof") {
  const P = PropertyClaim, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "", ins = t.insurer || "insurer";
  const map = { proof: [`Proof of loss: ${ins}`, P.proofHtml], file: [`Claim file request: ${ins}`, P.fileHtml], appraisal: [`Appraisal demand: ${ins}`, P.appraisalHtml], complaint: [`Insurance department complaint: ${ins}`, P.complaintHtml] };
  if (!map[which]) return { error: "Document is proof, file, appraisal or complaint." };
  if (!t.insurer) return { error: "Enter the insurer first." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the policy, photos, estimates, receipts and the insurer's letters as exhibits tagged property-claim */
window.addPropertyClaimDocs = async function addPropertyClaimDocs(files) {
  const P = PropertyClaim;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const claimNo = P.read(caseData).claimNo;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.propertyClaim = { claimNo, at: new Date().toISOString() }; }
  P.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderPropertyClaim = function renderPropertyClaim(wrap) {
  const P = PropertyClaim, e = prcEsc, t = P.read(caseData), A = P.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const cents = c => (c ? (c / 100).toFixed(2) : "");
  const inp = (k, l, type = "text", val = t[k]) => `<label class="prc-mini">${l}<input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-prc="${k}" value="${e(val || "")}"></label>`;
  const sel = (k, l, map) => `<label class="prc-mini">${l}<select class="field-input" data-prc="${k}">${opts(map, t[k])}</select></label>`;
  const flag = (on, s) => (on ? ` <em class="prc-near">${s}</em>` : "");
  wrap.innerHTML = `
    <div class="prc-fields">${inp("insurer", "Insurer")}${inp("policyNo", "Policy number")}${sel("kind", "Policy", P.KINDS)}${sel("valuation", "Pays", P.VALUATION)}
      ${inp("limitContents", "Contents limit ($)", "num", cents(t.limitContents))}${inp("deductible", "Deductible ($)", "num", cents(t.deductible))}${inp("suitYears", "Suit limit (years from loss)", "num", t.suitYears || "")}</div>
    <h4 class="prc-first">The loss and the claim</h4>
    <div class="prc-fields">${inp("lossOn", "Loss date", "date")}<label class="prc-mini">Cause<select class="field-input" data-prc="cause"><option value="">Choose</option>${opts(P.CAUSES, t.cause)}</select></label>
      ${inp("reportedOn", "Reported on", "date")}${inp("claimNo", "Claim number")}${inp("adjuster", "Adjuster")}${inp("ackOn", "Acknowledged on", "date")}
      ${inp("proofOn", "Proof of loss sent", "date")}${sel("decision", "Decision", P.DECISIONS)}${inp("decidedOn", "Decided on", "date")}
      ${t.decision === "denied" ? `<label class="prc-mini prc-check"><input type="checkbox" data-prc="citesPolicy"${t.citesPolicy ? " checked" : ""}> Denial quotes the policy language</label>` : ""}
      ${inp("ale", "Extra living costs ($)", "num", cents(t.ale))}${inp("alePaid", "Living costs paid ($)", "num", cents(t.alePaid))}</div>
    <p class="prc-total">${A.noAck ? `<em class="prc-near">no acknowledgment</em> ` : ""}${A.noDecision ? `<em class="prc-near">no decision</em> ` : ""}${t.items.length ? `Contents claimed <strong>${e(P.money(A.claimed))}</strong>, paid <strong>${e(P.money(A.paid))}</strong>${A.held ? `, depreciation held back <strong>${e(P.money(A.held))}</strong>` : ""}` : ""}</p>
    <h4>Contents inventory</h4>
    <ul class="prc-list">${t.items.map(x => `<li><div class="prc-row"><span><strong>${e(x.id)}</strong> ${e(x.what)}${x.rcv || x.cost ? `: ${e(P.money(x.rcv || x.cost))}` : ""}${flag(A.owedHeld.includes(x.id), "depreciation owed")}${flag(A.short.includes(x.id), "paid short")}</span><button type="button" class="btn btn-sm" data-prc-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="prc-fields">${["paid", "held"].map(k => `<label class="prc-mini">${k === "paid" ? "Paid ($)" : "Depreciation held ($)"}<input inputmode="decimal" class="field-input" data-prc-id="${e(x.id)}" data-prc-field="${k}" value="${cents(x[k])}"></label>`).join("")}
        <label class="prc-mini prc-check"><input type="checkbox" data-prc-id="${e(x.id)}" data-prc-field="replaced"${x.replaced ? " checked" : ""}> Replaced</label></div></li>`).join("") || `<li class="prc-empty">None yet.</li>`}</ul>
    <div class="prc-add"><input class="field-input" id="prcWhat" placeholder="Item" aria-label="Item"><input class="field-input prc-short" id="prcAge" inputmode="decimal" placeholder="Age (yrs)" aria-label="Age in years">
      <input class="field-input prc-short" id="prcCost" inputmode="decimal" placeholder="Cost $" aria-label="What it cost"><input class="field-input prc-short" id="prcRcv" inputmode="decimal" placeholder="Replace $" aria-label="Replacement cost"><button type="button" class="btn btn-sm" data-prc-act="item">Add</button></div>
    <div class="prc-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the policy and declarations page, photos and video of the damage, estimates, receipts and the insurer's letters."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="prc-files" aria-label="Insurance claim documents"></label></div>
    <div class="prc-actions"><button type="button" class="btn btn-primary" data-prc-doc="proof">Draft: proof of loss</button><button type="button" class="btn" data-prc-doc="file">Draft: claim file request</button>
      ${A.appraisal ? `<button type="button" class="btn" data-prc-doc="appraisal">Draft: appraisal demand</button>` : ""}<button type="button" class="btn" data-prc-doc="complaint">Draft: insurance department complaint</button></div>
    <div class="prc-links"><button type="button" class="btn-link" data-prc-open="damages">Damages</button><button type="button" class="btn-link" data-prc-open="deadlines">Deadlines</button></div>
    <div class="prc-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPropertyClaim = async function openPropertyClaim() {
  const P = PropertyClaim, wrap = document.createElement("div");
  wrap.className = "property-claim";
  const draw = () => renderPropertyClaim(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target, val = x.type === "checkbox" ? x.checked : x.value;
    if (x.matches(".prc-files")) { const n = await addPropertyClaimDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.prcId) done(P.updateItem(caseData, x.dataset.prcId, { [x.dataset.prcField]: val }));
    else if (x.dataset.prc) done(P.set(caseData, { [x.dataset.prc]: val }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.prcAct === "item") {
      const r = P.addItem(caseData, { what: v("prcWhat"), age: v("prcAge"), cost: v("prcCost"), rcv: v("prcRcv") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.prcDel) done(P.removeItem(caseData, b.dataset.prcDel));
    else if (b.dataset.prcDoc) { const r = draftPropertyClaimDoc(b.dataset.prcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.prcOpen) { wrap.closest("dialog")?.close(); ({ damages: () => openDamages?.(), deadlines: () => openDeadlines?.() })[b.dataset.prcOpen]?.(); }
  });
  await openDialog({ title: "Home or renters insurance claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
