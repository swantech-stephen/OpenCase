// Function Module: Data breach notice (#938). Breaches, the steps by data type, the harm log and drafts. Logic in data-breach.js.
window.dbnEsc = function dbnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the letter to the company ("request") or the losses and time summary ("harm") for a breach */
window.draftDataBreachDoc = function draftDataBreachDoc(which = "request", breachId = "") {
  const D = DataBreach, t = D.read(caseData), b = t.breaches.find(x => x.id === breachId) || t.breaches[0];
  const name = getDocumentContext?.().activeParty?.name || "";
  if (which === "request" && !b) return { error: "Add the breach first." };
  const [title, html] = which === "request" ? [`Data breach information request: ${b.company}`, D.requestHtml(caseData, b.id, { name })]
    : which === "harm" ? [`Data breach losses and time${b ? `: ${b.company}` : ""}`, D.harmHtml(caseData, b ? b.id : "", { name })] : [];
  if (!title) return { error: "Document is request or harm." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDataBreach = function renderDataBreach(wrap) {
  const D = DataBreach, e = dbnEsc, t = D.read(caseData), T = D.totals(caseData), S = D.stepsFor(caseData);
  const bd = (b, k, label) => `<label>${label} <input type="date" class="field-input" data-dbn-breach="${e(b.id)}" data-field="${k}" value="${e(b[k])}"></label>`;
  wrap.innerHTML = `
    <h4 class="dbn-first">Breaches</h4>
    ${t.breaches.map(b => `<div class="dbn-card" data-breach="${e(b.id)}">
      <div class="dbn-grid"><label class="dbn-wide">Company <input class="field-input" data-dbn-breach="${e(b.id)}" data-field="company" value="${e(b.company)}"></label>
        ${bd(b, "noticeOn", "Notice dated")}${bd(b, "breachOn", "Breach happened")}${bd(b, "enrollBy", "Enroll in monitoring by")}${bd(b, "enrolledOn", "I enrolled on")}${bd(b, "claimBy", "Settlement claim by")}${bd(b, "optOutBy", "Opt out by")}${bd(b, "objectBy", "Object by")}</div>
      <fieldset class="dbn-data"><legend>What the notice says was exposed</legend>${Object.entries(D.DATA).map(([k, l]) => `<label><input type="checkbox" data-dbn-data="${e(b.id)}" value="${k}"${b.data.includes(k) ? " checked" : ""}> ${e(l)}</label>`).join("")}</fieldset>
      <div class="dbn-actions"><button type="button" class="btn" data-dbn-doc="request" data-id="${e(b.id)}">Draft: ask the company</button><button type="button" class="btn" data-dbn-doc="harm" data-id="${e(b.id)}">Draft: losses and time</button><button type="button" class="btn btn-sm" data-dbn-remove-breach="${e(b.id)}">Remove</button></div></div>`).join("")}
    <div class="dbn-add"><input class="field-input" data-new-breach="company" placeholder="Company in the notice" aria-label="Breached company"><input type="date" class="field-input" data-new-breach="noticeOn" aria-label="Notice dated"><button type="button" class="btn btn-primary" data-dbn-add-breach>Add breach</button></div>
    ${S.length ? `<h4>Steps for this data</h4><ul class="dbn-steps">${S.map(s => `<li class="${s.doneOn ? "dbn-done" : ""}"><span>${e(s.label)}</span><label>Done <input type="date" class="field-input" data-dbn-step="${s.key}" value="${e(s.doneOn)}" aria-label="Done on: ${e(s.label)}"></label></li>`).join("")}</ul>` : ""}
    <h4>Harm and time spent</h4>
    ${t.harm.length ? `<ul class="dbn-list">${t.harm.map(h => `<li><span>${h.date ? `<strong>${e(h.date)}</strong> ` : ""}${e(h.what)}${h.amount ? ` · ${e(D.money(h.amount))}` : ""}${h.hours ? ` · ${h.hours} h` : ""}</span><button type="button" class="btn btn-sm" data-dbn-remove-harm="${e(h.id)}" aria-label="Remove ${e(h.what)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="dbn-add"><input type="date" class="field-input" data-new-harm="date" aria-label="Harm date"><input class="field-input" data-new-harm="what" placeholder="Fraud charge, calls to the bank..." aria-label="What happened"><input class="field-input" inputmode="decimal" data-new-harm="amount" placeholder="Cost ($)" aria-label="Cost"><input class="field-input" inputmode="decimal" data-new-harm="hours" placeholder="Hours" aria-label="Hours spent">${t.breaches.length > 1 ? `<select class="field-input" data-new-harm="breachId" aria-label="From which breach"><option value="">Any breach</option>${t.breaches.map(b => `<option value="${e(b.id)}">${e(b.company)}</option>`).join("")}</select>` : ""}<button type="button" class="btn" data-dbn-add-harm>Add</button></div>
    <div class="dbn-info"><p>Losses <strong>${e(D.money(T.losses))}</strong> · Time <strong>${T.hours} h</strong> · Steps done <strong>${S.filter(s => s.doneOn).length} of ${S.length}</strong></p></div>
    <div class="dbn-links"><button type="button" class="btn-link" data-dbn-open="identity">Identity theft</button><button type="button" class="btn-link" data-dbn-open="credit">Credit report errors</button><button type="button" class="btn-link" data-dbn-open="class">Class action settlements</button></div>
    <div class="dbn-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDataBreach = async function openDataBreach() {
  const D = DataBreach, wrap = document.createElement("div");
  wrap.className = "data-breach";
  const draw = () => renderDataBreach(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderDataBreach(fresh);
    ["dbn-info", "dbn-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.dbnBreach && x.dataset.field === "company" && x.value.trim()) D.updateBreach(caseData, x.dataset.dbnBreach, { company: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.dbnBreach) done(D.updateBreach(caseData, x.dataset.dbnBreach, { [x.dataset.field]: x.value }), x.dataset.field !== "company");
    else if (x.dataset.dbnData) {
      const bid = x.dataset.dbnData, data = [...wrap.querySelectorAll(`[data-dbn-data="${CSS.escape(bid)}"]:checked`)].map(i => i.value);
      done(D.updateBreach(caseData, bid, { data }));   // the steps list depends on the data
    } else if (x.dataset.dbnStep) { done(D.setStep(caseData, x.dataset.dbnStep, x.value), false); x.closest("li")?.classList.toggle("dbn-done", !!x.value); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const form = sel => { const f = {}; wrap.querySelectorAll(`[${sel}]`).forEach(i => { f[i.getAttribute(sel)] = i.value; }); return f; };
    if ("dbnAddBreach" in b.dataset) done(D.addBreach(caseData, form("data-new-breach")));
    else if (b.dataset.dbnRemoveBreach) done(D.removeBreach(caseData, b.dataset.dbnRemoveBreach));
    else if ("dbnAddHarm" in b.dataset) done(D.addHarm(caseData, form("data-new-harm")));
    else if (b.dataset.dbnRemoveHarm) done(D.removeHarm(caseData, b.dataset.dbnRemoveHarm));
    else if (b.dataset.dbnDoc) { const r = draftDataBreachDoc(b.dataset.dbnDoc, b.dataset.id); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dbnOpen) { wrap.closest("dialog")?.close(); ({ identity: () => openIdentityTheft?.(), credit: () => openCreditDispute?.(), class: () => openClassSettlements?.() })[b.dataset.dbnOpen]?.(); }
  });
  await openDialog({ title: "Data breach notice", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
