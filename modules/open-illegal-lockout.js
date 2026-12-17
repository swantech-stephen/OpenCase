// Function Module: Illegal lockout (#872). What the landlord did, the calls, the demand, a hearing, losses and
// drafts. Logic in illegal-lockout.js.
window.ilkEsc = function ilkEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the demand ("demand"), the emergency motion worksheet ("motion") or the damages list ("damages") */
window.draftIllegalLockoutDoc = function draftIllegalLockoutDoc(which = "demand") {
  const L = IllegalLockout;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "demand" ? ["letter", "Demand to restore access", L.demandHtml(caseData, { name })]
    : which === "motion" ? ["motion", "Worksheet: emergency motion to restore possession", L.motionHtml(caseData, { name })]
    : which === "damages" ? ["complaint", "Losses from the lockout", L.damagesHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is demand, motion or damages." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderIllegalLockout = function renderIllegalLockout(wrap) {
  const L = IllegalLockout, e = ilkEsc, t = L.read(caseData), d = L.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "number" ? ' type="number" min="1" max="240"' : ""} class="field-input" data-ilk="${k}" value="${e(t[k])}"></label>`;
  const chk = (k, label) => `<label class="ilk-check"><input type="checkbox" data-ilk="${k}"${t[k] ? " checked" : ""}> ${e(label)}</label>`;
  wrap.innerHTML = `
    ${t.hearingOn ? `<p class="ilk-due">Hearing ${e(t.hearingOn)}</p>` : d.demandAnswerBy && !t.restoredOn ? `<p class="ilk-due">Access back by ${e(d.demandAnswerBy)}</p>` : ""}
    <div class="ilk-grid">${inp("happenedOn", "Date it happened", "date")}${inp("landlord", "Landlord")}${inp("address", "Rental address")}
      <label>Court order? <select class="field-input" data-ilk="courtOrder"><option value="">—</option>${Object.entries(L.ORDER).map(([v, l]) => `<option value="${v}"${t.courtOrder === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label></div>
    <div class="ilk-checks">${chk("locks", "Changed the locks or kept me out")}${chk("belongings", "Removed my belongings")}${chk("utilities", "Shut off water, power, gas or heat")}${chk("threats", "Threatened me")}</div>
    <div class="ilk-grid">${t.utilities ? inp("shutOff", "What was shut off") : ""}${t.belongings ? inp("taken", "What was taken") : ""}${inp("stayingAt", "Where you're staying now")}</div>
    <h4>Steps taken</h4>
    <div class="ilk-grid">${inp("policeCalledOn", "Police called", "date")}${inp("policeReport", "Report number")}${t.utilities ? inp("utilityCalledOn", "Utility called", "date") : ""}
      ${inp("demandSentOn", "Demand sent", "date")}${inp("demandHours", "Hours to fix it", "number")}${inp("hearingOn", "Hearing", "date")}${inp("restoredOn", "Access restored", "date")}</div>
    <h4>Losses</h4>
    <ul class="ilk-list">${t.losses.map(x => `<li><span>${e(x.what)} · <strong>${x.amount ? e(L.money(x.amount)) : "no amount"}</strong></span><button type="button" class="btn btn-sm" data-ilk-remove="${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Add a hotel, spoiled food, storage, missing or damaged things, lost wages.</li>'}</ul>
    ${t.losses.length ? `<p class="ilk-total">Total: ${e(L.money(L.total(caseData)))}</p>` : ""}
    <div class="ilk-add"><input class="field-input" data-new="what" placeholder="Loss" aria-label="Loss"><input class="field-input" data-new="amount" placeholder="Amount ($)" aria-label="Amount in dollars"><button type="button" class="btn" data-ilk-add>Add loss</button></div>
    <div class="ilk-actions">
      <button type="button" class="btn btn-primary" data-ilk-doc="demand">Draft: demand to restore access</button>
      <button type="button" class="btn" data-ilk-doc="motion">Draft: emergency motion worksheet</button>
      <button type="button" class="btn" data-ilk-doc="damages">Draft: list of losses</button>
      <button type="button" class="btn-link" data-ilk-open="emergency">Emergency relief</button>
      <button type="button" class="btn-link" data-ilk-open="eviction">Eviction</button>
      <button type="button" class="btn-link" data-ilk-open="small">Small claims</button>
    </div>
    <div class="ilk-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openIllegalLockout = async function openIllegalLockout() {
  const L = IllegalLockout, wrap = document.createElement("div");
  wrap.className = "illegal-lockout";
  const draw = () => renderIllegalLockout(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.ilk) done(L.set(caseData, { [x.dataset.ilk]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ilkDoc) { const r = draftIllegalLockoutDoc(b.dataset.ilkDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("ilkAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".ilk-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(L.addLoss(caseData, f)); }
    else if (b.dataset.ilkRemove) done(L.removeLoss(caseData, b.dataset.ilkRemove));
    else if (b.dataset.ilkOpen) {
      wrap.closest("dialog")?.close();
      ({ emergency: () => openEmergencyRelief?.(), eviction: () => openEviction?.(), small: () => openSmallClaims?.() })[b.dataset.ilkOpen]();
    }
  });
  await openDialog({ title: "Locked out by a landlord", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
