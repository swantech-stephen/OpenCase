// Enforce a court order (#544): the window to track an order's requirements and the other side's failures with
// proof, record conferral, and draft the motion to enforce or for contempt with a proposed order. Logic in
// enforce-orders.js.
const enEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Run a change to the tracked orders and save; returns the change's result */
window.changeEnforcement = function changeEnforcement(fn, ...args) {
  const r = EnforceOrders[fn](caseData, ...args);
  if (!r.error) saveCaseState();
  return r;
};

window.draftEnforcementMotion = function draftEnforcementMotion(orderId, { kind = "enforce", complyDays = 14 } = {}) {
  const o = EnforceOrders.get(caseData, orderId);
  if (!o) return { error: `No order "${orderId}".` };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const opts = { kind, complyDays, filer: ctx.activeParty, other: ctx.opposingParty };
  const title = kind === "contempt" ? "MOTION FOR CONTEMPT AND TO ENFORCE ORDER" : "MOTION TO ENFORCE ORDER";
  const style = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;";
  createDraft("proposed-order", "Proposed Order",
    `<div data-template="proposed-order" style="${style}">${chrome.courtHeader(ctx)}${chrome.caption(ctx, "[PROPOSED] ORDER")}${chrome.titleBlock("[PROPOSED] ORDER")}${EnforceOrders.proposedOrderBody(caseData, o.id, opts)}</div>`);
  const order = caseData.drafts[0];
  createDraft("motion-enforce", kind === "contempt" ? "Motion for Contempt" : "Motion to Enforce Order",
    `<div data-template="motion-enforce" style="${style}">${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${EnforceOrders.motionBody(caseData, o.id, opts)}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, kind === "contempt" ? "Motion for Contempt and to Enforce Order" : "Motion to Enforce Order")}</div>`);
  saveCaseState();
  return { motion: caseData.drafts[0], proposedOrder: order, status: EnforceOrders.status(caseData, o.id) };
};

