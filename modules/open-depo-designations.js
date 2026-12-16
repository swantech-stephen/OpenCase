// Deposition designations (issue #565): the window that picks page:line ranges from a transcript, records their
// counter-designations, objections and rulings, and drafts the designation list and the reading script.
// Logic is in depo-designations.js.

const ddEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Our party's label and theirs, for the script ("Plaintiff" / "Defendant") */
window.designationSides = function designationSides() {
  const ours = (caseData.partyRole || "PLAINTIFF").toUpperCase() === "DEFENDANT" ? "Defendant" : "Plaintiff";
  return { ours, theirs: ours === "Plaintiff" ? "Defendant" : "Plaintiff" };
};

/** Adds a designation. Returns { entry, text, cite } or { error }. */
window.addDepoDesignation = function addDepoDesignation(fields) {
  const out = DepoDesignations.add(caseData, fields);
  if (out.entry) saveCaseState();
  return out;
};

window.setDepoDesignation = function setDepoDesignation(id, fields) {
  const d = DepoDesignations.set(caseData, id, fields);
  if (d) saveCaseState();
  return d;
};

window.removeDepoDesignation = function removeDepoDesignation(id) {
  const ok = DepoDesignations.remove(caseData, id);
  if (ok) saveCaseState();
  return ok;
};

/** Saves the designation list (ours, or their counters) as a draft */
window.draftDepoDesignations = function draftDepoDesignations(side = "ours") {
  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : {};
  const html = DepoDesignations.listHtml(caseData, { caseTitle: CalendarExport.caseTitle(caseData), party: ctx.activeParty || designationSides().ours, side });
  const title = side === "ours" ? "Deposition Designations" : "Counter-Designations";
  createDraft("depo-designations", title, html);
  saveCaseState();
  return title;
};

/** Saves the reading script for one transcript as a draft */
window.draftDepoReadingScript = function draftDepoReadingScript(exhibit) {
  const html = DepoDesignations.scriptHtml(caseData, exhibit, designationSides());
  if (!html) return null;
  const ex = Depositions.find(caseData, exhibit);
  const title = `Reading script: ${ex.deposition.witness}`;
  createDraft("depo-reading-script", title, html);
  saveCaseState();
  return title;
};

