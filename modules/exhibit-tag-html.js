// Function Module: exhibitTagHtml
/**
 * A clickable exhibit tag for a #[…] citation (issue #81): clicking it scrolls to the exhibit, answer or discovery
 * page it names and highlights it. tagHtml is the tag text already escaped (callers escape the whole text first).
 */
window.exhibitTagHtml = function exhibitTagHtml(tagHtml) {
  return `<button type="button" class="exhibit-tag" data-ref="${tagHtml}" onclick="goToExhibitRef(this.dataset.ref)" title="Show ${tagHtml}">${icon("tag")}${tagHtml}</button>`;
}
