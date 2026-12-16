// Function Module: the Ctrl+F case search widget (issue #65)
// A floating panel at the top of the workspace. It searches the case data (see case-search.js), lists every match
// grouped by area with a short snippet, and goToSearchResult() (go-to-search-result.js) takes you to the one you pick.
// Everything is built with DOM calls and textContent, never innerHTML, since the text searched is case content.

const CASE_SEARCH_DEBOUNCE_MS = 150;
const CASE_SEARCH_MORE_STEP = 25;

/** The panel's elements, built on first use */
window.caseSearchPanel = function caseSearchPanel() {
  const state = window.caseSearchState;
  if (state.panel) return state.panel;

  const panel = document.createElement("div");
  panel.id = "caseSearch";
  panel.className = "case-search hidden";
  panel.setAttribute("role", "search");
  panel.setAttribute("aria-label", "Search this case");

  const bar = document.createElement("div");
  bar.className = "case-search-bar";
  const input = document.createElement("input");
  input.id = "caseSearchInput";
  input.type = "search";
  input.className = "field-input case-search-input";
  input.placeholder = "Search evidence, chronology, counts, documents…";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", "caseSearchResults");
  input.setAttribute("aria-label", "Search this case");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn-action btn-icon case-search-close";
  close.title = "Close search (Esc)";
  close.setAttribute("aria-label", "Close search");
  close.textContent = "×";
  close.addEventListener("click", () => closeCaseSearch());
  // Search by meaning (#450): shown when an embedding model is set in AI settings
  const meaning = document.createElement("button");
  meaning.type = "button";
  meaning.className = "btn-action case-search-meaning";
  meaning.textContent = "By meaning";
  meaning.title = "Find pages by what they mean, not only their exact words";
  meaning.setAttribute("aria-pressed", "false");
  meaning.addEventListener("click", () => {
    state.meaning = !state.meaning;
    meaning.setAttribute("aria-pressed", String(state.meaning));
    input.focus();
    runCaseSearch();
  });
  bar.append(input, meaning, close);

  const status = document.createElement("div");
  status.id = "caseSearchStatus";
  status.className = "case-search-status muted";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const results = document.createElement("div");
  results.id = "caseSearchResults";
  results.className = "case-search-results";
  results.setAttribute("role", "listbox");
  results.setAttribute("aria-label", "Search results");

  const hint = document.createElement("div");
  hint.className = "case-search-hint muted";
  hint.textContent = "↑ ↓ choose · Enter go to it · Esc close · press Ctrl+F again for the browser's own find";

  panel.append(bar, status, results, hint);
  document.body.appendChild(panel);

  input.addEventListener("input", () => {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => runCaseSearch(), CASE_SEARCH_DEBOUNCE_MS);
  });
  input.addEventListener("keydown", handleCaseSearchKey);
  results.addEventListener("click", (e) => {
    const more = e.target.closest("[data-search-more]");
    if (more) return showMoreCaseSearchResults(more.dataset.searchMore);
    const row = e.target.closest("[data-result]");
    if (row) {
      selectCaseSearchResult(Number(row.dataset.result), false);
      activateCaseSearchResult();
    }
  });

  state.panel = { root: panel, input, status, results, meaning };
  return state.panel;
};

/**
 * Ctrl+F / Cmd+F. Opens the widget and takes the keystroke, even from a text field, because the browser's own find
 * can't see collapsed or not-yet-drawn content. Pressing it again while the search box already has focus is left to
 * the browser, so its native find is still one shortcut away. Left alone too while a dialog is open (the page viewer
 * and the document editor cover the page), where the browser's find works on what you can see.
 */
window.handleCaseSearchShortcut = function handleCaseSearchShortcut(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || String(e.key).toLowerCase() !== "f") return;
  if (!document.getElementById("workspace")) return;
  if (document.querySelector("dialog[open]")) return;
  const state = window.caseSearchState;
  if (state.open && state.panel && document.activeElement === state.panel.input) return;
  e.preventDefault();
  openCaseSearch();
};

