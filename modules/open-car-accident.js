// Function Module: Car accident, property damage (#855). The crash, the other driver and insurers, damages, witnesses,
// the time limit and the demand, with drafts. Logic in car-accident.js.
window.cwrEsc = function cwrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the claim letter to the other insurer ("claim"), the demand letter ("demand") or the small claims statement ("smallclaims") */
window.draftCarAccidentDoc = function draftCarAccidentDoc(which = "demand") {
  const C = CarAccident;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "claim" ? ["letter", "Property damage claim letter to the other driver's insurer", C.claimLetterHtml(caseData, { name })]
    : which === "demand" ? ["letter", "Demand for payment of car damage", C.demandHtml(caseData, { name })]
    : which === "smallclaims" ? ["complaint", "Small claims statement of claim: car damage", C.smallClaimsHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is claim, demand or smallclaims." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderCarAccident = function renderCarAccident(wrap) {
  const C = CarAccident, e = cwrEsc, t = C.read(caseData), d = C.dates(caseData), tot = C.totals(caseData);
  const states = Object.keys(window.Limitations?.LIMITS || {});
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-cwr="${k}" value="${e(k === "offer" ? (t.offer ? (t.offer / 100).toFixed(2) : "") : t[k])}"></label>`;
  const chk = (k, label) => `<label class="cwr-check"><input type="checkbox" data-cwr="${k}"${t[k] ? " checked" : ""}> ${label}</label>`;
  wrap.innerHTML = `
    ${d.limitBy ? `<p class="cwr-due">Time limit to sue for the car damage: ${e(d.limitBy)}${d.cite ? ` <small>(${e(d.years)} years, ${e(d.cite)})</small>` : ""}</p>` : ""}
    <h4 class="cwr-first">The accident</h4>
    <div class="cwr-grid">
      ${inp("date", "Date", "date")}
      <label>State <select class="field-input" data-cwr="state"><option value="">—</option>${states.map(s => `<option value="${s}"${t.state === s ? " selected" : ""}>${s}</option>`).join("")}</select></label>
      ${inp("place", "Where")}${inp("reportNumber", "Police report number")}${inp("policeAgency", "Police agency")}</div>
    <div class="cwr-checks">${chk("injured", "Someone was hurt")}${chk("uninsured", "The other driver had no insurance")}${chk("collision", "I have collision coverage")}</div>
    <h4>The other driver and the insurers</h4>
    <div class="cwr-grid">
      ${inp("otherDriver", "Other driver")}${inp("otherPlate", "Their plate")}${inp("otherInsurer", "Their insurer")}${inp("otherClaimNumber", "Claim number")}${inp("otherAdjuster", "Adjuster")}
      ${inp("myInsurer", "My insurer")}${inp("myClaimNumber", "My claim number")}</div>
    <h4>Damages</h4>
    <ul class="cwr-list">${t.damages.map(x => `<li><span><strong>${e(C.KINDS[x.kind])}:</strong> ${e(C.money(x.amount))}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-cwr-remove="damages" data-id="${e(x.id)}" aria-label="Remove ${e(C.KINDS[x.kind])}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Add the repair estimate, rental, towing and anything else the crash cost you.</li>'}</ul>
    ${tot.total ? `<p class="cwr-total">Total: <strong>${e(C.money(tot.total))}</strong></p>` : ""}
    <div class="cwr-add" data-list="damage">
      <select class="field-input" data-new="kind" aria-label="Kind of damage">${Object.entries(C.KINDS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" inputmode="decimal" data-new="amount" placeholder="Amount ($)" aria-label="Amount in dollars">
      <input class="field-input cwr-span" data-new="note" placeholder="Note (shop name, dates)" aria-label="Note">
      <button type="button" class="btn" data-cwr-add="damage">Add damage</button></div>
    <h4>Witnesses</h4>
    <ul class="cwr-list">${t.witnesses.map(x => `<li><span><strong>${e(x.name)}</strong>${x.contact ? ` · ${e(x.contact)}` : ""}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-cwr-remove="witnesses" data-id="${e(x.id)}" aria-label="Remove ${e(x.name)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="cwr-add" data-list="witness">
      <input class="field-input" data-new="name" placeholder="Name" aria-label="Witness name">
      <input class="field-input" data-new="contact" placeholder="Phone or email" aria-label="Witness contact">
      <input class="field-input cwr-span" data-new="note" placeholder="What they saw" aria-label="What they saw">
      <button type="button" class="btn" data-cwr-add="witness">Add witness</button></div>
    <h4>The claim</h4>
    <div class="cwr-grid">
      ${inp("claimFiledOn", "Claim opened", "date")}${inp("demandSentOn", "Demand sent", "date")}
      <label>Days to answer <input inputmode="numeric" class="field-input" data-cwr="demandDays" value="${e(t.demandDays)}"></label>
      <label>Their answer <select class="field-input" data-cwr="status"><option value="">—</option>${Object.entries(C.STATUS).map(([k, l]) => `<option value="${k}"${t.status === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${t.status === "offered" ? inp("offer", "Offer ($)", "num") : ""}</div>
    <div class="cwr-actions">
      <button type="button" class="btn" data-cwr-doc="claim">Draft: claim letter to their insurer</button>
      <button type="button" class="btn btn-primary" data-cwr-doc="demand">Draft: demand letter</button>
      <button type="button" class="btn" data-cwr-doc="smallclaims">Draft: small claims statement</button>
    </div>
    <div class="cwr-links">
      <button type="button" class="btn-link" data-cwr-open="insurance">My own insurer is the problem: Insurance claim</button>
      <button type="button" class="btn-link" data-cwr-open="smallclaims">Small claims</button>
    </div>
    <div class="cwr-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCarAccident = async function openCarAccident() {
  const C = CarAccident, wrap = document.createElement("div");
  wrap.className = "car-accident";
  const draw = () => renderCarAccident(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.cwr) done(C.set(caseData, { [x.dataset.cwr]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.cwrAdd) {
      const f = {}; wrap.querySelectorAll(`.cwr-add[data-list="${b.dataset.cwrAdd}"] [data-new]`).forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.cwrAdd === "damage" ? C.addDamage(caseData, f) : C.addWitness(caseData, f));
    } else if (b.dataset.cwrRemove) done(C.remove(caseData, b.dataset.cwrRemove, b.dataset.id));
    else if (b.dataset.cwrDoc) { const r = draftCarAccidentDoc(b.dataset.cwrDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cwrOpen) { wrap.closest("dialog")?.close(); b.dataset.cwrOpen === "insurance" ? openInsuranceClaim?.() : openSmallClaims?.(); }
  });
  await openDialog({ title: "Car accident damage", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
