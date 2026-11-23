/**
 * One-click action to stamp today's legal dates and /s/ digital signatures
 * across the currently active document preview/editor.
 */
window.signAndDateActiveDocument = function signAndDateActiveDocument(containerSelector = "#doc-preview, .document-editor, [contenteditable='true']") {
  const container = document.querySelector(containerSelector);
  if (!container) {
    console.warn("No active document container found to sign.");
    return;
  }

  const ctx = typeof getDocumentContext === "function" ? getDocumentContext() : {};
  const info = ctx.info || {};

  // 1. Build today's date strings
  const now = new Date();
  const dayNum = now.getDate();
  const monthName = now.toLocaleString("en-US", { month: "long" });
  const yearFull = String(now.getFullYear());
  const slashDate = `${now.getMonth() + 1}/${dayNum}/${yearFull}`;

  const getOrdinal = (n) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  const dayOrdinal = getOrdinal(dayNum);

  // 2. Format /s/ digital signature
  const rawName = ctx.activeParty || info.activeParty || info.plaintiffName || "Stephen Swanson";
  const formattedName = rawName
    .toLowerCase()
    .split(" ")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  const sigText = `/s/ ${formattedName}`;
  const sigHtml = `<span style="font-family: 'Times New Roman', serif; font-style: italic;">${sigText}</span>`;

  let html = container.innerHTML;

  // 3. Fill Certificate of Service date blanks: "This ___ day of ______, 20___"
  html = html.replace(
    /This\s*(?:&nbsp;|\s|_)*\s*day of\s*(?:&nbsp;|\s|_)*,?\s*20(?:&nbsp;|\s|_)*/gi,
    `This ${dayOrdinal} day of ${monthName}, ${yearFull}`
  );

  // 4. Fill or update "Dated: ____" lines
  html = html.replace(
    /Dated:\s*(?:&nbsp;|\s|_)+/gi,
    `Dated: ${slashDate}`
  );

  // 5. Replace blank underscore signature lines (10+ underscores) above printed names
  // Avoid double-signing if "/s/" is already present right above it
  html = html.replace(
    /(?<!\/s\/\s*)(_{10,})/g,
    `${sigHtml}<br />$1`
  );

  // 6. Also catch empty signature boxes/divs if your template uses border-bottom lines
  container.innerHTML = html;
  container.querySelectorAll(".signature-line, [data-signature-slot]").forEach((el) => {
    if (!el.textContent.includes("/s/")) {
      el.innerHTML = sigHtml;
    }
  });

  // Trigger save/input event if your app listens for DOM changes
  container.dispatchEvent(new Event("input", { bubbles: true }));
};