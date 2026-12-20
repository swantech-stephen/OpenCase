// Function Module: openPrecedentSearch (dialog: search CourtListener, save results to the case)
window.openPrecedentSearch = function openPrecedentSearch() {
  const PS = PrecedentSearch;
  const dialog = document.createElement("dialog");
  dialog.className = "app-dialog precedent-dialog";
  dialog.setAttribute("aria-labelledby", "precedentTitle");
  dialog.innerHTML = `
    <form method="dialog" class="app-dialog-form" id="precedentForm">
      <h2 id="precedentTitle" class="app-dialog-title">Case law search</h2>
      <p class="panel-hint">Searches published opinions on CourtListener (Free Law Project). Results are shown as returned; read the opinion before relying on it. Saved cases can be cited in any draft by typing # and part of the case name.</p>
      <div class="precedent-search-row">
        <input id="precedentQuery" class="field-input" type="search" placeholder="Issue, claim or phrase, e.g. breach of implied warranty" autocomplete="off" spellcheck="false" aria-label="Search terms">
        <button type="submit" class="btn btn-primary" id="precedentGo" value="search">Search</button>
      </div>
      <div class="precedent-filters">
        <label class="field"><span class="field-label">Court</span>
          <select id="precedentCourt" class="field-input">
            ${Object.entries(PS.COURT_GROUPS).map(([k, g]) => `<option value="${esc(k)}">${esc(g.label)}</option>`).join("")}
          </select></label>
        <label class="field"><span class="field-label">Filed after</span><input id="precedentAfter" class="field-input" type="date"></label>
        <label class="field"><span class="field-label">Filed before</span><input id="precedentBefore" class="field-input" type="date"></label>
      </div>
      <div class="precedent-suggest"><button type="button" class="btn" id="precedentSuggest" data-requires-ai>Suggest searches</button><span id="precedentChips" class="precedent-chips"></span></div>
      <div id="precedentStatus" class="panel-hint" role="status"></div>
      <div id="precedentResults" class="precedent-results"></div>
      <h3 class="precedent-saved-heading">Saved to this case</h3>
      <div id="precedentSaved" class="precedent-results"></div>
      <div class="app-dialog-actions"><button type="button" class="btn" id="precedentClose">Close</button></div>
    </form>`;
  document.body.appendChild(dialog);
  const $ = id => dialog.querySelector("#" + id);
  let lastResults = [];

  const cardHtml = (p, saved) => `
    <article class="precedent-card" data-id="${esc(p.id)}">
      <div class="precedent-card-head">
        <a class="precedent-name" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.caseName)}</a>
        <button type="button" class="btn precedent-action" data-action="${saved ? "remove" : "save"}" data-id="${esc(p.id)}" ${!saved && isPrecedentSaved(p.id) ? "disabled" : ""}>${saved ? "Remove" : isPrecedentSaved(p.id) ? "Saved" : "Save to case"}</button>
      </div>
      <div class="precedent-meta">${[p.court, p.dateFiled, ...(p.citations || []), p.docketNumber && `No. ${p.docketNumber}`].filter(Boolean).map(esc).join(" · ")}</div>
      ${p.snippet && !saved ? `<p class="precedent-snippet">${esc(p.snippet)}</p>` : ""}
    </article>`;

  const renderSaved = () => {
    const saved = listPrecedents();
    $("precedentSaved").innerHTML = saved.length ? saved.map(p => cardHtml(p, true)).join("") : `<p class="panel-hint">Nothing saved yet.</p>`;
  };
  const renderResults = () => {
    $("precedentResults").innerHTML = lastResults.map(p => cardHtml(p, false)).join("");
  };

  const search = async () => {
    const q = $("precedentQuery").value.trim();
    const status = $("precedentStatus");
    if (!q) { status.textContent = "Enter something to search for."; return; }
    const params = new URLSearchParams({ q, court: $("precedentCourt").value });
    if ($("precedentAfter").value) params.set("after", $("precedentAfter").value);
    if ($("precedentBefore").value) params.set("before", $("precedentBefore").value);
    status.textContent = "Searching CourtListener…";
    $("precedentGo").disabled = true;
    try {
      const res = await fetch("/api/precedent/search?" + params.toString());
      let data = null;
      try { data = await res.json(); } catch { /* not JSON */ }
      if (res.status === 401 || res.status === 403) throw new Error("Your session has expired. Reload the page and log in again.");
      if (!res.ok) throw new Error((data && data.error) || `Search failed (HTTP ${res.status}).`);
      lastResults = data.results || [];
      status.textContent = lastResults.length
        ? `Showing ${lastResults.length} of ${data.count} matching opinions.`
        : "No opinions matched. Try fewer or broader terms, or widen the court filter.";
      renderResults();
    } catch (err) {
      lastResults = [];
      renderResults();
      status.textContent = err.message === "Failed to fetch" ? "Couldn't reach the SuperSuit server." : err.message;
    } finally {
      $("precedentGo").disabled = false;
    }
  };

  $("precedentForm").addEventListener("submit", e => { e.preventDefault(); search(); });
  $("precedentClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", e => {
    const btn = e.target.closest(".precedent-action");
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === "save") {
      const result = lastResults.find(r => r.id === id);
      if (result && savePrecedent(result)) notify("Saved to this case.", "success");
    } else {
      removePrecedent(id);
    }
    renderSaved();
    renderResults();
  });

  $("precedentSuggest").addEventListener("click", async () => {
    const status = $("precedentStatus");
    status.textContent = "Asking the AI for search ideas…";
    try {
      const queries = await suggestPrecedentSearches();
      status.textContent = queries.length ? "Click a suggestion to use it." : "The AI gave no suggestions.";
      $("precedentChips").innerHTML = queries.map(q => `<button type="button" class="chat-chip precedent-chip">${esc(q)}</button>`).join("");
      $("precedentChips").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { $("precedentQuery").value = b.textContent; search(); }));
    } catch (err) {
      status.textContent = err.message;
    }
  });

  renderSaved();
  dialog.showModal();
  if (window.applyAiAvailability) applyAiAvailability();
  $("precedentQuery").focus();
};
