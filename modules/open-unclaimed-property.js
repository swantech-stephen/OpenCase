// Function Module: Unclaimed property (#936). Where to search, the claims and drafts. Logic in unclaimed-property.js.
window.uclEsc = function uclEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a claim's cover letter ("cover") or status request ("follow") */
window.draftUnclaimedPropertyDoc = function draftUnclaimedPropertyDoc(which = "cover", claimId = "") {
  const U = UnclaimedProperty, t = U.read(caseData);
  const c = t.claims.find(x => x.id === claimId) || t.claims[0];
  if (!c) return { error: "Add a claim first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  const where = [c.state, c.holder].filter(Boolean).join(", ");
  const [title, html] = which === "cover" ? [`Unclaimed property claim: ${where}`, U.coverHtml(caseData, c.id, { name })]
    : which === "follow" ? [`Unclaimed property claim status request: ${where}`, U.followHtml(caseData, c.id, { name })] : [];
  if (!title) return { error: "Document is cover or follow." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderUnclaimedProperty = function renderUnclaimedProperty(wrap) {
  const U = UnclaimedProperty, e = uclEsc, t = U.read(caseData), T = U.totals(caseData);
  const status = { draft: "Not filed", waiting: "Waiting", late: "No word in 90 days", paid: "Paid" };
  const cin = (c, k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-ucl-claim="${e(c.id)}" data-field="${k}" value="${e(type === "num" ? (c[k] ? (c[k] / 100).toFixed(2) : "") : c[k])}"></label>`;
  wrap.innerHTML = `
    <h4 class="ucl-first">Whose money</h4>
    <div class="ucl-grid"><label>Name to search <input class="field-input" data-ucl="owner" value="${e(t.owner)}"></label>
      <label>A finder's fee offered (%) <input class="field-input" inputmode="decimal" data-ucl="finderFee" value="${t.finderFee || ""}"></label>
      <label class="ucl-check"><input type="checkbox" data-ucl="deceased"${t.deceased ? " checked" : ""}> The owner has died (I'm claiming for the estate)</label></div>
    <div class="ucl-info"><p>Found <strong>${e(U.money(T.found))}</strong> · Paid <strong>${e(U.money(T.paid))}</strong> · ${T.searched} of ${t.searches.length} state${t.searches.length === 1 ? "" : "s"} searched</p></div>
    <h4>States to search</h4>
    ${t.searches.length ? `<ul class="ucl-list">${t.searches.map(s => `<li><strong>${e(s.state)}</strong>
      <label>Searched <input type="date" class="field-input" data-ucl-search="${e(s.state)}" data-field="searchedOn" value="${e(s.searchedOn)}"></label>
      <label class="ucl-inline"><input type="checkbox" data-ucl-search="${e(s.state)}" data-field="found"${s.found ? " checked" : ""}> Found something</label>
      <button type="button" class="btn btn-sm" data-ucl-remove-search="${e(s.state)}" aria-label="Remove ${e(s.state)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="ucl-add"><input class="field-input" data-new-state maxlength="2" placeholder="GA" aria-label="State to search"><button type="button" class="btn" data-ucl-add-search>Add state</button></div>
    <h4>Other places to look</h4>
    <ul class="ucl-fed">${Object.entries(U.FEDERAL).map(([k, x]) => `<li><span><strong>${e(x.label)}</strong> ${e(x.what)}</span><label>Checked <input type="date" class="field-input" data-ucl-fed="${k}" value="${e(t.federal[k] || "")}" aria-label="${e(x.label)} checked on"></label></li>`).join("")}</ul>
    <h4>Claims</h4>
    ${t.claims.map(c => `<div class="ucl-claim" data-claim="${e(c.id)}"><div class="ucl-claim-head"><strong>${e([c.state, c.holder].filter(Boolean).join(" · ") || "Claim")}</strong> <span class="ucl-status ucl-${U.claimStatus(c)}">${e(status[U.claimStatus(c)])}</span></div>
      <div class="ucl-grid">${cin(c, "state", "State")}${cin(c, "holder", "Reported by (bank, company)")}${cin(c, "amount", "Amount ($)", "num")}${cin(c, "claimNo", "Claim number")}${cin(c, "filedOn", "Filed", "date")}${cin(c, "paidOn", "Paid on", "date")}${cin(c, "paid", "Amount paid ($)", "num")}
        <label class="ucl-wide">Documents they asked for (one per line) <textarea class="field-input" rows="2" data-ucl-claim="${e(c.id)}" data-field="docs">${e(c.docs)}</textarea></label></div>
      <div class="ucl-actions"><button type="button" class="btn" data-ucl-doc="cover" data-id="${e(c.id)}">Draft: claim cover letter</button><button type="button" class="btn" data-ucl-doc="follow" data-id="${e(c.id)}">Draft: status request</button><button type="button" class="btn btn-sm" data-ucl-remove-claim="${e(c.id)}">Remove claim</button></div></div>`).join("")}
    <div class="ucl-add"><input class="field-input" data-new-claim="state" maxlength="2" placeholder="State" aria-label="Claim state"><input class="field-input" data-new-claim="holder" placeholder="Reported by" aria-label="Claim reported by"><input class="field-input" data-new-claim="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Claim amount"><button type="button" class="btn btn-primary" data-ucl-add-claim>Add claim</button></div>
    <div class="ucl-links"><button type="button" class="btn-link" data-ucl-open="estate">Small estate</button><button type="button" class="btn-link" data-ucl-open="scam">Scam or fraud loss</button></div>
    <div class="ucl-warn">${U.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openUnclaimedProperty = async function openUnclaimedProperty() {
  const U = UnclaimedProperty, wrap = document.createElement("div");
  wrap.className = "unclaimed-property";
  const draw = () => renderUnclaimedProperty(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderUnclaimedProperty(fresh);
    ["ucl-info", "ucl-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.type === "date" || x.type === "checkbox") return;
    if (x.dataset.ucl) U.set(caseData, { [x.dataset.ucl]: x.value });
    else if (x.dataset.uclClaim && x.dataset.field !== "state") U.updateClaim(caseData, x.dataset.uclClaim, { [x.dataset.field]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target, v = x.type === "checkbox" ? x.checked : x.value;
    if (x.dataset.ucl) done(U.set(caseData, { [x.dataset.ucl]: v }), x.type === "checkbox");
    else if (x.dataset.uclSearch) done(U.setSearch(caseData, { state: x.dataset.uclSearch, [x.dataset.field]: v }), false);
    else if (x.dataset.uclFed) done(U.setFederal(caseData, x.dataset.uclFed, x.value), false);
    // a claim's dates and state change its status line, so redraw for those
    else if (x.dataset.uclClaim) done(U.updateClaim(caseData, x.dataset.uclClaim, { [x.dataset.field]: v }), ["state", "filedOn", "paidOn", "paid", "holder"].includes(x.dataset.field));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("uclAddSearch" in b.dataset) done(U.setSearch(caseData, { state: wrap.querySelector("[data-new-state]").value }));
    else if (b.dataset.uclRemoveSearch) done(U.removeSearch(caseData, b.dataset.uclRemoveSearch));
    else if ("uclAddClaim" in b.dataset) { const f = {}; wrap.querySelectorAll("[data-new-claim]").forEach(i => { f[i.dataset.newClaim] = i.value; }); done(U.addClaim(caseData, f)); }
    else if (b.dataset.uclRemoveClaim) done(U.removeClaim(caseData, b.dataset.uclRemoveClaim));
    else if (b.dataset.uclDoc) { const r = draftUnclaimedPropertyDoc(b.dataset.uclDoc, b.dataset.id); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.uclOpen) { wrap.closest("dialog")?.close(); ({ estate: () => openSmallEstate?.(), scam: () => openScamLoss?.() })[b.dataset.uclOpen]?.(); }
  });
  await openDialog({ title: "Unclaimed property", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
