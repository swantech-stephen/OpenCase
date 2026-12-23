// Function Module: notify
/**
 * Brief, non-blocking status message (replaces alert()).
 * @param {"info"|"success"|"error"} type
 */
window.notify = function notify(message, type = "info") {
  // A form's complaint written for the agent ("askedOn should be YYYY-MM-DD.") is reworded for a person
  message = PlainErrors.forPerson(message);
  let region = document.getElementById("toastRegion");
  if (!region) {
    region = document.createElement("div");
    region.id = "toastRegion";
    region.className = "toast-region";
    region.setAttribute("aria-live", "polite");
    document.body.appendChild(region);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  if (type === "error") toast.setAttribute("role", "alert");
  toast.textContent = message;
  region.appendChild(toast);
  setTimeout(() => toast.remove(), type === "error" ? 8000 : 4000);
}