window.openDepoDesignations = async function openDepoDesignations(exhibitId) {
  const content = document.createElement("div");
  content.className = "depo-designations";
  const transcripts = Depositions.transcripts(caseData);
  let picked = (exhibitId && transcripts.find(ex => ex.id === exhibitId)) || transcripts[0] || null;
  let error = "", note = "";
  const render = () => {
    if (!picked) {
      content.innerHTML = `<p>No deposition transcripts yet. Open Depositions, mark an exhibit as a transcript (witness and date), then come back.</p>`;
      return;
    }
    const rows = DepoDesignations.list(caseData, { exhibit: picked.id });
    const text = r => { const q = Depositions.quote(caseData, picked.id, r.from, r.to); return q.error ? "" : q.text; };
    const sides = designationSides();
    content.innerHTML = `
      <p class="dd-intro">Pick the parts of a deposition to read at trial, by page and line. Add the other side's counter-designations and any objections, then record the judge's ruling. Overlapping ranges from the same side are merged in the list and the script.</p>
      <label class="dd-pick">Transcript <select class="field-input" data-dd-exhibit>${transcripts.map(ex => `<option value="${ddEsc(ex.id)}"${ex === picked ? " selected" : ""}>${ddEsc(ex.deposition.witness)} (${ddEsc(ex.id)})</option>`).join("")}</select></label>
      <div class="dd-add" data-dd-add>
        <label>From <input class="field-input" name="from" placeholder="42:7" inputmode="numeric"></label>
        <label>To <input class="field-input" name="to" placeholder="42:19" inputmode="numeric"></label>
        <label class="dd-side-pick">Side <select class="field-input" name="by"><option value="ours">Ours (${ddEsc(sides.ours)})</option><option value="theirs">Theirs (counter)</option></select></label>
        <label class="dd-purpose">Purpose <input class="field-input" name="purpose" placeholder="e.g. admits the lease was signed"></label>
        <button type="button" class="btn btn-primary" data-dd-submit>Add</button>
      </div>
      ${error ? `<p class="notice-error" role="alert">${ddEsc(error)}</p>` : ""}
      ${note ? `<p class="dd-note" role="status">${ddEsc(note)}</p>` : ""}
      ${rows.length ? `<ul class="dd-list">${rows.map(r => `
        <li class="dd-item dd-${r.by}${r.ruling === "sustained" ? " is-struck" : ""}" data-dd-row="${ddEsc(r.id)}">
          <div class="dd-head"><strong>${ddEsc(r.from)}${r.to !== r.from ? `–${ddEsc(r.to)}` : ""}</strong> <span class="dd-side">${r.by === "ours" ? "Ours" : "Their counter"}</span>${r.purpose ? ` <span class="muted">${ddEsc(r.purpose)}</span>` : ""}
            <button type="button" class="btn btn-small" data-dd-remove="${ddEsc(r.id)}" aria-label="Remove ${ddEsc(r.from)}">Remove</button></div>
          <p class="dd-text">${ddEsc(text(r))}</p>
          <div class="dd-ruling">
            <label>Objection <input class="field-input" data-dd-objection="${ddEsc(r.id)}" value="${ddEsc(r.objection)}" placeholder="e.g. hearsay"></label>
            <label>Ruling <select class="field-input" data-dd-ruling="${ddEsc(r.id)}">${DepoDesignations.RULINGS.map(v => `<option value="${v}"${v === r.ruling ? " selected" : ""}>${v ? v[0].toUpperCase() + v.slice(1) : "None yet"}</option>`).join("")}</select></label>
          </div>
        </li>`).join("")}</ul>` : `<p class="muted">No designations in this transcript yet.</p>`}
      <div class="dd-actions">
        <button type="button" class="btn" data-dd-draft="ours">Draft our designations</button>
        <button type="button" class="btn" data-dd-draft="theirs">Draft counter-designations</button>
        <button type="button" class="btn" data-dd-script>Draft reading script</button>
      </div>`;
  };
  render();
  const addFromFields = () => {
    const box = content.querySelector("[data-dd-add]");
    const val = n => box.querySelector(`[name="${n}"]`).value;
    const out = addDepoDesignation({ exhibit: picked.id, from: val("from"), to: val("to"), by: val("by"), purpose: val("purpose") });
    error = out.error || ""; note = out.entry ? `Added ${out.cite}.` : "";
    render();
  };
  content.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.closest("[data-dd-add]")) { e.preventDefault(); addFromFields(); }
    if (e.key === "Enter" && e.target.matches("[data-dd-objection]")) e.preventDefault();
  });
  content.addEventListener("change", e => {
    if (e.target.matches("[data-dd-exhibit]")) { picked = transcripts.find(ex => ex.id === e.target.value) || picked; error = note = ""; return render(); }
    if (e.target.matches("[data-dd-objection]")) setDepoDesignation(e.target.dataset.ddObjection, { objection: e.target.value });
    if (e.target.matches("[data-dd-ruling]")) { setDepoDesignation(e.target.dataset.ddRuling, { ruling: e.target.value }); render(); }
  });
  content.addEventListener("click", e => {
    if (e.target.closest("[data-dd-submit]")) return addFromFields();
    const rm = e.target.closest("[data-dd-remove]");
    if (rm) { removeDepoDesignation(rm.dataset.ddRemove); return render(); }
    const dr = e.target.closest("[data-dd-draft]");
    if (dr) { note = `Saved "${draftDepoDesignations(dr.dataset.ddDraft)}" in Drafts.`; return render(); }
    if (e.target.closest("[data-dd-script]")) { const t = draftDepoReadingScript(picked.id); note = t ? `Saved "${t}" in Drafts.` : ""; render(); }
  });
  await openDialog({ title: "Deposition designations", content, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
