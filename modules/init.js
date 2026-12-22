// Initialization & Event Listeners

const discoveryInput = document.getElementById("discoveryInput");

// One drop zone for every document; each upload starts as evidence (issue #82)
setupDropZone(dropZone, fileInput, 'exhibits');

// The answer and discovery documents have no drop zone of their own, only file pickers for their "Page" buttons
setupDropZone(null, answerFileInput, 'answer');
setupDropZone(null, discoveryInput, 'discovery');

// Anything that reads or writes the case at startup waits for this (a plugin's saved data, for one)
document.addEventListener("DOMContentLoaded", () => { window.caseStateReady = Promise.resolve().then(() => loadCaseState()).catch(() => {}); });
// Today in the case (#1271): note what the case holds the first time it's opened each day
document.addEventListener("DOMContentLoaded", () => { window.caseStateReady.then(() => { if (typeof caseChannelMarkDay === "function") caseChannelMarkDay(); }); });
document.addEventListener("DOMContentLoaded", () => initWorkspaceTabs());
document.addEventListener("DOMContentLoaded", () => watchUnlabeledFields());
document.addEventListener("DOMContentLoaded", () => loadNetworkState());
document.addEventListener("DOMContentLoaded", () => { const sel = document.getElementById("chatPlanFirst"); if (sel && typeof planFirstSetting === "function") sel.value = planFirstSetting(); });
// Enabled plugins load after the app's own modules (issue #314), and after the saved case: a plugin that writes
// its data as it loads would otherwise have it replaced when the case arrives
document.addEventListener("DOMContentLoaded", () => Promise.resolve(window.caseStateReady).then(() => loadPlugins()));
document.addEventListener("DOMContentLoaded", () => Promise.resolve(window.caseStateReady).then(() => initClaudeCodeLink()));
document.addEventListener("DOMContentLoaded", () => addSectionHelp());
// The chosen language (#310): nothing runs in English
document.addEventListener("DOMContentLoaded", () => { renderLanguagePicker(); if (currentLanguage() !== "en") setLanguage(currentLanguage()); });
document.addEventListener("DOMContentLoaded", () => openWebCaptureFromHash());
document.addEventListener("DOMContentLoaded", () => setupDictationButton());
document.addEventListener("DOMContentLoaded", () => setupSituationLibrary());
document.addEventListener("DOMContentLoaded", () => setupMenuFit());
document.addEventListener("DOMContentLoaded", () => setupMenuFilter());
document.addEventListener("DOMContentLoaded", () => setupRecentTools());

document.getElementById('cloudSaveBtn')?.addEventListener('click', async (e) => {
  const button = e.currentTarget;
  const label = button.textContent;
  button.disabled = true;
  try {
    // A first save of a case with many scans sends every page image once; say how far along it is
    const onProgress = (sent, total) => { if (total > 20) button.textContent = `Sending page images: ${sent} of ${total}`; };
    if (await saveCaseToCloud({ onProgress })) notify("Saved to the cloud.", "success");
  } catch (err) {
    notify(`Couldn't save to the cloud: ${err.message}`, "error");
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
});

document.getElementById('cloudLoadBtn')?.addEventListener('click', async () => {
  try {
    if (hasUnsyncedChanges()) {
      const confirmed = await confirmDialog({
        title: "Replace this case with the cloud copy?",
        message: "This case has changes that aren't in the cloud. Loading the cloud copy discards them.",
        confirmLabel: "Load cloud copy",
        danger: true
      });
      if (!confirmed) return;
    }

    const payload = await fetchCloudCasePayload();
    if (!payload) return notify("No case has been saved to the cloud for this account yet.", "error");

    // Direct call with decompressed payload
    if (processCaseData(payload, "your cloud copy")) markCloudSynced();
  } catch (err) {
    notify(`Couldn't load the cloud copy: ${err.message}`, "error");
  }
});

document.getElementById("pleadingModal")?.addEventListener("close", () => {
  flushActiveDraft();
  activeDraftId = null;
  renderDrafts();
});

document.getElementById("draftsList")?.addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open-draft]");
  if (openBtn) return openDraft(openBtn.dataset.openDraft);
  const orderBtn = e.target.closest("[data-proposed-order]");
  if (orderBtn) { const out = draftProposedOrder(orderBtn.dataset.proposedOrder); if (out.error) notify(out.error, "error"); return; }
  const factsBtn = e.target.closest("[data-fact-changes]");
  if (factsBtn) return openFactChanges(factsBtn.dataset.factChanges);
  const judgeBtn = e.target.closest("[data-judge-review]");
  if (judgeBtn) return openJudgeReview(judgeBtn.dataset.judgeReview);
  const libBtn = e.target.closest("[data-library-save]");
  if (libBtn) return openSaveToLibrary(libBtn.dataset.librarySave);
  const deleteBtn = e.target.closest("[data-delete-draft]");
  if (deleteBtn) confirmDeleteDraft(deleteBtn.dataset.deleteDraft);
});

