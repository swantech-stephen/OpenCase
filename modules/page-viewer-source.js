// Function Module: pageViewerSource
/**
 * Looks up the document a page belongs to, for the page viewer.
 * kind: "exhibit" | "answer" | "discovery" | "clerk"; docIdx is ignored for the answer.
 * Returns { kind, docIdx, item, title, pages } or null when it no longer exists.
 */
window.pageViewerSource = function pageViewerSource(kind, docIdx) {
  const data = window.caseData || {};
  let item = null;
  let title = "";
  if (kind === "exhibit") {
    item = data.exhibits?.[docIdx];
    title = item?.id || `Exhibit ${docIdx + 1}`;
  } else if (kind === "answer") {
    item = data.answer;
    title = "Answer";
  } else if (kind === "discovery") {
    item = data.discoveryFiles?.[docIdx];
    title = item?.id || `Discovery ${docIdx + 1}`;
  } else if (kind === "clerk") {
    item = data.clerkDocs?.[docIdx];
    title = item?.name || item?.id || `Filed Document #${docIdx + 1}`;
  }
  if (!item) return null;
  return { kind, docIdx, item, title, pages: Array.isArray(item.pages) ? item.pages : [] };
}
