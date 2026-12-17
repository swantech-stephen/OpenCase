// Function Module: Inspect a place or thing (#766). Discovery → Inspect a place or thing: each request to enter land
// or inspect, measure, photograph or test a thing, its answer, the visit, and the drafted request. Logic in
// entry-inspection.js.
window.eiEsc = function eiEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.eiLaw = function eiLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };
window.eiOpenId = "";

/** Drafts the request for inspection; returns { title, id } or { error } */
window.draftEntryInspection = function draftEntryInspection(id) {
  const i = EntryInspection.find(caseData, id);
  if (!i) return { error: `No inspection ${id}.` };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const party = ctx.activeRole || "Plaintiff", other = ctx.opposingRole || "Defendant";
  const heading = i.kind === "land" ? "REQUEST FOR ENTRY ONTO LAND FOR INSPECTION" : "REQUEST FOR INSPECTION OF TANGIBLE THINGS";
  const title = `Request to inspect ${i.what}`;
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const body = `${EntryInspection.requestHtml(caseData, i, { law: eiLaw(), party, other })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`;
  const draft = createDraft("discovery-request", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderEntryInspection = function renderEntryInspection(wrap) {
  const E = EntryInspection, e = eiEsc, law = eiLaw(), today = new Date().toISOString().slice(0, 10);
  const exhibits = CaseDocs.exhibits(caseData).map((d, n) => ({ key: d.name || `Exhibit ${n + 1}`, label: `Exhibit ${n + 1}${d.name ? ` (${d.name})` : ""}` }));
  const field = (i, k, label, type = "text", extra = "") => `<label>${e(label)} <input class="field-input" type="${type}" data-ei="${k}" value="${e(i[k] || "")}"${extra}></label>`;
  const select = (i, k, label, opts) => `<label>${e(label)} <select class="field-input" data-ei="${k}">${Object.entries(opts).map(([v, l]) => `<option value="${v}"${(i[k] || "") === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Ask the other side to let you enter a place they control, or to inspect, measure, photograph or test a thing they have (${e(E.RULES[law].cite)}). They answer in writing within ${E.DAYS} days. For someone who isn't a party, use a subpoena.</p>
    <ul class="ei-list">${E.list(caseData).map(i => {
      const s = E.status(i, today);
      return `<li class="ei-item" data-id="${e(i.id)}">
      <details${eiOpenId === i.id ? " open" : ""}><summary><strong>${e(i.id)}</strong> ${e(i.what)} · <span class="ei-status ei-${s}">${e(E.STATUS_LABELS[s])}</span>${i.date ? ` · ${e(i.date)}` : ""}</summary>
        <div class="ei-fields">
          ${field(i, "what", "Place or thing")}${select(i, "kind", "Kind", E.KINDS)}
          ${field(i, "controlledBy", "Who has it")}${field(i, "address", "Where")}
          <label class="ei-check"><input type="checkbox" data-ei="nonParty"${i.nonParty ? " checked" : ""}> They aren't a party to the case</label>
          <fieldset class="ei-actions-set"><legend>What you want to do</legend>${Object.entries(E.ACTIONS).map(([k, l]) => `<label class="ei-check"><input type="checkbox" data-ei-act="${k}"${i.actions.includes(k) ? " checked" : ""}> ${e(l)}</label>`).join("")}</fieldset>
          <label class="ei-check"><input type="checkbox" data-ei="destructive"${i.destructive ? " checked" : ""}> Testing may change or use up the item</label>
          ${field(i, "date", "Proposed date", "date")}${field(i, "time", "Time")}
          ${field(i, "hours", "About how many hours", "number", ' min="0.5" step="0.5"')}${field(i, "attendees", "Who will come")}
          ${field(i, "servedOn", "Request served", "date")}${select(i, "response", "Their answer", E.RESPONSES)}
          ${i.response === "counter" || i.counterDate ? field(i, "counterDate", "Date they offered", "date") : ""}
          ${field(i, "doneOn", "Visit done", "date")}
        </div>
        ${i.doneOn ? `<label>What you saw and measured <textarea class="field-input" rows="3" data-ei="notes">${e(i.notes || "")}</textarea></label>
          <fieldset class="ei-exhibits"><legend>Photos, video and files from the visit</legend>${exhibits.length ? exhibits.map(x => `<label class="ei-check"><input type="checkbox" data-ei-ex="${e(x.key)}"${i.exhibits.includes(x.key) ? " checked" : ""}> ${e(x.label)}</label>`).join("") : `<p class="field-hint">Upload them as evidence first, then tick them here.</p>`}</fieldset>` : ""}
        ${i.servedOn && !i.doneOn ? `<p class="field-hint">Their answer is due ${e(E.answerDue(i))}.</p>` : ""}
        <div class="ei-warn">${E.warnings(caseData, i, { law, today }).map(t => `<p>${e(t)}</p>`).join("")}</div>
        <div class="ei-buttons">
          <button type="button" class="btn btn-sm btn-primary" data-ei-draft>Draft the request</button>
          <button type="button" class="btn btn-sm" data-ei-remove>Remove</button>
        </div>
      </details></li>`;
    }).join("") || `<li class="muted">None yet.</li>`}</ul>
    <div class="ei-add"><input class="field-input" data-ei-new placeholder="e.g. the truck involved in the crash, or the apartment at 4B" aria-label="Place or thing to inspect"><button type="button" class="btn btn-primary" data-ei-add>Add</button></div>`;
};

window.openEntryInspection = async function openEntryInspection() {
  const wrap = document.createElement("div");
  wrap.className = "entry-inspection";
  const draw = () => renderEntryInspection(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, id = t.closest(".ei-item")?.dataset.id;
    if (!id) return;
    const i = EntryInspection.find(caseData, id);
    let fields = null;
    if (t.dataset.ei) fields = { [t.dataset.ei]: t.type === "checkbox" ? t.checked : t.value };
    else if (t.dataset.eiAct) fields = { actions: t.checked ? [...i.actions, t.dataset.eiAct] : i.actions.filter(a => a !== t.dataset.eiAct) };
    else if (t.dataset.eiEx) fields = { exhibits: t.checked ? [...i.exhibits, t.dataset.eiEx] : i.exhibits.filter(x => x !== t.dataset.eiEx) };
    if (!fields) return;
    eiOpenId = id;
    const r = EntryInspection.edit(caseData, id, fields);
    if (r.error) notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-ei-add")) {
      const r = EntryInspection.add(caseData, { what: wrap.querySelector("[data-ei-new]").value });
      if (r.error) return notify(r.error, "error");
      eiOpenId = r.inspection.id;
      saveCaseState(); draw();
      return;
    }
    const id = b.closest(".ei-item")?.dataset.id;
    if (!id) return;
    eiOpenId = id;
    if (b.hasAttribute("data-ei-draft")) {
      const r = draftEntryInspection(id);
      if (r.error) notify(r.error, "error"); else notify(`Drafted "${r.title}".`, "success");
    } else if (b.hasAttribute("data-ei-remove")) {
      EntryInspection.remove(caseData, id);
      saveCaseState();
    }
    draw();
  });
  await openDialog({ title: "Inspect a place or thing", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
