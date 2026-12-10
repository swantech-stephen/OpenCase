// Function Module: linkEvidenceToRequest — "Link evidence" on one of their requests for production in the
// discovery list: tick the exhibits that answer it (and, for a longer exhibit, the pages), and accept or reject
// the agent's suggestions, without opening Evidence → Produce evidence. Same links Produce evidence uses.
window.linkEvidenceToRequest = async function linkEvidenceToRequest(index) {
  const request = ProductionExport.requests(caseData).find(r => r.index === index);
  if (!request) return;
  const all = ProductionExport.plan(caseData);
  if (!all.length) {
    notify("There is no evidence to link yet. Upload documents as evidence first.", "info");
    return;
  }
  const keys = all.map(e => ProductionExport.keyOf(e.ex));
  const sugg = new Map(request.suggestions.map(s => [s.key, s]));
  // Suggestions first, then what's linked, then the rest in exhibit order
  const rank = i => (sugg.has(keys[i]) ? 0 : request.exhibits.includes(keys[i]) ? 1 : 2);
  const order = all.map((e, i) => i).sort((a, b) => rank(a) - rank(b) || a - b);

  const form = document.createElement("div");
  form.className = "production-form link-evidence-form";
  form.innerHTML = `
    <p class="discovery-text"><strong>RFP ${request.number}.</strong> ${esc(request.text)}</p>
    <p class="panel-hint">Tick the exhibits that answer this request. For a longer exhibit, type the pages if only some answer it (for example 2-3, 5); blank produces the whole exhibit.${sugg.size ? " The agent's suggestions are first: tick one to accept it." : ""}</p>
    <div class="production-list">
      ${order.map(i => {
        const e = all[i], key = keys[i], s = sugg.get(key);
        const linked = request.exhibits.includes(key);
        const pages = linked ? request.pages[key] : s && s.pages;
        return `
        <label class="production-row${s ? " is-suggested" : ""}" data-index="${i}">
          <input type="checkbox" data-index="${i}"${linked ? " checked" : ""}>
          <span class="production-label">${esc(e.label)}</span>
          <span class="production-file">${esc(ProductionExport.sourceOf(e.ex))}</span>
          <span class="production-bates">${esc(e.batesStart)}${e.batesEnd && e.batesEnd !== e.batesStart ? ` – ${esc(e.batesEnd)}` : ""}</span>
          ${e.pages.length > 1 ? `<input type="text" class="field-input production-pages" data-pages value="${esc(ProductionExport.pagesText(pages || []))}" placeholder="All ${e.pages.length} pages" aria-label="Pages of ${esc(e.label)} that answer RFP ${request.number}, blank for all">` : ""}
          ${s ? `<span class="production-suggestion"><span class="production-suggested-badge">Suggested</span> ${esc(s.reason || "")} <button type="button" class="link-button" data-reject>Reject</button></span>` : ""}
        </label>`;
      }).join("")}
    </div>`;

  const rejected = new Set();
  form.addEventListener("click", ev => {
    const reject = ev.target.closest("[data-reject]");
    if (!reject) return;
    ev.preventDefault();
    const row = reject.closest(".production-row");
    row.querySelector("input[type=checkbox]").checked = false;
    rejected.add(Number(row.dataset.index));
    row.classList.add("is-rejected");
  });
  form.addEventListener("change", ev => {
    if (ev.target.type !== "checkbox" || !ev.target.checked) return;
    const row = ev.target.closest(".production-row");
    rejected.delete(Number(row.dataset.index));
    row.classList.remove("is-rejected");
  });

  const choice = await openDialog({
    title: `Evidence for RFP ${request.number}`,
    content: form,
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Save", value: "save", variant: "primary" }]
  });
  if (choice !== "save") return;

  const boxes = [...form.querySelectorAll("input[type=checkbox][data-index]")];
  const picked = boxes.filter(b => b.checked).map(b => keys[Number(b.dataset.index)]);
  ProductionExport.setResponsive(caseData, index, [...request.exhibits.filter(k => !keys.includes(k)), ...picked]);
  ProductionExport.decideSuggestions(caseData, index, { accept: picked, reject: [...rejected].map(i => keys[i]) });
  const item = caseData.documentRequests[index];
  boxes.filter(b => b.checked).forEach(b => {
    const e = all[Number(b.dataset.index)];
    const field = b.closest(".production-row").querySelector("[data-pages]");
    ProductionExport.setPages(item, keys[Number(b.dataset.index)], field ? ProductionExport.cleanPages(field.value, e.pages.length) : null);
  });
  saveCaseState();
  renderAll();
  notify(picked.length ? `Linked ${picked.length} exhibit${picked.length === 1 ? "" : "s"} to RFP ${request.number}.` : `RFP ${request.number} has no evidence linked.`, "info");
};
