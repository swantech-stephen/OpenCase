// Function Module: openDocumentPicker
/** The "New document" picker: every template, grouped by litigation phase, each with a short description. */
window.openDocumentPicker = async function openDocumentPicker() {
  const content = document.createElement("div");
  content.className = "document-picker";
  content.innerHTML = DocTemplates.byPhase().map(({ phase, templates }) => `
    <div class="menu-heading">${esc(phase.label)}</div>
    ${templates.map(t => `
      <button type="submit" class="menu-item" value="tpl:${esc(t.id)}">
        <span class="menu-item-title">${esc(t.title)}</span>
        <span class="menu-item-desc">${esc(t.description)}</span>
      </button>`).join("")}
  `).join("");

  const choice = await openDialog({
    title: "New document",
    content,
    actions: [{ label: "Cancel", value: "cancel" }]
  });
  if (choice && choice.startsWith("tpl:")) await generateCourtDocument(choice.slice(4));
}
