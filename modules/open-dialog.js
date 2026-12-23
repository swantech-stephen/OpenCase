// Function Module: openDialog
/**
 * Modal dialog built on <dialog> (focus trap, Esc to cancel, backdrop).
 * Resolves with the chosen action's value, or null if cancelled.
 * @param {{title: string, message?: string, content?: Node, actions: {label: string, value: string, variant?: string}[]}} options
 */
window.openDialog = function openDialog({ title, message = "", content = null, actions }) {
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "app-dialog";
    dialog.setAttribute("aria-labelledby", "appDialogTitle");
    dialog.innerHTML = `
      <form method="dialog" class="app-dialog-form">
        <h2 id="appDialogTitle" class="app-dialog-title">${esc(title)}</h2>
        ${message ? `<p class="app-dialog-message">${esc(message)}</p>` : ""}
        <div class="app-dialog-content"></div>
        <div class="app-dialog-actions">
          ${actions.map(action => `
            <button value="${esc(action.value)}" class="btn ${action.variant ? `btn-${action.variant}` : ""}">${esc(action.label)}</button>
          `).join("")}
        </div>
      </form>
    `;
    // content is an element, or HTML the caller built (and escaped)
    if (typeof content === "string") dialog.querySelector(".app-dialog-content").innerHTML = content;
    else if (content) dialog.querySelector(".app-dialog-content").appendChild(content);

    // Settle on the button press / Esc directly rather than waiting for the async "close" event
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value && value !== "cancel" ? value : null);
    };
    // A panel with an item typed but not added asks before it closes (dialog-unsaved.js)
    let asking = false;
    const finishChecked = async (value) => {
      if (asking) return;
      asking = true;
      const go = window.dialogUnsavedCheck ? await window.dialogUnsavedCheck(dialog) : "close";
      asking = false;
      if (go === "close") finish(value);
    };
    dialog.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      finishChecked(e.submitter?.value);
    });
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      finishChecked(null);
    });
    dialog.addEventListener("close", () => finish(dialog.returnValue));

    document.body.appendChild(dialog);
    dialog.showModal();
    // Focus the primary action; for destructive confirmations that's Cancel (the first button)
    (dialog.querySelector(".btn-primary") || dialog.querySelector("button"))?.focus();
  });
}