window.openCaseSearch = function openCaseSearch() {
  const state = window.caseSearchState;
  const panel = caseSearchPanel();
  if (!state.open) state.returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  state.open = true;
  panel.root.classList.remove("hidden");
  const byMeaning = typeof meaningAvailable === "function" && meaningAvailable();
  panel.meaning.hidden = !byMeaning;
  if (!byMeaning) state.meaning = false;

  // Start from the selected text, like a browser's find does
  const picked = String(window.getSelection ? window.getSelection() : "").trim();
  if (picked && picked.length >= CaseSearch.MIN_QUERY && picked.length <= 120 && !/\n/.test(picked)) panel.input.value = picked;

  panel.input.focus();
  panel.input.select();
  runCaseSearch();
};

window.closeCaseSearch = function closeCaseSearch() {
  const state = window.caseSearchState;
  if (!state.open) return;
  clearTimeout(state.timer);
  state.open = false;
  state.panel.root.classList.add("hidden");
  const back = state.returnFocus;
  state.returnFocus = null;
  if (back && document.contains(back)) back.focus({ preventScroll: true });
};

/** Runs the search for what is in the box and draws the results. Called after the typing pauses. */
window.runCaseSearch = function runCaseSearch() {
  const state = window.caseSearchState;
  const { input } = caseSearchPanel();
  if (input.value.trim() !== state.query) state.more = {};
  state.query = input.value.trim();
  if (state.meaning) return runCaseMeaningSearch();
  state.results = CaseSearch.search(window.caseData, state.query, { perGroupById: state.more });
  state.selected = 0;
  renderCaseSearchResults();
};

/** The search box in By meaning mode: pages close in meaning to what is typed, best first. */
window.runCaseMeaningSearch = async function runCaseMeaningSearch() {
  const state = window.caseSearchState;
  const { results: box, status, input } = caseSearchPanel();
  const query = state.query;
  const ticket = (state.meaningTicket = (state.meaningTicket || 0) + 1);
  box.textContent = "";
  state.rows = [];
  state.results = null;
  input.removeAttribute("aria-activedescendant");
  if (query.length < 3) { status.textContent = "Describe what you're looking for, in your own words."; return; }
  status.textContent = "Searching by meaning…";
  let out;
  try { out = await meaningSearch(query, { max: 15 }); }
  catch (err) { if (ticket === state.meaningTicket) status.textContent = err.message || String(err); return; }
  if (ticket !== state.meaningTicket || !state.meaning) return;
  status.textContent = out.hits.length
    ? `${out.hits.length} ${out.hits.length === 1 ? "page" : "pages"} close in meaning to “${query}”.${out.missing ? ` ${out.missing} passages are still being indexed.` : ""}`
    : out.note || "Nothing close in meaning.";
  const frag = document.createDocumentFragment();
  out.hits.forEach(hit => {
    const index = state.rows.length;
    state.rows.push({ meaningHit: hit });
    const row = document.createElement("div");
    row.className = "case-search-row";
    row.id = `caseSearchRow${index}`;
    row.dataset.result = String(index);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    const where = document.createElement("span");
    where.className = "case-search-where";
    where.textContent = hit.page;
    const snippet = document.createElement("span");
    snippet.className = "case-search-snippet";
    snippet.textContent = hit.line;
    row.append(where, snippet);
    frag.appendChild(row);
  });
  box.appendChild(frag);
  state.selected = 0;
  selectCaseSearchResult(0, true);
};

/** Shows more of one area's results, which are capped at first */
window.showMoreCaseSearchResults = function showMoreCaseSearchResults(areaId) {
  const state = window.caseSearchState;
  const group = state.results?.groups.find(g => g.id === areaId);
  if (!group) return;
  state.more[areaId] = group.results.length + CASE_SEARCH_MORE_STEP;
  const keep = state.selected;
  state.results = CaseSearch.search(window.caseData, state.query, { perGroupById: state.more });
  state.selected = keep;
  renderCaseSearchResults();
  caseSearchPanel().input.focus();
};

