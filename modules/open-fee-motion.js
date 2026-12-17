// Function Module: Fees and expenses after the case (#661). Motions & trial → Fees and expenses after judgment:
// the grounds and their deadlines from the final ruling, the itemized fees and expenses, the facts, and the papers.
window.fmEsc = function fmEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.fmLaw = function fmLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };
window.fmExhibitOf = function fmExhibitOf(uid) { return (CaseDocs.exhibits(caseData).find(x => x.uid && x.uid === uid) || {}).id || ""; };

/** Drafts the motion, the declaration and the proposed order; returns { titles } or { error } */
window.draftFeeMotion = function draftFeeMotion() {
  if (!FeeMotion.totals(caseData).count) return { error: "No fees or expenses to claim. Add them under Time and costs, with their receipts." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff", other = ctx.opposingRole || "Defendant", law = fmLaw();
  const wrap = (title, body, sign = true) => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${sign ? `${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}` : ""}</div>`;
  const t1 = "MOTION FOR FEES AND EXPENSES OF LITIGATION", t2 = `DECLARATION OF ${String(ctx.activeParty || role).toUpperCase()} IN SUPPORT OF MOTION FOR FEES AND EXPENSES`, t3 = "[PROPOSED] ORDER";
  createDraft("motion-fees", "Motion for fees and expenses", wrap(t1, FeeMotion.motionHtml(caseData, { law, role, other, exhibitOf: fmExhibitOf })));
  createDraft("fees-declaration", "Declaration of fees and expenses", wrap(t2, FeeMotion.declarationHtml(caseData, { law, name: ctx.activeParty || "", exhibitOf: fmExhibitOf }), false));
  createDraft("proposed-order", "Proposed order (fees and expenses)", wrap(t3, FeeMotion.proposedOrderHtml(caseData, { law, role, other }), false));
  saveCaseState();
  return { titles: ["Motion for fees and expenses", "Declaration of fees and expenses", "Proposed order (fees and expenses)"] };
};

window.renderFeeMotion = function renderFeeMotion(wrap) {
  const law = fmLaw(), f = FeeMotion.state(caseData), fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const chosenIds = f.grounds.length ? f.grounds : [FeeMotion.grounds(law)[0].id];
  const due = Object.fromEntries(FeeMotion.deadlines(caseData, law).map(d => [d.id, d.due]));
  const t = FeeMotion.totals(caseData);
  const facts = FeeMotion.factCandidates(caseData);
  wrap.innerHTML = `
    <p class="field-hint">After a judgment or dismissal, the time to ask the court for fees or expenses of litigation is short. Pick the grounds that fit, the facts that show the conduct, and the amounts from Time and costs.</p>
    <label class="fm-final">Judgment or dismissal entered <input class="field-input" type="date" data-fm="finalOn" value="${fmEsc(FeeMotion.finalOn(caseData))}"></label>
    <fieldset class="fm-grounds"><legend>Grounds</legend>${FeeMotion.grounds(law).map(g => `<label><input type="checkbox" data-fm-ground="${fmEsc(g.id)}"${chosenIds.includes(g.id) ? " checked" : ""}> <span><strong>${fmEsc(g.label)}</strong> (${fmEsc(g.cite)})${due[g.id] ? ` · <strong>due ${fmEsc(fmt(due[g.id]))}</strong>` : ""}<br><span class="muted">${fmEsc(g.explain)}</span></span></label>`).join("")}</fieldset>
    ${law === "US" ? `<label class="fm-basis">The statute, rule or contract clause that allows fees <input class="field-input" data-fm="basis" value="${fmEsc(f.basis || "")}" placeholder="e.g. the lease's attorney's fee clause, section 14"></label>` : ""}
    <h3 class="fm-heading">Facts</h3>
    <ul class="fm-facts">${facts.map(x => `<li><label><input type="checkbox" data-fm-fact="${x.index}"${f.facts.includes(x.index) ? " checked" : ""}> <span>${x.date ? `<span class="muted">${fmEsc(fmt(x.date))}</span> ` : ""}${fmEsc(x.text)}</span></label></li>`).join("") || `<li class="muted">No facts in the chronology look like bad faith or delay. Add them to the chronology first.</li>`}</ul>
    <h3 class="fm-heading">Fees and expenses</h3>
    <ul class="fm-lines">${FeeMotion.lines(caseData).map(l => `<li><label><input type="checkbox" data-fm-line="${fmEsc(l.id)}"${l.included ? " checked" : ""}> <span>${fmEsc(fmt(l.date))} · ${l.kind === "fee" ? `Fees, ${l.hours} h` : fmEsc(l.category)} · ${fmEsc(l.description)}</span> <span class="fm-amount">${Damages.money(l.amount)}</span></label></li>`).join("") || `<li class="muted">Nothing under Time and costs yet.</li>`}</ul>
    <p class="fm-total"><strong>Total ${Damages.money(t.total)}</strong>${t.fees ? ` (fees ${Damages.money(t.fees)}, expenses ${Damages.money(t.expenses)})` : ""}</p>
    ${FeeMotion.missing(caseData, { law }).map(m => `<p class="field-hint fm-missing">${fmEsc(m)}</p>`).join("")}
    <label class="fm-final">Filed on <input class="field-input" type="date" data-fm="filedOn" value="${fmEsc(f.filedOn || "")}"></label>
    <button type="button" class="btn btn-primary" data-fm-draft>Draft motion, declaration and order</button>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openFeeMotion = async function openFeeMotion() {
  const wrap = document.createElement("div");
  wrap.className = "fee-motion";
  const draw = () => renderFeeMotion(wrap);
  draw();
  const picked = attr => [...wrap.querySelectorAll(`[${attr}]`)].filter(x => x.checked).map(x => x.getAttribute(attr));
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.dataset.fm) FeeMotion.set(caseData, { [el.dataset.fm]: el.value });
    else if (el.hasAttribute("data-fm-ground")) FeeMotion.set(caseData, { grounds: picked("data-fm-ground") });
    else if (el.hasAttribute("data-fm-fact")) FeeMotion.set(caseData, { facts: picked("data-fm-fact").map(Number) });
    else if (el.hasAttribute("data-fm-line")) FeeMotion.set(caseData, { excluded: [...wrap.querySelectorAll("[data-fm-line]")].filter(x => !x.checked).map(x => x.dataset.fmLine) });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-fm-draft]")) return;
    const out = draftFeeMotion();
    if (out.error) notify(out.error, "error"); else notify(`Drafted ${out.titles.length} papers.`, "success");
  });
  await openDialog({ title: "Fees and expenses after judgment", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
