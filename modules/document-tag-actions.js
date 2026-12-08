// Function Module: startAddDocumentTag / addDocumentTag / removeDocumentTag
// Adding and removing custom tags on a document card (issue #82). The tags themselves live on the document; see
// CaseDocs.addTag / removeTag in case-documents.js. Standard tags (Evidence, Answer, Discovery) are changed with
// the category chip instead.

/** Turns the card's "+ Tag" button into a text field with the case's tags as suggestions. */
window.startAddDocumentTag = function startAddDocumentTag(button, kind, index) {
  const doc = CaseDocs.ofKind(caseData, kind)[index];
  if (!doc || !button) return;

  const listId = "docTagSuggestions";
  let datalist = document.getElementById(listId);
  if (!datalist) {
    datalist = document.createElement("datalist");
    datalist.id = listId;
    document.body.appendChild(datalist);
  }
  const have = new Set(CaseDocs.customTags(doc).map(t => t.toLowerCase()));
  datalist.innerHTML = CaseDocs.tagDefs(caseData)
    .filter(def => !have.has(def.name.toLowerCase()))
    .map(def => `<option value="${esc(def.name)}"></option>`).join("");

  const input = document.createElement("input");
  input.type = "text";
  input.className = "doc-tag-input";
  input.maxLength = CaseDocs.MAX_TAG_LENGTH;
  input.placeholder = "New tag";
  input.setAttribute("list", listId);
  input.setAttribute("aria-label", `Add a tag to ${doc.id || "this document"}`);

  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const value = input.value;
    if (save && value.trim()) addDocumentTag(kind, index, value);
    else renderDocumentList();
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));

  button.replaceWith(input);
  input.focus();
}

window.addDocumentTag = function addDocumentTag(kind, index, name) {
  const doc = CaseDocs.ofKind(caseData, kind)[index];
  if (!doc) return;
  const result = CaseDocs.addTag(caseData, doc, name);
  if (!result.ok) {
    if (result.reason === "standard") {
      notify(`"${CaseDocs.cleanTag(name)}" is a category. Use the category tag on the document to change it.`, "info");
    } else if (result.reason === "duplicate") {
      notify(`${doc.id || "This document"} already has that tag.`, "info");
    }
    renderDocumentList();
    return;
  }
  renderAll();
}

window.removeDocumentTag = function removeDocumentTag(kind, index, name) {
  const doc = CaseDocs.ofKind(caseData, kind)[index];
  if (!doc) return;
  if (CaseDocs.removeTag(caseData, doc, name)) renderAll();
}
