// Function Module: Premises and dog-bite injury (#891). What happened, the owner and insurer, losses, witnesses,
// the time limit and the demand, with drafts. Logic in premises-injury.js.
window.pmiEsc = function pmiEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the notice of claim ("notice"), the request to keep video and records ("preserve") or the demand letter ("demand") */
window.draftPremisesInjuryDoc = function draftPremisesInjuryDoc(which = "demand") {
  const P = PremisesInjury;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "notice" ? ["letter", "Notice of injury claim", P.noticeHtml(caseData, { name })]
    : which === "preserve" ? ["letter", "Request to keep video and records", P.preserveHtml(caseData, { name })]
    : which === "demand" ? ["letter", "Demand for payment of injury claim", P.demandHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is notice, preserve or demand." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderPremisesInjury = function renderPremisesInjury(wrap) {
  const P = PremisesInjury, e = pmiEsc, t = P.read(caseData), d = P.dates(caseData), tot = P.totals(caseData);
  const states = Object.keys(window.Limitations?.LIMITS || {});
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-pmi="${k}" value="${e(k === "offer" ? (t.offer ? (t.offer / 100).toFixed(2) : "") : t[k])}"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-pmi="${k}"><option value="">—</option>${Object.entries(opts).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const dog = t.kind === "dog";
  wrap.innerHTML = `
    ${d.limitBy ? `<p class="pmi-due">Time limit to sue for the injury: ${e(d.limitBy)}${d.cite ? ` <small>(${e(d.years)} years, ${e(d.cite)})</small>` : ""}</p>` : ""}
    <h4 class="pmi-first">What happened</h4>
    <div class="pmi-grid">
      <label>Kind <select class="field-input" data-pmi="kind">${Object.entries(P.KIND).map(([o, l]) => `<option value="${o}"${t.kind === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("date", "Date", "date")}
      <label>State <select class="field-input" data-pmi="state"><option value="">—</option>${states.map(s => `<option value="${s}"${t.state === s ? " selected" : ""}>${s}</option>`).join("")}</select></label>
      ${inp("place", "Where")}
      ${dog ? `${inp("dogOwner", "Dog's owner")}${inp("dogDescription", "The dog (breed, name)")}${inp("animalControlNumber", "Animal control report")}${sel("vaccinated", "Rabies vaccination", { yes: "Yes, I have the record", no: "No", unknown: "Don't know" })}`
        : `${inp("hazard", "The hazard (wet floor, broken step)")}`}
      ${inp("reportNumber", dog ? "Police report number" : "Incident report number")}</div>
    <h4>The owner and the insurer</h4>
    <div class="pmi-grid">
      ${inp("owner", dog ? "Owner of the property (if not the dog's owner)" : "Owner or business")}${sel("ownerKind", "Who owns it", P.OWNER)}
      ${inp("insurer", "Insurer")}${inp("claimNumber", "Claim number")}${inp("adjuster", "Adjuster")}</div>
    <h4>Bills and losses</h4>
    <ul class="pmi-list">${t.losses.map(x => `<li><span><strong>${e(P.LOSS[x.kind])}:</strong> ${e(P.money(x.amount))}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-pmi-remove="losses" data-id="${e(x.id)}" aria-label="Remove ${e(P.LOSS[x.kind])} ${e(P.money(x.amount))}">Remove</button></li>`).join("") || '<li class="field-hint">Each medical bill, lost paycheck and damaged item, with its amount.</li>'}</ul>
    ${tot.total ? `<p class="pmi-total">Total so far: <strong>${e(P.money(tot.total))}</strong> <small>(before pain and suffering)</small></p>` : ""}
    <div class="pmi-add" data-list="loss">
      <select class="field-input" data-new="kind" aria-label="Kind of loss">${Object.entries(P.LOSS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" inputmode="decimal" data-new="amount" placeholder="Amount ($)" aria-label="Amount in dollars">
      <input class="field-input pmi-span" data-new="note" placeholder="Note (provider, dates)" aria-label="Note">
      <button type="button" class="btn" data-pmi-add="loss">Add loss</button></div>
    <h4>Witnesses</h4>
    <ul class="pmi-list">${t.witnesses.map(x => `<li><span><strong>${e(x.name)}</strong>${x.contact ? ` · ${e(x.contact)}` : ""}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-pmi-remove="witnesses" data-id="${e(x.id)}" aria-label="Remove ${e(x.name)}">Remove</button></li>`).join("")}</ul>
    <div class="pmi-add" data-list="witness">
      <input class="field-input" data-new="name" placeholder="Name" aria-label="Witness name">
      <input class="field-input" data-new="contact" placeholder="Phone or email" aria-label="Witness contact">
      <input class="field-input pmi-span" data-new="note" placeholder="What they saw" aria-label="What they saw">
      <button type="button" class="btn" data-pmi-add="witness">Add witness</button></div>
    <h4>The claim</h4>
    <div class="pmi-grid">
      ${inp("demandSentOn", "Demand sent", "date")}
      <label>Days to answer <input inputmode="numeric" class="field-input" data-pmi="demandDays" value="${e(t.demandDays)}"></label>
      ${sel("status", "Their answer", P.STATUS)}
      ${t.status === "offered" ? inp("offer", "Offer ($)", "num") : ""}</div>
    <div class="pmi-actions">
      <button type="button" class="btn" data-pmi-doc="notice">Draft: notice of claim</button>
      <button type="button" class="btn" data-pmi-doc="preserve">Draft: keep the video</button>
      <button type="button" class="btn btn-primary" data-pmi-doc="demand">Draft: demand letter</button></div>
    <div class="pmi-links">
      <button type="button" class="btn-link" data-pmi-open="medical">Medical bills</button>
      <button type="button" class="btn-link" data-pmi-open="notices">Government owner: notices before you sue</button>
      <button type="button" class="btn-link" data-pmi-open="preserve">Preservation letters</button>
      <button type="button" class="btn-link" data-pmi-open="smallclaims">Small claims</button></div>
    <div class="pmi-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPremisesInjury = async function openPremisesInjury() {
  const P = PremisesInjury, wrap = document.createElement("div");
  wrap.className = "premises-injury";
  const draw = () => renderPremisesInjury(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.pmi) done(P.set(caseData, { [x.dataset.pmi]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.pmiAdd) {
      const f = {}; wrap.querySelectorAll(`.pmi-add[data-list="${b.dataset.pmiAdd}"] [data-new]`).forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.pmiAdd === "loss" ? P.addLoss(caseData, f) : P.addWitness(caseData, f));
    } else if (b.dataset.pmiRemove) done(P.remove(caseData, b.dataset.pmiRemove, b.dataset.id));
    else if (b.dataset.pmiDoc) { const r = draftPremisesInjuryDoc(b.dataset.pmiDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.pmiOpen) {
      wrap.closest("dialog")?.close();
      ({ medical: () => openMedicalBills?.(), notices: () => openPresuitNotices?.(), preserve: () => openPreservationLetters?.(), smallclaims: () => openSmallClaims?.() })[b.dataset.pmiOpen]();
    }
  });
  await openDialog({ title: "Slip and fall or dog bite", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