// Add alongside your other drop zone setups inside init.js
const clerkDocsDropZone = document.getElementById("clerkDocsDropZone");
const clerkDocsInput = document.getElementById("clerkDocsInput");

if (clerkDocsDropZone && clerkDocsInput) {
  setupDropZone(clerkDocsDropZone, clerkDocsInput, 'clerk');
}

document.getElementById("syncCaseFromClerkBtn")?.addEventListener("click", () => window.syncCaseFromClerk());

// Delegation for opening, deleting and reading dates from clerk documents
document.getElementById("clerkDocsList")?.addEventListener("click", (e) => {
  const openBtn = e.target.closest("[data-open-clerk-doc]");
  if (openBtn) return window.openClerkDoc(Number(openBtn.dataset.openClerkDoc));

  const datesBtn = e.target.closest("[data-find-clerk-dates]");
  if (datesBtn) return window.findClerkDates(Number(datesBtn.dataset.findClerkDates));

  const deleteBtn = e.target.closest("[data-delete-clerk-doc]");
  if (deleteBtn) window.confirmDeleteClerkDoc(Number(deleteBtn.dataset.deleteClerkDoc));
});

// Dropdown menus are <details class="menu">: close them after a choice or an outside click
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.menu[open]").forEach(menu => {
    if (!menu.contains(e.target) || e.target.closest(".menu-item")) menu.removeAttribute("open");
  });
});
// Ctrl+Z / Cmd+Z undoes the last change to the case, except while typing (the field's own undo works there)
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
  const el = e.target;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
  if (document.querySelector("dialog[open]")) return;
  e.preventDefault();
  undoCaseChange();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  document.querySelectorAll("details.menu[open]").forEach(menu => {
    menu.removeAttribute("open");
    menu.querySelector("summary")?.focus();
  });
});

// The saved theme choice is applied before first paint by a tiny inline script in each page's <head>;
// this syncs the toggle button in the app bar with it.
applyTheme(getThemeChoice());

// Fill the "Demo cases" section of the Demos menu
renderDemoCasesMenu();

// Check if loaded from a shared link
if (window.checkSharedLinkOnLoad) checkSharedLinkOnLoad();

// Chat widget: restore saved open/expanded state, Escape closes it
initChatWidget();
// Agent mode's skill chips (agent-skills-menu.js)
renderAgentSkillChips();
// Ctrl+F / Cmd+F opens the case search (see case-search-widget.js)
document.addEventListener("keydown", handleCaseSearchShortcut);
document.addEventListener("keydown", handleCommandPaletteShortcut);
// Hidden side panels, arrow keys in the toolbar menus, and the search button's shortcut label (side-panels.js)
applySidePanels();
document.addEventListener("keydown", handleMenuArrowKeys);
labelSearchShortcut();