window.openEnforceOrders = function openEnforceOrders(orderId) {
  const E = EnforceOrders;
  const wrap = document.createElement("div");
  wrap.className = "en";
  let current = orderId || (E.list(caseData)[0] && E.list(caseData)[0].id) || "";
  let kind = "enforce";
  const docs = () => CaseDocs.all(caseData).map(d => ({ id: String(d.id), name: d.name || d.id }));
  const docOptions = (selected, blank = "None") => `<option value="">${enEsc(blank)}</option>${(() => {
    const sug = new Set(E.suggestedOrders(caseData).map(d => d.id));
    return docs().sort((a, b) => (sug.has(b.id) ? 1 : 0) - (sug.has(a.id) ? 1 : 0)).map(d => `<option value="${enEsc(d.id)}" ${d.id === selected ? "selected" : ""}>${enEsc(d.id)}: ${enEsc(d.name)}${sug.has(d.id) ? " (looks like an order)" : ""}</option>`).join("");
  })()}`;
  const run = (fn, ...args) => { const r = changeEnforcement(fn, ...args); if (r.error) notify(r.error, "error"); else draw(); return r; };

  const draw = () => {
    const orders = E.list(caseData);
    if (current && !E.get(caseData, current)) current = orders[0] ? orders[0].id : "";
    const o = current ? E.get(caseData, current) : null;
    const st = o ? E.status(caseData, o.id) : null;
    wrap.innerHTML = `<p class="field-hint">${enEsc(E.CHECK)}</p>
      ${orders.length ? `<label class="en-pick">Order <select class="field-input en-order">${orders.map(x => `<option value="${enEsc(x.id)}" ${x.id === current ? "selected" : ""}>${enEsc(x.title)}</option>`).join("")}</select></label>` : ""}
      <details class="en-new" ${orders.length ? "" : "open"}><summary>Add an order the other side isn't following</summary>
        <div class="en-grid">
          <label>What the order is called <input class="field-input en-new-title" placeholder="Order granting motion to compel"></label>
          <label>The order in your documents <select class="field-input en-new-doc">${docOptions("")}</select></label>
          <label>Entered on <input type="date" class="field-input en-new-on"></label>
          <label class="en-check"><input type="checkbox" class="en-new-discovery"> It's about discovery</label>
        </div>
        <button type="button" class="btn en-add-order">Add the order</button>
      </details>
      ${o ? `<section class="en-order-box">
        <div class="en-grid">
          <label>Entered on <input type="date" class="field-input en-on" value="${enEsc(o.enteredOn)}"></label>
          <label>The order in your documents <select class="field-input en-doc">${docOptions(o.docId)}</select></label>
          <label class="en-check"><input type="checkbox" class="en-discovery" ${o.discovery ? "checked" : ""}> It's about discovery</label>
        </div>
        <h4>What the order required</h4>
        ${(o.requirements || []).map(r => `<div class="en-req en-${enEsc(r.status)}" data-req="${enEsc(r.id)}">
          <div class="en-req-head">
            <strong>${enEsc(r.text)}</strong>${r.dueOn ? ` <span class="en-due">by ${enEsc(r.dueOn)}</span>` : ""}
            <select class="field-input en-status" aria-label="Status">${E.STATUSES.map(s => `<option value="${s}" ${s === r.status ? "selected" : ""}>${enEsc(E.STATUS_LABEL[s])}</option>`).join("")}</select>
            <button type="button" class="en-x en-del-req" title="Remove" aria-label="Remove this requirement">×</button>
          </div>
          ${(r.violations || []).length ? `<ul class="en-viol">${r.violations.map(v => `<li>${v.on ? `<span class="en-due">${enEsc(v.on)}</span> ` : ""}${enEsc(v.text)}${v.evidence.length ? ` <em>Proof: ${v.evidence.map(enEsc).join(", ")}</em>` : ` <em class="en-noproof">no proof attached</em>`} <button type="button" class="en-x en-del-viol" data-viol="${enEsc(v.id)}" aria-label="Remove this entry">×</button></li>`).join("")}</ul>` : ""}
          <details class="en-log"><summary>Log what they did or didn't do</summary>
            <div class="en-grid">
              <label>On <input type="date" class="field-input en-v-on"></label>
              <label>What happened <input class="field-input en-v-text" placeholder="No documents were produced by the deadline"></label>
              <label>Proof <select class="field-input en-v-proof" multiple size="3">${docs().map(d => `<option value="${enEsc(d.id)}">${enEsc(d.id)}: ${enEsc(d.name)}</option>`).join("")}</select></label>
            </div>
            <button type="button" class="btn en-log-btn">Log it</button>
          </details>
        </div>`).join("") || `<p class="field-hint">Nothing listed yet. Add each thing the order told them to do, one at a time.</p>`}
        <div class="en-grid en-add-req">
          <label>The order required <input class="field-input en-r-text" placeholder="Produce all text messages with the property manager"></label>
          <label>By <input type="date" class="field-input en-r-due"></label>
          <button type="button" class="btn en-add-req-btn">Add</button>
        </div>
        <details class="en-confer" ${st.conferralNeeded || (o.conferral && o.conferral.on) ? "open" : ""}><summary>Asking them to comply first${st.conferralNeeded ? " (your court's rules call for this)" : ""}</summary>
          <div class="en-grid">
            <label>On <input type="date" class="field-input en-c-on" value="${enEsc(o.conferral && o.conferral.on)}"></label>
            <label>How <input class="field-input en-c-how" value="${enEsc(o.conferral && o.conferral.how)}" placeholder="letter and phone call"></label>
            <label>What they said <input class="field-input en-c-result" value="${enEsc(o.conferral && o.conferral.result)}"></label>
          </div>
        </details>
        ${st.gaps.length ? `<div class="en-gaps"><h4>Before you file</h4><ul>${st.gaps.map(g => `<li>${enEsc(g)}</li>`).join("")}</ul></div>` : `<p class="en-ready">Ready to draft.</p>`}
        <div class="en-kind" role="radiogroup" aria-label="Which motion">
          <label class="en-check"><input type="radio" name="enKind" value="enforce" ${kind === "enforce" ? "checked" : ""}> Motion to enforce: ask the court to order compliance by a date</label>
          <label class="en-check"><input type="radio" name="enKind" value="contempt" ${kind === "contempt" ? "checked" : ""}> Motion for contempt: also ask for a finding of contempt and a sanction until they comply</label>
          <label>Days to comply <input type="number" class="field-input en-days" min="1" max="90" value="14"></label>
        </div>
        <p><button type="button" class="btn en-del-order">Stop tracking this order</button></p>
      </section>` : ""}`;

    const q = s => wrap.querySelector(s);
    q(".en-order")?.addEventListener("change", e => { current = e.target.value; draw(); });
    q(".en-add-order").addEventListener("click", () => {
      const r = run("addOrder", { title: q(".en-new-title").value, docId: q(".en-new-doc").value, enteredOn: q(".en-new-on").value, discovery: q(".en-new-discovery").checked });
      if (!r.error) { current = r.order.id; draw(); }
    });
    if (!o) return;
    const setO = fields => { const r = changeEnforcement("setOrder", o.id, fields); if (r.error) notify(r.error, "error"); draw(); };
    q(".en-on").addEventListener("change", e => setO({ enteredOn: e.target.value }));
    q(".en-doc").addEventListener("change", e => setO({ docId: e.target.value }));
    q(".en-discovery").addEventListener("change", e => setO({ discovery: e.target.checked }));
    const conferral = () => setO({ conferral: { on: q(".en-c-on").value, how: q(".en-c-how").value, result: q(".en-c-result").value } });
    [".en-c-on", ".en-c-how", ".en-c-result"].forEach(s => q(s).addEventListener("change", conferral));
    wrap.querySelectorAll(".en-req").forEach(box => {
      const id = box.dataset.req;
      box.querySelector(".en-status").addEventListener("change", e => run("setRequirement", o.id, id, { status: e.target.value }));
      box.querySelector(".en-del-req").addEventListener("click", () => run("removeRequirement", o.id, id));
      box.querySelectorAll(".en-del-viol").forEach(b => b.addEventListener("click", () => run("removeViolation", o.id, id, b.dataset.viol)));
      box.querySelector(".en-log-btn").addEventListener("click", () => run("logViolation", o.id, id, {
        on: box.querySelector(".en-v-on").value, text: box.querySelector(".en-v-text").value,
        evidence: [...box.querySelector(".en-v-proof").selectedOptions].map(x => x.value)
      }));
    });
    q(".en-add-req-btn").addEventListener("click", () => run("addRequirement", o.id, { text: q(".en-r-text").value, dueOn: q(".en-r-due").value }));
    wrap.querySelectorAll("[name=enKind]").forEach(r => r.addEventListener("change", () => { kind = r.value; }));
    q(".en-del-order").addEventListener("click", () => run("removeOrder", o.id));
    wrap.querySelectorAll("input:not([type=checkbox]):not([type=radio])").forEach(i => i.addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); }));
  };

  openDialog({
    title: "Enforce a court order",
    content: wrap,
    actions: [{ label: "Close", value: "cancel" }, { label: "Draft the motion and proposed order", value: "draft", variant: "primary" }]
  }).then(v => {
    if (v !== "draft") return;
    if (!current) return notify("Add the order first.", "error");
    const days = Number(wrap.querySelector(".en-days")?.value) || 14;
    const r = draftEnforcementMotion(current, { kind, complyDays: days });
    if (r.error) return notify(r.error, "error");
    notify(r.status.gaps.length ? `Drafted. Fill the highlighted [slots]; still missing: ${r.status.gaps[0]}` : "Drafted the motion and the proposed order. Fill any highlighted [slots] before filing.", "success");
  });
  draw();
};
