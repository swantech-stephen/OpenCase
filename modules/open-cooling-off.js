// Function Module: Cancel in the cooling-off period (#929). What was bought, when, the deadline to cancel, the
// refund and drafts. Logic in cooling-off.js.
window.cofEsc = function cofEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the cancellation notice ("notice") or the refund demand ("refund") */
window.draftCoolingOffDoc = function draftCoolingOffDoc(which = "notice") {
  const C = CoolingOff;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "notice" ? [C.read(caseData).kind === "loan" ? "Notice of rescission" : "Notice of cancellation", C.noticeHtml(caseData, { name })]
    : which === "refund" ? ["Demand for refund after cancellation", C.refundHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is notice or refund." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderCoolingOff = function renderCoolingOff(wrap) {
  const C = CoolingOff, e = cofEsc, t = C.read(caseData), R = C.rule(caseData), D = C.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-cof="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k] || "")}"></label>`;
  const sel = (k, label, list, blank) => `<label>${label} <select class="field-input" data-cof="${k}">${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(list).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const form = `<label>Did they give me a cancellation form? <select class="field-input" data-cof="gotForm"><option value=""${t.gotForm === null ? " selected" : ""}>Not sure</option><option value="true"${t.gotForm === true ? " selected" : ""}>Yes</option><option value="false"${t.gotForm === false ? " selected" : ""}>No</option></select></label>`;
  const own = !R || (t.kind !== "door" && t.kind !== "loan" && !(t.kind === "timeshare" && C.TIMESHARE[t.state]));
  wrap.innerHTML = `
    <h4 class="cof-first">What I signed</h4>
    <div class="cof-grid">${sel("kind", "Kind", C.KINDS)}${inp("seller", t.kind === "loan" ? "Lender" : "Seller")}${inp("item", "What it was for")}${inp("price", "Price ($)", "num")}${inp("state", "State (two letters)")}
      ${inp("signedOn", "Signed on", "date")}${t.kind === "car" ? "" : inp("noticeOn", t.kind === "loan" ? "Got the rescission notice and disclosures (if later)" : "Got the cancellation form or disclosures (if later)", "date")}${t.kind === "door" || t.kind === "loan" ? form : ""}
      ${own && t.kind !== "car" ? `${inp("days", "Days to cancel (from the contract)")}${sel("dayType", "Counted in", C.DAY_TYPES)}` : ""}</div>
    <div class="cof-info">${R ? `<div class="cof-rule"><strong>${R.days} ${R.dayType === "business" ? "business" : "calendar"} days</strong>${R.cite ? ` <span class="cof-cite">${e(R.cite)}</span>` : ""}<p>${e(R.note)}</p></div>` : ""}
      ${D.cancelBy ? `<p class="cof-due${D.expired ? " cof-late" : ""}">${D.extended ? "Right to cancel may last until about" : D.expired ? "The period ended" : "Cancel by midnight"} <strong>${e(D.cancelBy)}</strong></p>` : ""}
      ${D.refundBy ? `<p class="cof-due${D.refundLate ? " cof-late" : ""}">Refund due by <strong>${e(D.refundBy)}</strong></p>` : ""}</div>
    ${t.kind === "car" ? "" : `<h4>Cancelling</h4>
    <div class="cof-grid">${inp("cancelSentOn", "I sent the cancellation", "date")}${sel("method", "How", C.METHODS, "Choose")}${inp("proof", "Proof (tracking number, email subject)")}${inp("refundOn", "Refund received", "date")}</div>
    <div class="cof-actions">
      <button type="button" class="btn btn-primary" data-cof-doc="notice">Draft: ${t.kind === "loan" ? "notice of rescission" : "cancellation notice"}</button>
      <button type="button" class="btn" data-cof-doc="refund">Draft: demand my refund</button></div>`}
    <div class="cof-links">
      <button type="button" class="btn-link" data-cof-open="subscription">Subscription won't cancel</button>
      <button type="button" class="btn-link" data-cof-open="scam">Scam or fraud loss</button></div>
    <div class="cof-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCoolingOff = async function openCoolingOff() {
  const C = CoolingOff, wrap = document.createElement("div");
  wrap.className = "cooling-off";
  const draw = () => renderCoolingOff(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderCoolingOff(fresh);
    ["cof-info", "cof-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.cof && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") C.set(caseData, { [x.dataset.cof]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (!x.dataset.cof) return;
    // the state and the number of days change which rule applies, so redraw for those too
    done(C.set(caseData, { [x.dataset.cof]: x.value }), x.tagName !== "INPUT" || x.dataset.cof === "state" || x.dataset.cof === "days");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.cofDoc) { const r = draftCoolingOffDoc(b.dataset.cofDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cofOpen) { wrap.closest("dialog")?.close(); ({ subscription: () => openSubscriptionCancel?.(), scam: () => openScamLoss?.() })[b.dataset.cofOpen]?.(); }
  });
  await openDialog({ title: "Cancel in the cooling-off period", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
