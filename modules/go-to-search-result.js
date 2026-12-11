// Function Module: goToSearchResult
// Takes a result from the Ctrl+F case search (see case-search.js) to the place it came from on screen:
// opens whatever is collapsed around it, scrolls it to the middle of the view and briefly highlights it.
// Uses the same .action-highlight look as goToActionItem. Draft text is opened in the document editor with the
// match selected.

/** The discovery and chronology lists, which goToActionItem already knows how to scroll to */
const SEARCH_LIST_KINDS = ["timeline", "counts", "interrogatories", "documentRequests"];

window.searchNextFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 30)));

/** Opens collapsed <details> and any button with aria-expanded="false" that controls an ancestor of `el`. */
window.revealSearchTarget = function revealSearchTarget(el) {
  let opened = false;
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    if (node.tagName === "DETAILS" && !node.open) { node.open = true; opened = true; }
    if (node.id) {
      document.querySelectorAll(`[aria-controls="${CSS.escape(node.id)}"][aria-expanded="false"]`).forEach(btn => { btn.click(); opened = true; });
    }
  }
  return opened;
};

/** When a target isn't drawn at all, opens the collapsed toggles in the section around its container. True if any opened. */
window.expandCollapsedAround = function expandCollapsedAround(container) {
  const section = container && (container.closest("section, details, .panel-section, aside") || container.parentElement);
  if (!section) return false;
  const toggles = [...section.querySelectorAll('[aria-expanded="false"]')].filter(btn => btn.tagName === "BUTTON" && !btn.closest(".menu"));
  toggles.forEach(btn => btn.click());
  if (section.tagName === "DETAILS" && !section.open) { section.open = true; return true; }
  return toggles.length > 0;
};

/** Scrolls an element to the middle and highlights it for a moment. */
window.flashSearchTarget = function flashSearchTarget(el) {
  if (!el) return;
  revealSearchTarget(el);
  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  revealInWorkspace(el);
  el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  el.classList.remove("action-highlight");
  void el.offsetWidth; // restart the highlight if it is already showing
  el.classList.add("action-highlight");
  setTimeout(() => el.classList.remove("action-highlight"), 2600);
};

/** Container element and a function that finds the target inside it, for the areas drawn as card lists. */
window.searchTargetLookup = function searchTargetLookup(t) {
  const q = (id, sel) => document.getElementById(id)?.querySelectorAll(sel) || [];
  switch (t.area) {
    case "exhibits":
    case "answer":
    case "complaint":
    case "discoveryFiles": {
      // Exhibits, the answer and discovery documents share one list, which may be filtered or sorted (issue #82)
      const kind = t.area === "exhibits" ? "exhibit" : t.area === "answer" || t.area === "complaint" ? t.area : "discovery";
      return {
        container: document.getElementById("documentList"),
        find: () => {
          showDocumentKind(kind, t.doc || 0);
          const card = document.querySelector(`#documentList .exhibit-card[data-ref-kind="${kind}"][data-ref-index="${t.doc || 0}"]`);
          if (!card || t.page == null) return card || null;
          fillLazyPagesIn(card);
          return card.querySelectorAll(".page-card")[t.page] || card;
        }
      };
    }
    case "clerkDocs":
      return { container: document.getElementById("clerkDocsList"), find: () => q("clerkDocsList", ":scope > li")[t.doc] || null };
    case "clerkCalendar":
      return {
        container: document.getElementById("clerkCalendarList"),
        find: () => {
          // The cards are listed by date and time, not in saved order (see render-clerk-calendar.js)
          const events = caseData.clerkCalendarEvents || [];
          const sorted = [...events].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || "").localeCompare(String(b.time || "")));
          return q("clerkCalendarList", ".calendar-event-card")[sorted.indexOf(events[t.index])] || null;
        }
      };
    case "drafts":
      return { container: document.getElementById("draftsList"), find: () => q("draftsList", ".draft-row")[t.index] || null };
    case "caseInfo":
      return {
        container: document.getElementById("caseInfoContainer"),
        find: () => document.getElementById(`info-${t.field}`)?.closest(".field") || document.getElementById("caseInfoContainer")
      };
    case "relief":
      return { container: document.getElementById("reliefSummaryView"), find: () => document.getElementById("edit-relief-val") || document.getElementById("reliefSummaryView") };
    default:
      return null;
  }
};

/** Opens a draft in the editor and selects the first occurrence of the query in it. */
window.showQueryInDraft = function showQueryInDraft(query) {
  const paper = document.getElementById("pleadingPaper");
  if (!paper || !query) return;
  const needle = query.toLowerCase();
  const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.nodeValue.toLowerCase().indexOf(needle);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + needle.length);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    if (node.parentElement) revealInWorkspace(node.parentElement);
    node.parentElement?.scrollIntoView({ block: "center" });
    return;
  }
};

window.goToSearchResult = async function goToSearchResult(result, query) {
  const t = result?.target;
  if (!t) return;

  // The text of a document: open it, since its words are only inside the editor
  if (t.area === "drafts" && result.field === "Text" && t.id && typeof openDraft === "function") {
    openDraft(t.id);
    showQueryInDraft(query);
    return;
  }

  // Kept in their own dialogs or on the case board (#171)
  if (t.area === "people") { openPeople(); return; }
  if (t.area === "damages") { openDamages(); return; }
  if (t.area === "board") {
    openCaseBoard();
    await searchNextFrame();
    if (t.id) caseBoardGoToCard(t.id);
    return;
  }

  if (SEARCH_LIST_KINDS.includes(t.area)) {
    const containerId = t.area === "timeline" ? "timelineList" : t.area === "counts" ? "countsList" : DISCOVERY_SETS[t.area]?.containerId;
    const container = document.getElementById(containerId);
    if (!container) return;
    revealSearchTarget(container);
    goToActionItem(t.area, t.index);
    // A collapsed section may not have drawn its items yet: open it and try again
    if (!container.querySelectorAll(":scope > .timeline-item")[t.index] && expandCollapsedAround(container)) {
      await searchNextFrame();
      goToActionItem(t.area, t.index);
    }
    return;
  }

  const lookup = searchTargetLookup(t);
  if (!lookup || !lookup.container) return;
  let el = null;
  for (let attempt = 0; attempt < 3 && !el; attempt++) {
    revealSearchTarget(lookup.container);
    el = lookup.find();
    if (!el) {
      if (!expandCollapsedAround(lookup.container)) break;
      await searchNextFrame();
    }
  }
  flashSearchTarget(el || lookup.container);
};
