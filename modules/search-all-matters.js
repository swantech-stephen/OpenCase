// Function Module: Search all your matters (#1371). One search across every matter the account keeps: the copies in
// this browser are searched here (they hold the latest changes, and work offline), and the server searches the
// saved copy of any matter this browser has never opened. Nothing is sent anywhere else. Picking a result opens
// that matter and goes to the place.
window.SEARCH_JUMP_KEY = "opencase-search-jump";

/** The matters with a copy in this browser other than the open one: [{ id, data }] */
window.otherMattersInBrowser = async function otherMattersInBrowser() {
  if (!window.idbKeyval || !caseStorageKey) return [];
  const own = caseStorageKey.replace(/:shared:-?\d+$/, "");
  const me = Number(own.split(":").pop());
  const out = [];
  for (const key of await idbKeyval.keys()) {
    if (typeof key !== "string" || key === caseStorageKey) continue;
    const other = key === own ? me : (key.startsWith(`${own}:shared:`) && /^-?\d+$/.test(key.slice(own.length + 8)) ? Number(key.slice(own.length + 8)) : null);
    if (other == null) continue;
    const stored = await idbKeyval.get(key).catch(() => null);
    if (stored && stored.caseData) out.push({ id: other, data: stored.caseData });
  }
  return out;
};

/** Searches every other matter of the account. Returns CaseSearch.searchMany's shape, plus `unreached` when the server couldn't be asked. */
window.searchOtherMatters = async function searchOtherMatters(query) {
  const own = String(caseStorageKey || "").replace(/:shared:-?\d+$/, "");
  const me = Number(own.split(":").pop());
  const current = caseOwnerId || me;
  let listed = [];
  let unreached = false;
  try {
    const res = await fetch("/api/cases");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    listed = (await res.json()).cases || [];
  } catch { unreached = true; }
  const mine = new Map(listed.map(c => [Number(c.id), c]));
  // Only the account's own matters, not ones other people shared (their copies sit under the same kind of key)
  const local = (await otherMattersInBrowser()).filter(c => (unreached ? true : mine.has(c.id) && !mine.get(c.id).archived));
  const titleOf = data => {
    const info = (data && data.caseInfo) || {};
    return info.plaintiff || info.defendant ? `${info.plaintiff || "Plaintiff"} v. ${info.defendant || "Defendant"}` : MatterType.emptyTitle(data);
  };
  const found = CaseSearch.searchMany(local.map(c => ({ id: c.id, name: (mine.get(c.id) || {}).name || titleOf(c.data), data: c.data })), query);
  found.shared = 0;
  if (!unreached) {
    try {
      const skip = [current, ...local.map(c => c.id)].join(",");
      const res = await fetch(`/api/cases/search?q=${encodeURIComponent(query)}&skip=${encodeURIComponent(skip)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const more = await res.json();
      found.matters.push(...(more.matters || []));
      found.total += more.total || 0;
      found.shared = more.sharedSearched || 0;
    } catch { unreached = true; }
  }
  found.matters.sort((a, b) => (a.loose - b.loose) || (b.total - a.total));
  found.unreached = unreached;
  found.searched = unreached ? local.length : listed.filter(c => !c.archived && Number(c.id) !== current).length + found.shared;
  return found;
};

/** Opens another matter and goes to a search result in it once it has loaded */
window.openMatterAt = function openMatterAt(id, result, query) {
  try { sessionStorage.setItem(SEARCH_JUMP_KEY, JSON.stringify({ id: Number(id), result, query })); } catch {}
  return openCaseFor(Number(id));
};

/** After a matter loads: the place a search in another matter was pointing at */
window.resumeSearchJump = function resumeSearchJump() {
  let jump = null;
  try { jump = JSON.parse(sessionStorage.getItem(SEARCH_JUMP_KEY) || "null"); sessionStorage.removeItem(SEARCH_JUMP_KEY); } catch {}
  if (!jump || !jump.result) return false;
  const own = String(caseStorageKey || "").replace(/:shared:-?\d+$/, "");
  if ((caseOwnerId || Number(own.split(":").pop())) !== jump.id) return false;   // the switch didn't happen
  setTimeout(() => goToSearchResult(jump.result, jump.query), 0);
  return true;
};

window.openSearchAllMatters = function openSearchAllMatters(query = "") {
  const box = document.createElement("div");
  box.className = "search-all-matters";
  box.innerHTML = `
    <form class="search-all-form" role="search">
      <input type="search" class="field-input" name="q" aria-label="${esc(tr("Search all your matters"))}" placeholder="${esc(tr("A word, a name, a number…"))}" autocomplete="off" spellcheck="false">
      <button type="submit" class="btn btn-primary">${esc(tr("Search"))}</button>
    </form>
    <p class="muted search-all-status" role="status">${esc(tr("Searches the documents, facts, people, dates and notes of your other matters. Nothing leaves this computer and your SuperSuit server."))}</p>
    <div class="search-all-results"></div>`;
  const input = box.querySelector("input"), status = box.querySelector(".search-all-status"), list = box.querySelector(".search-all-results");
  let found = null;
  const run = async () => {
    const q = input.value.trim();
    list.innerHTML = "";
    if (q.length < CaseSearch.MIN_QUERY) { status.textContent = tr("Type at least {n} characters.").replace("{n}", CaseSearch.MIN_QUERY); return; }
    status.textContent = tr("Searching…");
    found = await searchOtherMatters(q);
    if (input.value.trim() !== q) return;   // a newer search is under way
    const n = found.matters.length;
    status.textContent = (n ? tr("Found in {n} of your other matters.").replace("{n}", n) : found.searched ? tr("Nothing in your other matters has that.") : tr("You have no other matters to search."))
      + (found.unreached ? ` ${tr("The server couldn't be reached, so only the matters kept in this browser were searched.")}` : "");
    list.innerHTML = found.matters.map((m, mi) => `
      <section class="search-all-matter">
        <h3>${esc(m.name)} <span class="muted">${esc(String(m.total))}</span>${m.sharedBy ? ` <span class="search-all-shared">${esc(tr("Shared by {who}").replace("{who}", m.sharedBy))}</span>` : ""}</h3>
        <ul>${m.results.map((r, ri) => `<li><button type="button" class="search-all-hit" data-m="${mi}" data-r="${ri}">
          <span class="search-all-where">${esc(tr(r.group))} · ${esc(r.label)}</span>
          <span class="search-all-snippet">${esc(r.snippet.before)}<mark>${esc(r.snippet.match)}</mark>${esc(r.snippet.after)}</span></button></li>`).join("")}</ul>
      </section>`).join("");
  };
  box.querySelector("form").addEventListener("submit", ev => { ev.preventDefault(); run(); });
  // Enter searches; it doesn't press the dialog's own button
  input.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); run(); } });
  list.addEventListener("click", ev => {
    const btn = ev.target.closest(".search-all-hit");
    if (!btn || !found) return;
    const m = found.matters[Number(btn.dataset.m)];
    openMatterAt(m.id, m.results[Number(btn.dataset.r)].result, found.query);
  });
  if (query) { input.value = query; run(); }
  openDialog({ title: "Search all your matters", content: box, actions: [{ label: "Close", value: "close" }] });
  setTimeout(() => input.focus(), 0);
};
