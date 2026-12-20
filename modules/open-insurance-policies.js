// Function Module: Insurance policies (#1110). Every policy with its declarations page, renewal and claims, and a
// one-page summary. Logic in insurance-policies.js.
window.ipExhibitLabel = function ipExhibitLabel(uid) { const ex = CaseDocs.exhibits(caseData).find(e => journalExhibitUid(e) === uid); return ex ? (/^exhibit\b/i.test(String(ex.id)) ? String(ex.id) : `Ex. ${ex.id}`) : ""; };

window.draftInsuranceSummary = function draftInsuranceSummary() {
  const title = "Insurance policies";
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${InsurancePolicies.summaryHtml(caseData, { exhibitId: ipExhibitLabel })}</div>`);
  saveCaseState();
  return { title };
};

/** Uploads a declarations page and attaches it to the policy */
window.addPolicyDeclarations = async function addPolicyDeclarations(policyId, files) {
  if (!files?.length) return null;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, InsurancePolicies.TAG);
  if (added[0]) InsurancePolicies.update(caseData, policyId, { decUid: journalExhibitUid(added[0]) });
  saveCaseState(); renderAll();
  return added[0] || null;
};

window.renderInsurancePolicies = function renderInsurancePolicies(wrap, pick, view = {}) {
  const I = InsurancePolicies, e = esc, ps = I.list(caseData), p = ps.find(x => x.id === pick), t = I.totals(caseData);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  let editor = "";
  if (p) {
    const f = (k, l, type) => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="decimal"' : ""} class="field-input" data-ipf="${k}" value="${e(["premium", "deductible"].includes(k) ? (p[k] ? (p[k] / 100).toFixed(2) : "") : p[k])}"></label>`;
    editor = `<div class="ip-editor">
      <div class="ip-grid"><label>Kind <select class="field-input" data-ipf="kind">${opts(I.KINDS, p.kind)}</select></label>${f("carrier", "Company")}${f("number", "Policy number")}${f("covers", "What it covers (address, vehicle, person)")}${f("agent", "Agent")}${f("agentContact", "Agent phone or email")}${f("premium", "Premium ($)", "num")}${f("every", "Renews every (months)", "num")}${f("renewsOn", "Renews or ends", "date")}${f("deductible", "Deductible ($)", "num")}${f("cancelledOn", "Cancelled on", "date")}</div>
      <label class="ip-limits">Limits, as the declarations page states them <textarea class="field-input" rows="3" data-ipf="limits">${e(p.limits)}</textarea></label>
      <div class="ip-row">${p.decUid ? `<span>Declarations page: <strong>${e(ipExhibitLabel(p.decUid) || "attached")}</strong></span>` : ""}<label class="btn btn-sm">${p.decUid ? "Replace" : "Add"} declarations page<input type="file" accept="application/pdf,image/*" hidden class="ip-dec" aria-label="Declarations page"></label><button type="button" class="btn btn-sm" data-ip-act="renewed">Renewed</button><button type="button" class="btn btn-sm" data-ip-del="${e(p.id)}">Remove policy</button></div>
      ${renderInsuranceDec(p, view)}
      <h4>Claims</h4>
      <ul class="ip-list">${(p.claims || []).map(c => `<li><span><strong>${e(c.on)}</strong> · ${e(c.what)}${c.number ? ` · #${e(c.number)}` : ""}${c.amount ? ` · ${e(I.money(c.amount))}` : ""}</span><select class="field-input" data-ip-claim="${e(c.id)}" aria-label="Status of ${e(c.what)}">${opts(I.CLAIM_STATUS, c.status)}</select></li>`).join("") || `<li class="ip-empty">None yet.</li>`}</ul>
      <div class="ip-add"><input type="date" class="field-input" id="ipcOn" aria-label="Claim date"><input class="field-input" id="ipcWhat" placeholder="What happened" aria-label="Claim for"><input class="field-input" id="ipcNo" placeholder="Claim number" aria-label="Claim number"><button type="button" class="btn btn-sm" data-ip-act="claim">Add claim</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Every policy in one place, with its declarations page. What's covered is whatever the policy says; this shows what you entered.</p>
    ${ps.length ? renderWhichPolicy(view) : ""}
    <p class="ip-summary">${t.policies} polic${t.policies === 1 ? "y" : "ies"} · about ${e(I.money(t.yearlyPremium))} a year${t.openClaims ? ` · ${t.openClaims} open claim${t.openClaims === 1 ? "" : "s"}` : ""}</p>
    <ul class="ip-list">${ps.map(x => `<li class="${x.id === pick ? "ip-picked" : ""}${x.cancelledOn ? " ip-cancelled" : ""}"><button type="button" class="btn-link" data-ip-pick="${e(x.id)}">${e(I.KINDS[x.kind])}: ${e(x.carrier)}</button><span>${x.cancelledOn ? `cancelled ${e(x.cancelledOn)}` : x.renewsOn ? `renews ${e(x.renewsOn)}` : ""}</span></li>`).join("") || `<li class="ip-empty">No policies yet.</li>`}</ul>
    <div class="ip-add"><select class="field-input" id="ipKind" aria-label="Policy kind">${opts(I.KINDS, "home")}</select><input class="field-input" id="ipCarrier" placeholder="Insurance company" aria-label="Insurance company"><button type="button" class="btn btn-sm" data-ip-act="add">Add policy</button><button type="button" class="btn btn-sm" data-ip-act="print"${ps.length ? "" : " disabled"}>Print summary</button></div>
    ${editor}
    <div class="ip-warn">${I.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openInsurancePolicies = async function openInsurancePolicies() {
  const I = InsurancePolicies, wrap = document.createElement("div");
  wrap.className = "insurance-policies";
  let pick = I.list(caseData)[0]?.id || "";
  const view = {};
  const draw = () => renderInsurancePolicies(wrap, pick, view);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); renderDeadlines?.(); draw(); return true; };
  draw();
  wireInsuranceDec(wrap, view, () => pick, draw);
  wrap.addEventListener("change", async ev => {
    const el = ev.target;
    if (el.matches(".ip-dec")) { await addPolicyDeclarations(pick, el.files); draw(); return; }
    if (el.dataset.ipClaim) done(I.updateClaim(caseData, el.dataset.ipClaim, { status: el.value }));
    else if (el.dataset.ipf) done(I.update(caseData, pick, { [el.dataset.ipf]: el.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value, act = b.dataset.ipAct;
    if (act === "add") { const r = I.add(caseData, { kind: v("ipKind"), carrier: v("ipCarrier") }); if (r.policy) pick = r.policy.id; done(r); }
    else if (act === "renewed") { const r = I.renewed(caseData, pick); if (done(r)) notify(`Next renewal ${r.policy.renewsOn}.`, "success"); }
    else if (act === "claim") done(I.addClaim(caseData, pick, { on: v("ipcOn"), what: v("ipcWhat"), number: v("ipcNo") }));
    else if (act === "print") { const r = draftInsuranceSummary(); notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ipPick) { pick = b.dataset.ipPick; view.decPick = null; draw(); }
    else if (b.dataset.ipDel) { if (done(I.remove(caseData, b.dataset.ipDel))) { pick = I.list(caseData)[0]?.id || ""; draw(); } }
  });
  await openDialog({ title: "Insurance policies", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
