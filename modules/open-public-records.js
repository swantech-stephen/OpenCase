// Function Module: openPublicRecords — the Research dialog for one person or organization in People (issue #217):
// federal cases from CourtListener and company registrations from OpenCorporates shown in place, links to the
// other official searches, and the findings saved on the person with their source, date and an optional capture.
window.recordsStateOf = function recordsStateOf() {
  const j = Jurisdictions.forCase(caseData);
  return j && j.kind === "state" ? { name: j.name, code: `us_${String(j.id).toLowerCase()}` } : { name: "", code: "" };
};

window.fetchRecords = async function fetchRecords(kind, name, jurisdiction = "") {
  const res = await fetch(`/api/records/${kind}?q=${encodeURIComponent(name)}${jurisdiction ? `&jurisdiction=${jurisdiction}` : ""}`);
  const out = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(out.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
  return out;
};

window.openPublicRecords = async function openPublicRecords(personId) {
  const person = People.list(caseData).find(p => p.id === personId);
  if (!person) return;
  if (!person.name) { notify("Give the person a name first.", "info"); return; }
  const state = recordsStateOf();
  const srcs = PublicRecords.sources(person, { state: state.name });
  const readOnly = Boolean(window.isSharedReadOnly);
  const wrap = document.createElement("div");
  wrap.className = "records-dialog";
  const results = { dockets: null, companies: null };
  const shown = {}; // finding title by result key, for saving

  const savedHtml = () => {
    const list = person.records || [];
    if (!list.length) return `<p class="muted">Nothing saved yet. Save what you find: each finding keeps its source and the date you found it.</p>`;
    return `<ul class="records-saved">${list.map(r => `<li data-rec="${esc(r.id)}">
      <strong>${esc(r.title)}</strong>${r.summary ? ` <span class="muted">${esc(r.summary)}</span>` : ""}
      <span class="records-meta">${esc(r.source)} · found ${esc(String(r.at).slice(0, 10))}${r.url ? ` · <a href="${esc(r.url)}" target="_blank" rel="noopener">source</a>` : ""}${r.url ? ` · <a href="${esc(PublicRecords.archiveUrl(r.url))}" target="_blank" rel="noopener">archived copies</a>` : ""}${r.exhibit ? ` · captured as ${esc(r.exhibit)}` : ""}</span>
      ${readOnly ? "" : `<span class="records-row-buttons">${r.url && !r.exhibit ? `<button type="button" class="btn-action" data-capture="${esc(r.id)}" title="Save the source page as a dated exhibit">Capture page</button>` : ""}<button type="button" class="btn-action" data-unsave="${esc(r.id)}" aria-label="Remove this finding">✕</button></span>`}
    </li>`).join("")}</ul>`;
  };
  let checkNote = "";
  const conflictsHtml = () => {
    const list = person.recordConflicts || [];
    const byId = id => (person.records || []).find(r => r.id === id);
    return `<p class="muted">Sets the findings above against what ${esc(person.name)} said in their deposition${PublicRecords.isOrganization(person) || person.role === "Party" ? " and answers" : ""}. Only conflicts quoted word for word are kept.</p>
      ${readOnly ? "" : `<button type="button" class="btn" data-check-testimony>Check against their testimony</button>`}
      <span class="records-check-note" role="status">${esc(checkNote)}</span>
      ${list.length ? `<ul class="records-conflicts">${list.map(c => `<li data-conflict="${esc(c.id)}">
        <div><span class="muted">${esc(c.who || "They said")} (${esc(c.statement)}):</span> “${esc(c.statementQuote)}”</div>
        <div><span class="muted">But ${esc((byId(c.findingId) || {}).source || "the record")} shows:</span> “${esc(c.findingQuote)}”</div>
        <div class="records-why">${esc(c.why)}</div></li>`).join("")}</ul>` : ""}`;
  };
  const isSaved = url => (person.records || []).some(r => r.url && r.url === url);
  const resultRow = (key, title, summary, url) => {
    shown[key] = { title, summary, url };
    return `<li><a href="${esc(url)}" target="_blank" rel="noopener">${esc(title)}</a>${summary ? `<div class="muted">${esc(summary)}</div>` : ""}
      ${readOnly ? "" : isSaved(url) ? `<span class="records-done">Saved</span>` : `<button type="button" class="btn-action" data-save="${esc(key)}">Save to ${esc(person.name)}</button>`}</li>`;
  };
  const resultsHtml = (kind) => {
    const r = results[kind];
    if (!r) return "";
    if (r.loading) return `<p class="muted">Searching…</p>`;
    if (r.error) return `<p class="records-error">${esc(r.error)}</p>`;
    if (!r.results.length) return `<p class="muted">Nothing found${kind === "dockets" ? " in federal courts. State and county courts aren't covered here: use the searches below" : ""}.</p>`;
    const rows = kind === "dockets"
      ? r.results.map((d, i) => resultRow(`d${i}`, PublicRecords.docketTitle(d), PublicRecords.docketSummary(d), d.url))
      : r.results.map((c, i) => resultRow(`c${i}`, PublicRecords.companyTitle(c), PublicRecords.companySummary(c), c.url));
    return `<p class="muted">${r.count} found${r.count > r.results.length ? `, the ${r.results.length} most recent shown` : ""}. A name match isn't proof it's the same ${kind === "dockets" ? "party" : "company"}.</p><ul class="records-results">${rows.join("")}</ul>`;
  };
  const draw = () => {
    const groups = [...new Set(srcs.map(s => s.group))];
    wrap.innerHTML = `
      <p class="muted">Public sources only: courts and official registries. Nothing is sent to data brokers.</p>
      ${srcs.filter(s => s.api).map(s => `<section class="records-source">
        <div class="records-source-head"><strong>${esc(s.label)}</strong>
          <span><button type="button" class="btn" data-run="${esc(s.id)}">${results[s.id] && !results[s.id].loading ? "Search again" : "Search"}</button>
          <a class="btn-link" href="${esc(s.url)}" target="_blank" rel="noopener">Open site</a></span></div>
        <div class="records-out" data-out="${esc(s.id)}">${resultsHtml(s.id)}</div>
      </section>`).join("")}
      <h3 class="people-heading">More searches</h3>
      ${groups.map(g => {
        const links = srcs.filter(s => s.group === g && !s.api);
        return links.length ? `<p class="records-links"><span class="muted">${esc(g)}:</span> ${links.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(" · ")}</p>` : "";
      }).join("")}
      ${readOnly ? "" : `<details class="records-manual"><summary>Save something you found elsewhere</summary>
        <input class="field-input" data-manual="title" placeholder="What you found, e.g. Registered agent: Jane Roe, 1 Main St" aria-label="What you found">
        <input class="field-input" data-manual="url" placeholder="Source web address (https://…)" aria-label="Source web address">
        <input class="field-input" data-manual="source" placeholder="Source, e.g. Georgia Secretary of State" aria-label="Source">
        <button type="button" class="btn" data-manual-save>Save finding</button></details>`}
      <h3 class="people-heading">Saved for ${esc(person.name)}</h3>
      <div data-saved>${savedHtml()}</div>
      <h3 class="people-heading">Against their testimony</h3>
      ${conflictsHtml()}`;
  };
  const run = async kind => {
    results[kind] = { loading: true };
    draw();
    try {
      const out = await fetchRecords(kind, person.name, kind === "companies" ? state.code : "");
      results[kind] = out;
    } catch (err) {
      results[kind] = { error: err.message };
    }
    draw();
  };
  const save = finding => {
    const out = PublicRecords.addFinding(person, finding);
    if (out.error) { notify(out.error, "error"); return null; }
    saveCaseState();
    draw();
    return out.finding;
  };

  wrap.addEventListener("click", async ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.run) return run(btn.dataset.run);
    if (btn.dataset.save) {
      const r = shown[btn.dataset.save];
      if (r) save({ kind: btn.dataset.save[0] === "d" ? "case" : "company", source: btn.dataset.save[0] === "d" ? "CourtListener" : "OpenCorporates", ...r });
      return;
    }
    if (btn.hasAttribute("data-check-testimony")) {
      btn.disabled = true;
      checkNote = "Checking…";
      draw();
      try {
        const out = await checkPersonRecords(person.id);
        checkNote = `${out.added.length} conflict${out.added.length === 1 ? "" : "s"} found${out.dropped.length ? `; ${out.dropped.length} the AI suggested couldn't be checked word for word and ${out.dropped.length === 1 ? "was" : "were"} left out` : ""}.`;
      } catch (err) { checkNote = err.message; }
      draw();
      return;
    }
    if (btn.dataset.unsave) { PublicRecords.removeFinding(person, btn.dataset.unsave); saveCaseState(); draw(); return; }
    if (btn.dataset.capture) {
      const rec = (person.records || []).find(r => r.id === btn.dataset.capture);
      if (!rec) return;
      btn.disabled = true;
      const ex = await captureWebPage(rec.url);
      if (ex) { rec.exhibit = ex.id; saveCaseState(); }
      draw();
      return;
    }
    if (btn.hasAttribute("data-manual-save")) {
      const val = k => wrap.querySelector(`[data-manual="${k}"]`).value;
      if (val("url") && !/^https?:\/\//.test(val("url").trim())) { notify("The source address should start with https://", "error"); return; }
      save({ kind: "note", title: val("title"), url: val("url"), source: val("source") || "Entered by hand" });
    }
  });
  draw();
  // Federal cases load straight away: they need no token beyond the server's CourtListener setup
  run("dockets");
  await openDialog({ title: `Research: ${person.name}`, content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
