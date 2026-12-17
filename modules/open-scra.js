// Function Module: Servicemember protections (#873). Service dates, each matter (lawsuit, default, interest, lease,
// eviction, foreclosure), the dates that matter and drafts. Logic in scra.js.
window.scraEsc = function scraEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the 6% interest request ("interest"), lease notice ("lease"), stay request ("stay") or default letter ("default") */
window.draftScraDoc = function draftScraDoc(which = "interest", matterId = "") {
  const d = Scra.DRAFTS[which];
  if (!d) return { error: `Document is one of: ${Object.keys(Scra.DRAFTS).join(", ")}.` };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, fn] = d;
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name, matterId })}</div>`);
  saveCaseState();
  return { title };
};

window.renderScra = function renderScra(wrap) {
  const S = Scra, e = scraEsc, t = S.read(caseData), d = S.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-scra="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-scra="${k}"><option value="">—</option>${opts.map(([v, l]) => `<option value="${e(v)}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const draftFor = { interest: "interest", lease: "lease", lawsuit: "stay", default: "default" };
  const due = [d.interestBy && t.matters.some(x => x.kind === "interest" && !x.sentOn && !x.done) && `Ask for 6% by ${d.interestBy}`, d.reopenDefaultBy && t.matters.some(x => x.kind === "default" && !x.done) && `Reopen a default by ${d.reopenDefaultBy}`, d.leaseEnds && `Lease ends ${d.leaseEnds}`].filter(Boolean);
  wrap.innerHTML = `
    ${due.length ? `<p class="scra-due">${due.map(e).join(" · ")}</p>` : ""}
    <div class="scra-grid">${inp("member", "Servicemember")}${sel("branch", "Branch", S.BRANCHES.map(b => [b, b]))}${sel("status", "Status", Object.entries(S.STATUS))}
      ${inp("activeFrom", "Active duty started", "date")}${inp("activeTo", "Release date (or expected)", "date")}${inp("ordersOn", "Orders received", "date")}
      ${inp("dmdcCheckedOn", "DMDC status report", "date")}<label>Rent due day <input type="number" min="1" max="28" class="field-input" data-scra="rentDay" value="${e(t.rentDay)}"></label></div>
    <h4>What you need help with</h4>
    <ul class="scra-list">${t.matters.map(x => `<li data-mid="${e(x.id)}">
      <div><strong>${e(S.KINDS[x.kind].label)}</strong>${x.party ? ` · ${e(x.party)}` : ""}${x.detail ? `<span class="field-hint"> · ${e(x.detail)}</span>` : ""}
        <span class="scra-cite">${e(S.KINDS[x.kind].cite)}</span></div>
      <div class="scra-row">${x.kind === "interest" ? `<label class="scra-check"><input type="checkbox" data-scra-m="before"${x.before ? " checked" : ""}> From before service</label>` : ""}
        <label>Sent <input type="date" class="field-input" data-scra-m="sentOn" value="${e(x.sentOn)}"></label>
        <label class="scra-check"><input type="checkbox" data-scra-m="done"${x.done ? " checked" : ""}> Resolved</label>
        ${draftFor[x.kind] ? `<button type="button" class="btn btn-sm" data-scra-doc="${draftFor[x.kind]}">Draft</button>` : ""}
        <button type="button" class="btn btn-sm" data-scra-remove aria-label="Remove ${e(S.KINDS[x.kind].label)}">Remove</button></div></li>`).join("") || '<li class="field-hint">None yet. Add a lawsuit, a default, a debt, a lease, an eviction or a foreclosure.</li>'}</ul>
    <div class="scra-add"><select class="field-input" data-new="kind" aria-label="Kind">${Object.entries(S.KINDS).map(([v, k]) => `<option value="${v}">${e(k.label)}</option>`).join("")}</select>
      <input class="field-input" data-new="party" placeholder="Creditor, landlord or court" aria-label="Creditor, landlord or court">
      <input class="field-input" data-new="detail" placeholder="Account, address or case number" aria-label="Account, address or case number">
      <button type="button" class="btn" data-scra-add>Add</button></div>
    <div class="scra-actions">
      <button type="button" class="btn btn-primary" data-scra-doc="interest">Draft: 6% interest request</button>
      <button type="button" class="btn" data-scra-doc="lease">Draft: lease termination</button>
      <button type="button" class="btn" data-scra-doc="stay">Draft: request for a stay</button>
      <button type="button" class="btn" data-scra-doc="default">Draft: default judgment letter</button>
      <button type="button" class="btn-link" data-scra-open="default">Default judgment</button>
      <button type="button" class="btn-link" data-scra-open="setaside">Set aside a default</button>
    </div>
    <div class="scra-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openScra = async function openScra() {
  const S = Scra, wrap = document.createElement("div");
  wrap.className = "scra";
  const draw = () => renderScra(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target, v = x.type === "checkbox" ? x.checked : x.value;
    if (x.dataset.scra) done(S.set(caseData, { [x.dataset.scra]: v }));
    else if (x.dataset.scraM) done(S.updateMatter(caseData, x.closest("[data-mid]").dataset.mid, { [x.dataset.scraM]: v }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const mid = b.closest("[data-mid]")?.dataset.mid || "";
    if (b.dataset.scraDoc) { const r = draftScraDoc(b.dataset.scraDoc, mid); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("scraAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".scra-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(S.addMatter(caseData, f)); }
    else if ("scraRemove" in b.dataset) done(S.removeMatter(caseData, mid));
    else if (b.dataset.scraOpen) {
      wrap.closest("dialog")?.close();
      ({ default: () => openDefaultJudgment?.(), setaside: () => openSetAsideDefault?.() })[b.dataset.scraOpen]();
    }
  });
  await openDialog({ title: "Servicemember protections (SCRA)", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
