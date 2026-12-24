// Function Module: the command palette (Ctrl+K / Cmd+K, issue #171). One box that runs any command in the menus,
// switches workspace tabs, opens the case board and other tools, and searches the whole case (CaseSearch).

window.commandPaletteState = { open: false, items: [], selected: 0, returnFocus: null };

// Every command in the workspace's menus (New document, Evidence, Case, Motions & trial, File, Demos), read from the page so it stays in step with them
window.commandPaletteCommands = function commandPaletteCommands() {
  const out = [];
  document.querySelectorAll("#workspace details.menu, header details.menu").forEach(menu => {
    const menuName = menu.querySelector("summary")?.textContent.trim() || "";
    menu.querySelectorAll(".menu-item").forEach(btn => {
      // A titled item (the demo cases) goes by its title; an item under a heading is grouped by it
      const label = (btn.querySelector(".menu-item-title") || btn).textContent.replace(/\s+/g, " ").trim();
      // A menu item's one-line description is searched too, so "hearsay" finds the tool that explains it
      const detail = btn.querySelector(".menu-item-desc")?.textContent.replace(/\s+/g, " ").trim() || btn.title || "";
      let at = btn.parentElement?.id === "demoCasesMenu" ? btn.parentElement : btn;
      while (at && !at.classList?.contains("menu-heading") && !at.classList?.contains("menu-divider")) at = at.previousElementSibling;
      const group = at?.classList.contains("menu-heading") ? at.textContent.trim() : menuName;
      if (!label || btn.disabled || btn.closest(".hidden")) return;
      // A tool in a pack that is off is still found here: running it offers to turn the pack on
      if (btn.dataset.packOff) out.push({ kind: "command", label, group: `${Packs.find(btn.dataset.packOff)?.label || "Pack"} pack (off)`, detail, run: () => openFromOffPack(btn) });
      else out.push({ kind: "command", label, group, detail, run: () => btn.click() });
    });
  });
  // The Situations launcher's tools (a deposit, unpaid wages, a ticket...), grouped by their topic
  document.querySelectorAll("#situationLibrary .slib-item").forEach(btn => {
    const label = (btn.querySelector(".menu-item-title") || btn).textContent.replace(/\s+/g, " ").trim();
    const detail = btn.querySelector(".menu-item-desc")?.textContent.replace(/\s+/g, " ").trim() || "";
    const group = btn.closest(".slib-topic")?.querySelector(".slib-topic-title")?.textContent.trim() || "Situations";
    if (!label || btn.disabled) return;
    if (btn.dataset.packOff) out.push({ kind: "command", label, group: `${Packs.find(btn.dataset.packOff)?.label || "Pack"} pack (off)`, detail, run: () => openFromOffPack(btn) });
    else out.push({ kind: "command", label, group, detail, run: () => btn.click() });
  });
  workspaceTabList()
    .forEach(t => out.push({ kind: "command", label: `Go to ${t.label}`, group: "Tabs", run: () => setWorkspaceTab(t.id) }));
  [
    ...(Packs.isOn(window.caseData, "disputes") ? [["Situations: tools for your kind of problem", () => openSituationLibrary()]] : []),
    ["Packs: turn sets of tools on or off", () => openPacks()],
    ["Open case board", () => openCaseBoard()],
    ["Open proof chart", () => openCaseBoard("chart")],
    ["People", () => openPeople()],
    ["Damages", () => openDamages()],
    ["What can the agent do?", () => openAgentSkills()],
    ["Undo", () => undoCaseChange()],
    ["Find in case (Ctrl+F)", () => openCaseSearch()]
  ].forEach(([label, run]) => out.push({ kind: "command", label, group: "Tools", run }));
  // The same command in two menus is listed once
  const seen = new Set();
  return out.filter(c => (seen.has(c.label.toLowerCase()) ? false : seen.add(c.label.toLowerCase())));
};

// Commands whose name has every word of the query, best first; and matches in the case itself
window.commandPaletteMatches = function commandPaletteMatches(query) {
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const all = commandPaletteCommands();
  const commands = words.length
    ? all.filter(c => words.every(w => `${c.label} ${c.group} ${c.detail || ""}`.toLowerCase().includes(w)))
        .map(c => ({ c, score: (c.label.toLowerCase().startsWith(words[0]) ? 4 : 0) + words.filter(w => c.label.toLowerCase().includes(w)).length }))
        .sort((a, b) => b.score - a.score).map(x => x.c)
    : (() => { // nothing typed: the tools used last come first
        const { recent, rest } = RecentTools.order(all, recentToolLabels());
        return [...recent.map(c => ({ ...c, group: "Recent" })), ...rest].slice(0, 12);
      })();
  const items = commands.slice(0, words.length ? 8 : 12);
  const q = String(query || "").trim();
  if (q.length >= CaseSearch.MIN_QUERY) {
    const found = CaseSearch.search(caseData, q, { perGroup: 3, limit: 12 });
    found.groups.forEach(g => g.results.forEach(r => items.push({
      kind: "result", label: r.label, group: g.label, snippet: r.snippet,
      run: () => goToSearchResult(r, q)
    })));
    if (found.total > found.shown) items.push({ kind: "more", label: `See all ${found.total} matches for "${q}"`, group: "", run: () => { openCaseSearch(); const p = caseSearchPanel(); p.input.value = q; runCaseSearch(); } });
    // The same words in the person's other matters (#1371)
    if (!IS_DEMO && caseStorageKey) items.push({ kind: "more", label: `Search your other matters for "${q}"`, group: "", run: () => openSearchAllMatters(q) });
    if (!found.total && !commands.length && !(!IS_DEMO && caseStorageKey)) items.push({ kind: "none", label: `Nothing matches "${q}"`, group: "", run: null });
  }
  return items;
};