/** Draws the grouped results. The flat list of rows (`state.rows`) is what the arrow keys walk. */
window.renderCaseSearchResults = function renderCaseSearchResults() {
  const state = window.caseSearchState;
  const { results: box, status, input } = caseSearchPanel();
  const r = state.results;
  box.textContent = "";
  state.rows = [];

  if (!r || !state.query || state.query.length < CaseSearch.MIN_QUERY) {
    status.textContent = state.query ? `Type at least ${CaseSearch.MIN_QUERY} characters.` : "Searches evidence text, the answer, discovery, filings, chronology, counts, relief, interrogatories and documents.";
    input.removeAttribute("aria-activedescendant");
    return;
  }
  if (r.total === 0) {
    status.textContent = `No matches for “${state.query}”.`;
    input.removeAttribute("aria-activedescendant");
    return;
  }
  status.textContent = (r.loose ? `No exact match for “${state.query}”. ${r.total} ${r.total === 1 ? "place has" : "places have"} all of its words` : `${r.total} ${r.total === 1 ? "match" : "matches"}`)
    + ` in ${r.groups.length} ${r.groups.length === 1 ? "area" : "areas"}` + (r.hidden ? `, showing ${r.shown}` : "");

  const frag = document.createDocumentFragment();
  let lastScope = "";
  for (const group of r.groups) {
    if (group.scope !== lastScope) {
      lastScope = group.scope;
      const scope = document.createElement("div");
      scope.className = "case-search-scope";
      scope.textContent = group.scope === "Sidebar" ? "Left sidebar" : "Workspace";
      frag.appendChild(scope);
    }
    const head = document.createElement("div");
    head.className = "case-search-group";
    head.setAttribute("role", "presentation");
    head.textContent = `${group.label} (${group.total})`;
    frag.appendChild(head);

    for (const result of group.results) {
      const index = state.rows.length;
      state.rows.push(result);
      const row = document.createElement("div");
      row.className = "case-search-row";
      row.id = `caseSearchRow${index}`;
      row.dataset.result = String(index);
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", "false");

      const where = document.createElement("span");
      where.className = "case-search-where";
      where.textContent = result.label + (result.field && !/^(Page text|Value|Text)$/.test(result.field) ? ` · ${result.field}` : "");
      const snippet = document.createElement("span");
      snippet.className = "case-search-snippet";
      const mark = document.createElement("mark");
      mark.textContent = result.snippet.match;
      snippet.append(result.snippet.before, mark, result.snippet.after);
      row.append(where, snippet);
      frag.appendChild(row);
    }
    if (group.hidden > 0) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "btn-link case-search-more";
      more.dataset.searchMore = group.id;
      more.textContent = group.results.length === 0
        ? `Show ${Math.min(group.hidden, CASE_SEARCH_MORE_STEP)} of ${group.hidden} more matches here`
        : `${group.hidden} more in ${group.label}. Show ${Math.min(group.hidden, CASE_SEARCH_MORE_STEP)} more`;
      frag.appendChild(more);
    }
  }
  box.appendChild(frag);
  selectCaseSearchResult(Math.min(state.selected, state.rows.length - 1), true);
};

/** Marks one row as the chosen one. `quiet` skips scrolling the list to it. */
window.selectCaseSearchResult = function selectCaseSearchResult(index, quiet) {
  const state = window.caseSearchState;
  const { results: box, input } = caseSearchPanel();
  if (!state.rows.length) return;
  state.selected = (index + state.rows.length) % state.rows.length;
  box.querySelectorAll('[aria-selected="true"]').forEach(el => el.setAttribute("aria-selected", "false"));
  const row = document.getElementById(`caseSearchRow${state.selected}`);
  if (!row) return;
  row.setAttribute("aria-selected", "true");
  input.setAttribute("aria-activedescendant", row.id);
  if (!quiet) row.scrollIntoView({ block: "nearest" });
};

/** Goes to the chosen result in the workspace. The panel stays open so you can step through the others. */
window.activateCaseSearchResult = function activateCaseSearchResult() {
  const state = window.caseSearchState;
  const result = state.rows[state.selected];
  if (result && result.meaningHit) openMeaningHit(result.meaningHit);
  else if (result) goToSearchResult(result, state.query);
};

window.handleCaseSearchKey = function handleCaseSearchKey(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closeCaseSearch();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const state = window.caseSearchState;
    // A pending search runs now, so the arrows and Enter act on what is typed
    if (state.timer) { clearTimeout(state.timer); state.timer = null; if (caseSearchPanel().input.value.trim() !== state.query) runCaseSearch(); }
    selectCaseSearchResult(state.selected + (e.key === "ArrowDown" ? 1 : -1), false);
  } else if (e.key === "Enter") {
    e.preventDefault();
    const state = window.caseSearchState;
    if (state.timer) { clearTimeout(state.timer); state.timer = null; if (caseSearchPanel().input.value.trim() !== state.query) runCaseSearch(); }
    activateCaseSearchResult();
  }
};
