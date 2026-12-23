// Function Module: Paper behind the money (#1403). Which money lines have a paper behind them, and for the ones that
// don't, the kept page that looks like it, with a button to link it. Opened from This year and from the tax-time
// playbook; logic in paper-trail.js.

/** Ties one money line to a page; one Undo takes it back. Returns the line or { error }. */
window.linkPaperToLine = function linkPaperToLine(id, cite) {
  const line0 = ((caseData.payments || {}).lines || []).find(l => l && String(l.id) === String(id));
  if (!line0) return { error: "That money line isn't there any more." };
  if (String(line0.cite || "").trim()) return { error: "That line already has a paper." };
  if (!PaperTrail.pages(caseData).some(p => p.cite === String(cite).trim())) return { error: "That page isn't in the matter." };
  checkpointCase("linking a paper to a money line");
  const line = PaperTrail.link(caseData, id, cite);
  saveCaseState();
  return line;
};

/** Links every suggested page for a year; one Undo takes them all back. Returns the lines linked. */
window.linkSuggestedPapers = function linkSuggestedPapers(year = "", ids = null) {
  const wanted = PaperTrail.build(caseData, { year }).bare.filter(b => b.match && (!ids || ids.includes(b.id)));
  if (!wanted.length) return [];
  checkpointCase("linking papers to money lines");
  const linked = PaperTrail.linkSuggested(caseData, { year, ids });
  saveCaseState();
  return linked;
};

/** Puts equipment-log costs that aren't in Money into Money; one Undo takes them back. Returns the lines added. */
window.addServiceCostsToMoney = function addServiceCostsToMoney(year = "", keys = null) {
  if (!PaperTrail.unlogged(caseData, { year }).some(e => !keys || keys.includes(e.key))) return [];
  checkpointCase("adding service costs to Money");
  const added = PaperTrail.addUnlogged(caseData, { year, keys });
  saveCaseState();
  return added;
};

window.openPaperTrail = function openPaperTrail(year = "") {
  const box = document.createElement("div");
  box.className = "paper-trail";
  const doc = t => MatterType.docLabel(caseData, t), money = c => MonthReview.money(c);
  let shown = /^\d{4}$/.test(String(year)) ? String(year) : "", note = "";
  const draw = () => {
    const r = PaperTrail.build(caseData, { year: shown });
    const pct = r.lines ? Math.round((r.backed / r.lines) * 100) : 0;
    box.innerHTML = `
      <div class="mr-head">
        <label for="ptYear">${esc(tr("Year"))}</label>
        <select id="ptYear" class="field-input"><option value="">${esc(tr("Every year"))}</option>${r.years.map(y => `<option value="${y}"${y === shown ? " selected" : ""}>${y}</option>`).join("")}</select>
        <span class="mr-spacer"></span>
        ${r.suggested > 1 ? `<button type="button" class="btn btn-small" data-pt="all">${esc(tr("Link all {n} suggested").replace("{n}", r.suggested))}</button>` : ""}
      </div>
      ${r.lines ? `<p class="pt-sum"><strong>${esc(tr("{a} of {b}").replace("{a}", r.backed).replace("{b}", r.lines))}</strong> ${esc(tr("money lines have a paper behind them"))} <span class="muted">(${esc(money(r.amountBacked))} ${esc(tr("of"))} ${esc(money(r.amount))})</span></p>
        <div class="pt-meter" role="img" aria-label="${esc(tr("{n}% of the lines have a paper").replace("{n}", pct))}"><span style="width:${pct}%"></span></div>` : `<p class="muted">${esc(tr("No money lines yet. Add them in Money, or name your papers with the AI and keep the amounts."))}</p>`}
      ${r.lines && !r.bare.length ? `<p class="pt-done">${esc(tr("Every line has a paper."))}</p>` : ""}
      ${r.bare.length ? `<h3>${esc(tr("With no paper"))}</h3><ul class="pt-list">${r.bare.map(b => `<li data-id="${esc(b.id)}">
        <div class="pt-line"><span class="mr-day">${esc(b.date ? MonthReview.pretty(b.date) : "")}</span> <span class="pt-what">${esc(b.description)}</span> <strong>${esc(money(b.amount))}</strong></div>
        ${b.match ? `<div class="pt-match"><span>${esc(tr("Looks like"))} <a href="#" data-pt-ref="${esc(b.match.cite)}">${esc(doc(b.match.cite))}</a>${b.match.title ? `, ${esc(b.match.title)}` : ""} <span class="muted">(${esc(b.match.why)})</span></span>
          <button type="button" class="btn btn-small" data-pt="link" data-cite="${esc(b.match.cite)}">${esc(tr("Link it"))}</button></div>`
        : `<div class="pt-match muted">${esc(tr("No kept page stands out as its paper. Scan or add it, then come back."))}</div>`}
      </li>`).join("")}</ul>` : ""}
      ${(() => { const u = PaperTrail.unlogged(caseData, { year: shown });
        return u.length ? `<h3>${esc(tr("On the equipment log, not in Money"))}</h3><ul class="pt-list pt-unlogged">${u.map(e => `<li data-key="${esc(e.key)}">
          <div class="pt-match"><span><span class="mr-day">${esc(e.date ? MonthReview.pretty(e.date) : "")}</span> <strong>${esc(e.item)}</strong> ${esc(e.what)} <strong>${esc(money(e.cost))}</strong></span>
          <button type="button" class="btn btn-small" data-pt="money">${esc(tr("Add to Money"))}</button></div></li>`).join("")}</ul>` : ""; })()}
      <p class="field-hint" role="status">${esc(note || tr("A page is offered when it prints the same amount and a nearby date or a word from the line. Look at the page before you link it."))}</p>`;
  };
  draw();
  box.addEventListener("change", e => { if (e.target.id === "ptYear") { shown = e.target.value; note = ""; draw(); } });
  box.addEventListener("click", e => {
    const ref = e.target.closest("[data-pt-ref]");
    if (ref) { e.preventDefault(); return goToExhibitRef(ref.dataset.ptRef); }
    const btn = e.target.closest("[data-pt]");
    if (!btn) return;
    if (btn.dataset.pt === "link") {
      const out = linkPaperToLine(btn.closest("li").dataset.id, btn.dataset.cite);
      note = out.error ? tr(out.error) : tr("Linked to {doc}. Undo takes it back.").replace("{doc}", doc(out.cite));
    } else if (btn.dataset.pt === "money") {
      const added = addServiceCostsToMoney(shown, [btn.closest("li").dataset.key]);
      note = added.length ? tr("Added to Money: {what}. It has no paper yet.").replace("{what}", added[0].description) : tr("That cost is already in Money.");
    } else if (btn.dataset.pt === "all") {
      const n = linkSuggestedPapers(shown).length;
      note = tr("Linked {n}. One Undo takes them back.").replace("{n}", n);
    }
    draw();
  });
  openDialog({ title: "Paper behind the money", content: box, actions: [{ label: "Close", value: null, variant: "primary" }] });
};
