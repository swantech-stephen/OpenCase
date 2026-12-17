// Function Module: Prove damages after a default (#768). The proof packet: each damages item with the exhibit or
// witness behind it, the hearing and notice, and the declaration, exhibit list and proposed judgment. Logic in
// default-damages.js; the items come from Damages.
window.ddEsc = function ddEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ddLaw = function ddLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || "US"; };

/** Drafts "declaration", "exhibits" or "judgment"; returns { title } or { error } */
window.draftDefaultDamages = function draftDefaultDamages(which = "declaration") {
  if (!Damages.kept(caseData).length) return { error: "Add the damages items in Damages first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), law = ddLaw();
  const plaintiff = ctx.activeRole || "Plaintiff", defendant = ctx.opposingRole || "Defendant";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const doc = (heading, body, signed = false) => wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${signed ? `${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}` : ""}`);
  let title, type, html;
  if (which === "exhibits") { title = "Exhibit List for Damages Hearing"; type = "hearing-exhibit-list"; html = doc("EXHIBIT LIST FOR DAMAGES HEARING", DefaultDamages.exhibitListHtml(caseData), true); }
  else if (which === "judgment") { title = "Proposed Default Judgment"; type = "proposed-order"; html = doc("DEFAULT JUDGMENT", DefaultDamages.judgmentHtml(caseData, { plaintiff, defendant })); }
  else { title = "Declaration of Damages"; type = "damages-declaration"; html = doc(law === "GA" ? "AFFIDAVIT OF DAMAGES" : "DECLARATION OF DAMAGES", DefaultDamages.declarationHtml(caseData, { law, declarant: DefaultDamages.state(caseData).declarant || ctx.activeParty || "" })); }
  createDraft(type, title, html);
  saveCaseState();
  return { title };
};

window.renderDefaultDamages = function renderDefaultDamages(wrap) {
  const DD = DefaultDamages, e = ddEsc, h = DD.state(caseData), law = ddLaw(), s = DD.summary(caseData), money = Damages.money;
  const list = DD.items(caseData), check = DD.checklist(caseData);
  wrap.innerHTML = `
    <p class="field-hint">A default settles who is responsible, but you still have to prove how much, unless it's a fixed sum you can compute from the papers (${e(DD.RULES[law].proof)}).</p>
    <div class="dd-grid">
      <label class="dd-check"><input type="checkbox" data-dd="sumCertain"${h.sumCertain ? " checked" : ""}> It's a fixed sum (a contract, invoice or account balance)</label>
      <label class="dd-check"><input type="checkbox" data-dd="appeared"${h.appeared ? " checked" : ""}> They appeared in the case (filed something or contacted the court)</label>
      ${h.sumCertain ? "" : `<label>Hearing date <input type="date" class="field-input" data-dd="on" value="${e(h.on || "")}"></label><label>Time <input class="field-input" data-dd="time" value="${e(h.time || "")}"></label>`}
      ${h.appeared && !h.sumCertain ? `<label>Notice sent <input type="date" class="field-input" data-dd="noticeSentOn" value="${e(h.noticeSentOn || "")}"></label>` : ""}
      <label>Court costs so far <input class="field-input" data-dd="costs" inputmode="decimal" value="${h.costs ? e((h.costs / 100).toFixed(2)) : ""}" placeholder="$0.00"></label>
      <label>Who signs the declaration <input class="field-input" data-dd="declarant" value="${e(h.declarant || "")}"></label>
    </div>
    <h3 class="dd-h">Damages and their proof</h3>
    <table class="dd-table"><thead><tr><th>Item</th><th>Amount</th><th>Proof</th></tr></thead><tbody>${list.map(i => `<tr class="dd-${i.proof}" data-line="${e(i.id)}"><td>${e(i.description || i.category)}</td><td>${e(money(i.amount))}</td><td>${i.proof === "exhibit" ? e(i.by) : `<input class="field-input" data-dd-who placeholder="${i.proof === "none" ? "No exhibit: who will testify to it?" : ""}" value="${e(i.proof === "testimony" ? i.by : "")}" aria-label="Who will testify to ${e(i.description || i.category)}">`}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">No damages yet. <button type="button" class="btn btn-sm" data-dd-damages>Open Damages</button></td></tr>`}</tbody></table>
    <p class="dd-total">${s.count ? `Damages ${money(s.principal)}${s.interest ? ` + interest ${money(s.interest)}` : ""}${s.costs ? ` + costs ${money(s.costs)}` : ""} = <strong>${money(s.total)}</strong>` : ""}</p>
    <h3 class="dd-h">Before the hearing (${check.filter(c => c.done).length} of ${check.length})</h3>
    <ul class="dd-steps">${check.map(c => `<li class="${c.done ? "is-done" : ""}">${c.done ? "✓" : "○"} ${e(c.text)}</li>`).join("")}</ul>
    <div class="dd-warn">${DD.warnings(caseData, { law }).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="dd-actions">
      <button type="button" class="btn btn-primary" data-dd-draft="declaration">Draft the declaration</button>
      ${h.sumCertain ? "" : `<button type="button" class="btn" data-dd-draft="exhibits">Draft the exhibit list</button>`}
      <button type="button" class="btn" data-dd-draft="judgment">Draft the proposed judgment</button>
    </div>`;
};

window.openDefaultDamages = async function openDefaultDamages() {
  const wrap = document.createElement("div");
  wrap.className = "default-damages";
  const draw = () => renderDefaultDamages(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    let r;
    if (t.dataset.dd) r = DefaultDamages.set(caseData, { [t.dataset.dd]: t.type === "checkbox" ? t.checked : t.value });
    else if (t.hasAttribute("data-dd-who")) r = DefaultDamages.set(caseData, { testimony: { [t.closest("[data-line]").dataset.line]: t.value } });
    else return;
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-dd-damages")) { b.closest("dialog")?.close("close"); return openDamages(); }
    if (b.dataset.ddDraft) {
      const r = draftDefaultDamages(b.dataset.ddDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
      draw();
    }
  });
  await openDialog({ title: "Prove damages after a default", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
