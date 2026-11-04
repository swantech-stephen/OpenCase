// Function Module: chooseDialog
/**
 * Pick one option from a list (replaces prompt()). Resolves with the value or null.
 */
window.chooseDialog = async function chooseDialog({ title, message, label, options, confirmLabel = "Choose" }) {
  const wrapper = document.createElement("label");
  wrapper.className = "field";
  wrapper.innerHTML = `
    <span class="field-label">${esc(label)}</span>
    <select class="field-input">
      ${options.map(opt => `<option value="${esc(opt.value)}">${esc(opt.label)}</option>`).join("")}
    </select>
  `;
  const select = wrapper.querySelector("select");

  const result = await openDialog({
    title,
    message,
    content: wrapper,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: confirmLabel, value: "confirm", variant: "primary" }
    ]
  });
  return result === "confirm" ? select.value : null;
}
