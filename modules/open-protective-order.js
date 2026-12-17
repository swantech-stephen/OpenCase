// Protective orders (#502): the window that drafts a stipulated confidentiality order, checks the other side's
// proposed order, lists what is designated in both directions, and warns when a draft cites a designated document.
// The logic is in protective-order.js.
const poEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Georgia's rule for a Georgia case, the federal rule otherwise */
window.protectiveOrderLaw = function protectiveOrderLaw() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

/** True when our side has no lawyer */
window.protectiveOrderSelfRepresented = function protectiveOrderSelfRepresented() {
  try { return !getDocumentContext().represented; } catch { return true; }
};

/** Saves the order's terms, status or the other side's text */
window.saveProtectiveOrder = function saveProtectiveOrder(fields) {
  const p = ProtectiveOrder.update(caseData, fields);
  saveCaseState();
  renderAll();
  return p;
};

/** Drafts the stipulated protective order from the saved terms (or the ones given); returns the draft */
window.draftProtectiveOrder = function draftProtectiveOrder(terms) {
  const p = ProtectiveOrder.update(caseData, terms ? { terms } : {});
  if (p.status === "none") p.status = "proposed";
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "STIPULATED PROTECTIVE ORDER";
  const html = `<div data-template="protective-order" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${ProtectiveOrder.bodyHtml(p.terms, { law: protectiveOrderLaw(), selfRepresented: !ctx.represented })}
    <p style="margin-top: 24pt;">SO ORDERED this ____ day of ______________, 20___.</p>
    <p>____________________________<br>Judge</p>
    <p style="margin-top: 18pt;">Stipulated and agreed:</p>
    ${chrome.signatureBlock(ctx)}
    <p>____________________________<br>${poEsc(ctx.opposingParty || "The other party")}</p>
  </div>`;
  createDraft("protective-order", "Stipulated Protective Order", html);
  saveCaseState();
  return caseData.drafts[0];
};

/** Marks one of their documents as designated confidential by them ("" clears it) */
window.markTheirDesignation = function markTheirDesignation(exhibitId, level, on) {
  const ex = CaseDocs.exhibits(caseData).find(e => String(e.id).toLowerCase() === String(exhibitId || "").trim().toLowerCase());
  if (!ex) return { error: `No exhibit "${exhibitId}".` };
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const out = ProtectiveOrder.setTheirs(ex, level, on || now);
  saveCaseState();
  renderAll();
  return { ok: true, exhibit: ex.id, level: out };
};

