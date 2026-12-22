// Function Module: Case Link Sharing
/**
 * Handles generating, copying, and disabling link sharing for cases,
 * as well as loading shared read-only cases.
 */
window.openShareDialog = async function openShareDialog() {
  let shareData = null;
  try {
    const res = await fetch("/api/case/share");
    if (res.ok) {
      shareData = await res.json();
    }
  } catch {}

  const isShared = shareData && shareData.shared;
  const currentUrl = (shareData && shareData.shareUrl) || `${window.location.origin}/shared/${shareData?.token || ""}`;

  const container = document.createElement("div");
  container.className = "share-dialog-content";
  container.innerHTML = `
    <p class="dialog-hint" style="margin-bottom: 12px;">
      Link sharing allows anyone with the secret link to view this case in read-only mode without needing an approved account.
    </p>
    ${isShared ? `
      <div class="field" style="margin-bottom: 12px;">
        <label class="field-label" for="shareLinkInput">Shareable Link</label>
        <div style="display: flex; gap: 6px;">
          <input id="shareLinkInput" class="field-input" type="text" readonly value="${esc(currentUrl)}" style="flex: 1;" />
          <button type="button" class="btn" onclick="navigator.clipboard.writeText('${esc(currentUrl)}'); notify('Link copied to clipboard!');">Copy</button>
        </div>
        <small class="field-hint" style="color: var(--success, #059669); margin-top: 4px; display: block;">Link sharing is currently active.</small>
      </div>
    ` : `
      <p class="muted" style="margin-bottom: 14px;">Link sharing is currently <strong>disabled</strong> for this case.</p>
    `}
  `;

  const actions = isShared ? [
    { label: "Close", value: "close" },
    { label: "Disable Sharing", value: "disable", variant: "danger" }
  ] : [
    { label: "Cancel", value: "cancel" },
    { label: "Enable Link Sharing", value: "enable", variant: "primary" }
  ];

  const choice = await openDialog({
    title: "Case Link Sharing",
    content: container,
    actions
  });

  if (choice === "enable") {
    try {
      const res = await fetch("/api/case/share", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create share link");
      if (data.shareUrl) {
        await navigator.clipboard.writeText(data.shareUrl).catch(() => {});
      }
      notify("Link sharing enabled! Link copied to clipboard.");
      openShareDialog();
    } catch (err) {
      notify(`Could not enable link sharing: ${err.message}`, "error");
    }
  } else if (choice === "disable") {
    try {
      const res = await fetch("/api/case/share", { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to revoke share link");
      notify("Link sharing disabled.");
    } catch (err) {
      notify(`Could not disable link sharing: ${err.message}`, "error");
    }
  }
};

window.checkSharedLinkOnLoad = async function checkSharedLinkOnLoad() {
  const params = new URLSearchParams(window.location.search);
  const shareToken = params.get("share");
  if (!shareToken) return;

  try {
    const res = await fetch(`/api/shared/${shareToken}`);
    if (!res.ok) {
      notify("Could not load shared case: link may have expired or been disabled.", "error");
      return;
    }
    const data = await res.json();
    let loaded = data.caseData;
    if (data.isCompressed && typeof decompressString === "function") {
      loaded = await decompressString(loaded);
    }
    if (typeof loaded === "string") {
      loaded = JSON.parse(loaded);
    }
    // Its page images are kept apart from it (#1340)
    await joinCloudImages(loaded, { token: shareToken });

    window.caseData = loaded;
    normalizeCaseData(); // a case shared before tagged documents existed is in the older shape
    window.isSharedReadOnly = true;

    // Show a persistent read-only banner
    const banner = document.createElement("div");
    banner.className = "shared-banner";
    banner.style.cssText = "background: #fef3c7; color: #92400e; padding: 8px 16px; font-weight: 600; font-size: 0.85rem; text-align: center; border-bottom: 1px solid #fcd34d;";
    banner.textContent = "Viewing shared case (Read-Only). Changes will not be saved to cloud.";
    document.body.prepend(banner);

    // Disable cloud save button
    const saveBtn = document.getElementById("cloudSaveBtn");
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.title = "Cloud save is disabled in shared read-only view.";
    }

    renderAll();
    notify("Loaded shared case in read-only mode.");
  } catch (err) {
    notify(`Failed to load shared case: ${err.message}`, "error");
  }
};