window.commandPalettePanel = function commandPalettePanel() {
  let root = document.getElementById("commandPalette");
  if (!root) {
    root = document.createElement("div");
    root.id = "commandPalette";
    root.className = "command-palette hidden";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Commands and search");
    root.innerHTML = `
      <input type="text" class="field-input command-palette-input" role="combobox" aria-expanded="true" aria-controls="commandPaletteList"
        aria-autocomplete="list" placeholder="Type a command, or search the case…" autocomplete="off" spellcheck="false">
      <ul id="commandPaletteList" class="command-palette-list" role="listbox"></ul>
      <p class="command-palette-hint muted">↑↓ to move · Enter to run · Esc to close</p>`;
    document.body.appendChild(root);
    const input = root.querySelector("input");
    input.addEventListener("input", renderCommandPalette);
    input.addEventListener("keydown", handleCommandPaletteKey);
    root.querySelector("ul").addEventListener("mousedown", e => {
      const li = e.target.closest("[data-index]");
      if (!li) return;
      e.preventDefault();
      runCommandPaletteItem(Number(li.dataset.index));
    });
    document.addEventListener("mousedown", e => {
      if (commandPaletteState.open && !root.contains(e.target)) closeCommandPalette();
    });
  }
  return { root, input: root.querySelector("input"), list: root.querySelector("ul") };
};

window.openCommandPalette = function openCommandPalette() {
  const state = commandPaletteState;
  const p = commandPalettePanel();
  if (!state.open) state.returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  state.open = true;
  document.querySelectorAll("details.menu[open]").forEach(d => d.removeAttribute("open"));
  p.root.classList.remove("hidden");
  p.input.value = "";
  p.input.focus();
  renderCommandPalette();
};

window.closeCommandPalette = function closeCommandPalette(keepFocus) {
  const state = commandPaletteState;
  if (!state.open) return;
  state.open = false;
  commandPalettePanel().root.classList.add("hidden");
  if (!keepFocus && state.returnFocus?.isConnected) state.returnFocus.focus();
};

window.renderCommandPalette = function renderCommandPalette() {
  const state = commandPaletteState;
  const p = commandPalettePanel();
  state.items = commandPaletteMatches(p.input.value);
  state.selected = Math.max(0, state.items.findIndex(i => i.run));
  let lastGroup = null;
  p.list.innerHTML = state.items.map((item, i) => {
    const head = item.kind === "result" && item.group !== lastGroup ? `<li class="command-palette-group" role="presentation">${esc(item.group)}</li>` : "";
    if (item.kind === "result") lastGroup = item.group;
    const body = item.kind === "result"
      ? `<span class="command-palette-label">${esc(item.label)}</span><span class="command-palette-snippet muted">${esc(item.snippet.before)}<mark>${esc(item.snippet.match)}</mark>${esc(item.snippet.after)}</span>`
      : `<span class="command-palette-text"><span class="command-palette-label">${esc(item.label)}</span>${item.detail ? `<span class="command-palette-detail muted">${esc(item.detail)}</span>` : ""}</span>${item.group ? `<span class="command-palette-group-tag muted">${esc(item.group)}</span>` : ""}`;
    return `${head}<li id="cp-${i}" role="option" class="command-palette-item is-${item.kind}${i === state.selected ? " is-selected" : ""}" aria-selected="${i === state.selected}" ${item.run ? `data-index="${i}"` : 'aria-disabled="true"'}>${body}</li>`;
  }).join("");
  p.input.setAttribute("aria-activedescendant", state.items.length ? `cp-${state.selected}` : "");
};

window.moveCommandPaletteSelection = function moveCommandPaletteSelection(step) {
  const state = commandPaletteState;
  const runnable = state.items.map((it, i) => (it.run ? i : -1)).filter(i => i >= 0);
  if (!runnable.length) return;
  const at = runnable.indexOf(state.selected);
  state.selected = runnable[(at + step + runnable.length) % runnable.length];
  const p = commandPalettePanel();
  p.list.querySelectorAll(".command-palette-item").forEach(li => {
    const on = li.id === `cp-${state.selected}`;
    li.classList.toggle("is-selected", on);
    li.setAttribute("aria-selected", String(on));
    if (on) li.scrollIntoView({ block: "nearest" });
  });
  p.input.setAttribute("aria-activedescendant", `cp-${state.selected}`);
};

window.runCommandPaletteItem = function runCommandPaletteItem(index) {
  const item = commandPaletteState.items[index];
  if (!item || !item.run) return;
  closeCommandPalette(true);
  if (item.kind === "command") rememberRecentTool(item.label);
  item.run();
};

window.handleCommandPaletteKey = function handleCommandPaletteKey(e) {
  if (e.key === "ArrowDown") { e.preventDefault(); moveCommandPaletteSelection(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveCommandPaletteSelection(-1); }
  else if (e.key === "Enter") { e.preventDefault(); runCommandPaletteItem(commandPaletteState.selected); }
  else if (e.key === "Escape") { e.preventDefault(); closeCommandPalette(); }
};

window.handleCommandPaletteShortcut = function handleCommandPaletteShortcut(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || String(e.key).toLowerCase() !== "k") return;
  if (!document.getElementById("workspace") || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  if (commandPaletteState.open) closeCommandPalette(); else openCommandPalette();
};
