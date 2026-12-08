// Function Module: openTagManager
// Rename, recolor or delete custom document tags across every document at once (issue #82). The standard tags
// (Evidence, Answer, Discovery) aren't listed: they say what a document is and are changed per document.
window.openTagManager = async function openTagManager() {
  const tags = CaseDocs.tagSummary(caseData).filter(t => !t.standard);
  if (!tags.length) {
    notify("There are no custom tags yet. Add one with + Tag on a document.", "info");
    return;
  }

  const colorName = c => c.charAt(0).toUpperCase() + c.slice(1);
  const content = document.createElement("div");
  content.className = "tag-manager";
  content.innerHTML = `
    <div class="tag-manager-head" aria-hidden="true"><span>Color</span><span>Name</span><span>Used on</span><span>Delete</span></div>
    ${tags.map((t, i) => `
      <div class="tag-manager-row" data-original="${esc(t.name)}">
        <select class="field-input tag-manager-color doc-tag-${esc(t.color)}" aria-label="Color of ${esc(t.name)}"
          onchange="this.className = 'field-input tag-manager-color doc-tag-' + this.value">
          ${CaseDocs.TAG_COLORS.map(c => `<option value="${c}"${c === t.color ? " selected" : ""}>${colorName(c)}</option>`).join("")}
        </select>
        <input type="text" class="field-input tag-manager-name" value="${esc(t.name)}" maxlength="${CaseDocs.MAX_TAG_LENGTH}" aria-label="Name of tag ${esc(t.name)}">
        <span class="muted tag-manager-count">${t.count} ${t.count === 1 ? "document" : "documents"}</span>
        <label class="tag-manager-delete"><input type="checkbox" aria-label="Delete tag ${esc(t.name)}"><span class="visually-hidden">Delete</span></label>
      </div>`).join("")}
  `;

  const result = await openDialog({
    title: "Manage tags",
    message: "Renaming a tag onto another tag's name merges them. Deleting a tag takes it off every document; the documents stay.",
    content,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Save changes", value: "save", variant: "primary" }
    ]
  });
  if (result !== "save") return;

  const rows = [...content.querySelectorAll(".tag-manager-row")].map(row => ({
    original: row.dataset.original,
    name: row.querySelector(".tag-manager-name").value,
    color: row.querySelector(".tag-manager-color").value,
    remove: row.querySelector(".tag-manager-delete input").checked
  }));

  const problems = [];
  let changed = 0;
  // Deletions first, so a deleted tag's name is free for a rename; then colors, by the names the rows started
  // with; then renames. A renamed tag keeps its new color, and one renamed onto another tag (a merge) takes that
  // tag's color rather than overwriting it.
  const kept = rows.filter(r => !r.remove);
  rows.filter(r => r.remove).forEach(r => { if (CaseDocs.deleteTag(caseData, r.original)) changed++; });
  kept.forEach(r => {
    if (r.color !== CaseDocs.tagColor(caseData, r.original) && CaseDocs.setTagColor(caseData, r.original, r.color)) changed++;
  });
  kept.forEach(r => {
    if (CaseDocs.cleanTag(r.name) === r.original) return;
    const renamed = CaseDocs.renameTag(caseData, r.original, r.name);
    if (renamed.ok) changed++;
    else if (renamed.reason === "standard") problems.push(`"${CaseDocs.cleanTag(r.name)}" is a category name, so ${r.original} kept its name.`);
    else if (renamed.reason === "empty") problems.push(`A tag needs a name, so ${r.original} kept its name.`);
  });

  renderAll();
  if (problems.length) notify(problems.join(" "), "error");
  else if (changed) notify("Tags updated.", "success");
}
