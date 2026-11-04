// Function Module: confirmDialog
/**
 * Yes/no confirmation (replaces confirm()). Resolves true only if confirmed.
 */
window.confirmDialog = async function confirmDialog({ title, message, confirmLabel = "Confirm", danger = false }) {
  const result = await openDialog({
    title,
    message,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: confirmLabel, value: "confirm", variant: danger ? "danger" : "primary" }
    ]
  });
  return result === "confirm";
}
