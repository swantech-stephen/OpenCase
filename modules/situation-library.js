// Function Module: the Situations launcher. The tools for one kind of problem (a deposit, unpaid wages, a ticket,
// a divorce...) used to fill the Evidence menu; they live in one searchable dialog instead, grouped by topic, with
// the case's own kind pinned at the top. The buttons are in opencase.html (#situationLibrary); this only shows,
// filters and closes it. The command palette (Ctrl+K) finds them too.

const slibEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.situationLibraryState = { topic: "", query: "" };

// The words a person might use for a button: its title and description, plus the kind's own search words
window.situationItemWords = function situationItemWords(btn) {
  const fn = (btn.getAttribute("onclick") || "").replace(/\(.*$/, "");
  const kind = (window.CaseKinds ? CaseKinds.KINDS : []).find(k => k.open === fn);
  return [btn.textContent, kind && kind.label, kind && kind.detail, ...((kind && kind.words) || [])].filter(Boolean).join(" ").toLowerCase();
};

window.filterSituationLibrary = function filterSituationLibrary() {
  const dlg = document.getElementById("situationLibrary");
  if (!dlg) return 0;
  const { topic, query } = situationLibraryState;
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  dlg.querySelectorAll(".slib-topic").forEach(sec => {
    let inSec = 0;
    const topicOk = !topic || sec.dataset.topic === topic;
    sec.querySelectorAll(".slib-item").forEach(btn => {
      const ok = topicOk && (!words.length || words.every(w => situationItemWords(btn).includes(w)));
      btn.hidden = !ok;
      if (ok) inSec++;
    });
    sec.hidden = !inSec;
    shown += inSec;
  });
  dlg.querySelectorAll(".slib-topic-chip").forEach(c => c.setAttribute("aria-pressed", String(c.dataset.topic === topic)));
  const empty = document.getElementById("situationEmpty");
  if (empty) empty.hidden = shown > 0;
  return shown;
};

window.setSituationTopic = function setSituationTopic(topic) {
  situationLibraryState.topic = topic || "";
  filterSituationLibrary();
};

// The case's chosen kind, a guess from its details, and the case interview for "I don't know yet"
window.renderSituationPinned = function renderSituationPinned() {
  const box = document.getElementById("situationPinned");
  if (!box || !window.CaseKinds) return;
  const cur = CaseKinds.current(window.caseData);
  const guess = cur ? null : CaseKinds.suggest(window.caseData || {});
  const guessKind = guess ? CaseKinds.byId(guess.id) : null;
  const pin = (k, label, cls) => `<button type="button" class="btn ${cls}" data-slib-open="${slibEsc(k.open)}">${slibEsc(label)}</button>`;
  const parts = [];
  if (cur && cur.id !== "other") parts.push(pin(cur, `Your case: ${cur.label}`, "btn-primary"));
  if (guessKind && guessKind.id !== "other") parts.push(pin(guessKind, `Might fit: ${guessKind.label}`, ""));
  parts.push(`<button type="button" class="btn" data-slib-open="openCaseInterview">Not sure? Case interview</button>`);
  // Situation tools opened lately, so going back to one is a single click
  const items = [...document.querySelectorAll("#situationLibrary .slib-item")];
  const { recent } = RecentTools.order(items, recentToolLabels(), b => recentToolLabelOf(b));
  recent.slice(0, 4).forEach(b => parts.push(`<button type="button" class="btn btn-ghost slib-recent" data-slib-recent="${slibEsc(recentToolLabelOf(b))}" title="Opened recently">${slibEsc(recentToolLabelOf(b))}</button>`));
  box.innerHTML = parts.join("");
};

window.renderSituationTopics = function renderSituationTopics() {
  const box = document.getElementById("situationTopics");
  if (!box) return;
  const chip = (id, label) => `<button type="button" class="slib-topic-chip" data-topic="${slibEsc(id)}" aria-pressed="false">${slibEsc(label)}</button>`;
  box.innerHTML = chip("", "All") + [...document.querySelectorAll("#situationLibrary .slib-topic")]
    .map(sec => chip(sec.dataset.topic, sec.querySelector(".slib-topic-title")?.textContent.trim() || sec.dataset.topic)).join("");
};

window.openSituationLibrary = function openSituationLibrary(query) {
  const dlg = document.getElementById("situationLibrary");
  if (!dlg) return;
  situationLibraryState.topic = "";
  situationLibraryState.query = String(query || "");
  const input = document.getElementById("situationSearch");
  if (input) input.value = situationLibraryState.query;
  renderSituationTopics();
  renderSituationPinned();
  filterSituationLibrary();
  if (!dlg.open) dlg.showModal();
  dlg.querySelector(".slib-body").scrollTop = 0;
  input?.focus();
};

window.closeSituationLibrary = function closeSituationLibrary() {
  const dlg = document.getElementById("situationLibrary");
  if (dlg && dlg.open) dlg.close();
};

window.setupSituationLibrary = function setupSituationLibrary() {
  const dlg = document.getElementById("situationLibrary");
  if (!dlg || dlg.dataset.ready) return;
  dlg.dataset.ready = "1";
  document.getElementById("situationSearch")?.addEventListener("input", e => {
    situationLibraryState.query = e.target.value;
    filterSituationLibrary();
  });
  dlg.addEventListener("click", e => {
    if (e.target === dlg) return closeSituationLibrary(); // the backdrop
    const chip = e.target.closest(".slib-topic-chip");
    if (chip) return setSituationTopic(chip.dataset.topic);
    const again = e.target.closest("[data-slib-recent]");
    if (again) {
      const want = again.dataset.slibRecent.toLowerCase();
      const item = [...dlg.querySelectorAll(".slib-item")].find(b => recentToolLabelOf(b).trim().toLowerCase() === want);
      if (item) item.click(); else closeSituationLibrary();
      return;
    }
    const pinned = e.target.closest("[data-slib-open]");
    if (pinned) {
      closeSituationLibrary();
      const fn = window[pinned.dataset.slibOpen];
      if (typeof fn === "function") fn();
      return;
    }
    // A tool's own onclick has already opened its panel; this dialog steps out of the way
    if (e.target.closest(".slib-item")) closeSituationLibrary();
  });
  // Enter in the search box opens the only (or first) match
  document.getElementById("situationSearch")?.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    const first = dlg.querySelector(".slib-item:not([hidden])");
    if (first) { e.preventDefault(); first.click(); }
  });
};