window.openProtectiveOrder = function openProtectiveOrder() {
  const wrap = document.createElement("div");
  wrap.className = "pto";
  const P = ProtectiveOrder;
  let flags = null;
  const draw = () => {
    const p = P.state(caseData);
    const t = p.terms;
    const rules = P.rulesFor(protectiveOrderLaw());
    const selfRep = protectiveOrderSelfRepresented();
    const list = P.designated(caseData);
    const seal = P.sealWarnings(caseData);
    const exhibits = CaseDocs.exhibits(caseData);
    if (flags === null && p.theirText) flags = P.compare(p.theirText, { selfRepresented: selfRep });
    wrap.innerHTML = `<p class="field-hint">A protective order limits who can see sensitive documents (medical, financial, business) and how they are used. The parties usually agree to one (${poEsc(rules.cite)}); without one the other side may refuse to produce, and once one is entered both sides must follow it.</p>
      ${seal.length ? `<div class="pto-seal" role="alert"><strong>Filing under seal</strong>: these drafts cite documents designated confidential. Before filing, follow the court's rules for sealing or give the designating party notice.<ul>${seal.map(s => `<li>${poEsc(s.title)}: ${s.exhibits.map(poEsc).join(", ")}</li>`).join("")}</ul></div>` : ""}
      <section><h3>Status</h3><div class="pto-row">
        <label>Order <select class="field-input" name="status">${[["none", "None yet"], ["proposed", "Proposed"], ["entered", "Entered by the court"]].map(([k, l]) => `<option value="${k}"${p.status === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Entered on <input type="date" class="field-input" name="enteredOn" value="${poEsc(p.enteredOn || "")}"></label></div></section>
      <section><h3>Draft a stipulated order</h3>
        <fieldset class="pto-boxes"><legend>What can be marked confidential</legend>${Object.entries(P.CATEGORIES).map(([k, l]) => `<label><input type="checkbox" name="cat" value="${k}"${t.categories.includes(k) ? " checked" : ""}> ${poEsc(l)}</label>`).join("")}
          <label class="pto-wide">Other <input class="field-input" name="other" value="${poEsc(t.other)}"></label></fieldset>
        <fieldset class="pto-boxes"><legend>Who may see it</legend>${Object.entries(P.WHO).map(([k, l]) => `<label><input type="checkbox" name="who" value="${k}"${t.who.includes(k) ? " checked" : ""}> ${poEsc(l)}</label>`).join("")}</fieldset>
        <label class="pto-check"><input type="checkbox" name="aeo"${t.aeo ? " checked" : ""}> Allow an attorneys' eyes only tier${selfRep ? " (the draft lets a party who represents themselves see it)" : ""}</label>
        <label class="pto-check"><input type="checkbox" name="clawback"${t.clawback ? " checked" : ""}> Documents produced by mistake can be called back${rules.clawback ? ` (${poEsc(rules.clawback)})` : ""}</label>
        <div class="pto-row">
          <label>Days to confer on a challenge <input type="number" min="1" class="field-input" name="challengeDays" value="${t.challengeDays}"></label>
          <label>Days after the case to return or destroy <input type="number" min="1" class="field-input" name="endDays" value="${t.endDays}"></label>
        </div>
        <button type="button" class="btn btn-primary pto-draft">Draft the order</button>
      </section>
      <section><h3>Check their proposed order</h3>
        <label>Paste the order they sent <textarea class="field-input" name="theirText" rows="4">${poEsc(p.theirText || "")}</textarea></label>
        <button type="button" class="btn pto-check-btn">Check it</button>
        ${flags ? `<ul class="pto-flags">${flags.map(f => `<li class="pto-${f.level}">${poEsc(f.text)}</li>`).join("") || `<li>Nothing unusual found by these checks. Read it in full anyway.</li>`}</ul>` : ""}
      </section>
      <section><h3>Designated documents</h3>
        <ul class="pto-list">${list.map(x => `<li>${poEsc(x.id)} <span class="pto-badge">${x.by === "us" ? "ours" : "theirs"}: ${poEsc(P.LEVELS[x.level])}</span>${x.by === "them" ? ` <button type="button" class="btn btn-sm pto-clear" data-id="${poEsc(x.id)}">Clear</button>` : ""}</li>`).join("") || `<li class="muted">Nothing designated yet.</li>`}</ul>
        <div class="pto-row">
          <label>Their document <select class="field-input" name="theirEx">${exhibits.map(e => `<option value="${poEsc(e.id)}">${poEsc(e.id)}${e.name ? ` – ${poEsc(e.name)}` : ""}</option>`).join("")}</select></label>
          <label>They marked it <select class="field-input" name="theirLevel">${Object.entries(P.LEVELS).map(([k, l]) => `<option value="${k}">${poEsc(l)}</option>`).join("")}</select></label>
          <button type="button" class="btn pto-mark"${exhibits.length ? "" : " disabled"}>Mark as designated by them</button>
        </div>
        <p class="field-hint">Mark your own documents when you produce them (Export a production, Confidentiality).</p>
      </section>
      <p class="field-hint">These checks are a reading aid and the terms are a common starting point, not legal advice. Read the court's local rules on protective orders and sealing.</p>`;
  };
  const termsFromForm = () => ({
    categories: [...wrap.querySelectorAll("[name=cat]:checked")].map(b => b.value),
    other: wrap.querySelector("[name=other]").value,
    who: [...wrap.querySelectorAll("[name=who]:checked")].map(b => b.value),
    aeo: wrap.querySelector("[name=aeo]").checked,
    clawback: wrap.querySelector("[name=clawback]").checked,
    challengeDays: wrap.querySelector("[name=challengeDays]").value,
    endDays: wrap.querySelector("[name=endDays]").value
  });
  wrap.addEventListener("change", ev => {
    if (ev.target.name === "status" || ev.target.name === "enteredOn") saveProtectiveOrder({ [ev.target.name]: ev.target.value });
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.matches(".pto-draft")) {
      draftProtectiveOrder(termsFromForm());
      wrap.closest("dialog")?.close();
      notify("Drafted the stipulated protective order. Send it to the other side to agree before filing.", "success");
      return;
    }
    if (b.matches(".pto-check-btn")) {
      const text = wrap.querySelector("[name=theirText]").value;
      saveProtectiveOrder({ theirText: text });
      flags = ProtectiveOrder.compare(text, { selfRepresented: protectiveOrderSelfRepresented() });
      if (!text.trim()) flags = null;
    } else if (b.matches(".pto-mark")) {
      markTheirDesignation(wrap.querySelector("[name=theirEx]").value, wrap.querySelector("[name=theirLevel]").value);
    } else if (b.matches(".pto-clear")) {
      markTheirDesignation(b.dataset.id, "");
    } else return;
    draw();
  });
  draw();
  openDialog({ title: "Protective order", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
