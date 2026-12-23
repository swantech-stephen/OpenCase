// Function Module: documentTagsRowHtml / documentTagChipHtml
// The tag row on each document card (issue #82). First the document's standard tag (Evidence, Answer or Discovery),
// which can't be removed, only changed: clicking it opens the category choice. Then its custom tags in their
// colors: the name shows only documents with that tag, × removes the tag. "+ Tag" adds one (document-tag-actions.js).

/** A custom tag chip. Pass kind and index for a removable chip on a card; leave them out for a plain one. */
window.documentTagChipHtml = function documentTagChipHtml(name, kind, index) {
  const color = CaseDocs.tagColor(caseData, name);
  const safe = esc(name);
  const removable = kind !== undefined;
  return `<span class="doc-tag doc-tag-${esc(color)}">`
    + `<button type="button" class="doc-tag-name" data-tag="${safe}" onclick="setDocumentFilter(DocumentList.tagFilter(this.dataset.tag))" title="Show only documents tagged ${safe}">${safe}</button>`
    + (removable ? `<button type="button" class="doc-tag-remove" data-tag="${safe}" onclick="removeDocumentTag('${kind}', ${Number(index)}, this.dataset.tag)" aria-label="Remove tag ${safe}" title="Remove tag ${safe}">×</button>` : "")
    + `</span>`;
}

window.documentTagsRowHtml = function documentTagsRowHtml(kind, index, doc) {
  const category = DocumentList.CATEGORIES.find(c => c.kind === kind) || DocumentList.CATEGORIES[0];
  const standard = `<button type="button" class="doc-tag doc-tag-standard doc-tag-${category.tag}" onclick="changeDocumentCategory('${kind}', ${Number(index)})" title="Category: ${esc(MatterType.categoryWord(caseData, category.label))}. Click to change it." aria-label="Category: ${esc(MatterType.categoryWord(caseData, category.label))}. Change category">${icon("tag")} ${esc(MatterType.categoryWord(caseData, category.short))}</button>`;
  const custom = CaseDocs.customTags(doc).map(name => documentTagChipHtml(name, kind, index)).join("");
  const add = `<button type="button" class="doc-tag-add" onclick="startAddDocumentTag(this, '${kind}', ${Number(index)})" title="Add a tag to this document">+ Tag</button>`;
  return `<div class="doc-tags" role="group" aria-label="Tags">${standard}${custom}${add}</div>`;
}
