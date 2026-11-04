// Shared UI helpers: HTML escaping, icons, menus, toasts and dialogs.
// Loaded before app.js so every render function can use them.

/**
 * Escapes text for use inside HTML element content or quoted attributes.
 * Every user- or AI-supplied value interpolated into an innerHTML template must go through this.
 */
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * First-pass cleanup for stored document HTML (drafts, imported cases): drops active
 * content and inline event handlers. A full sanitizer (DOMPurify) is planned.
 */
function sanitizeHTML(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  doc.body.querySelectorAll("script, iframe, object, embed, link, meta, base, form").forEach(el => el.remove());
  doc.body.querySelectorAll("*").forEach(el => {
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on") || ((name === "href" || name === "src") && value.startsWith("javascript:"))) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return doc.body.innerHTML;
}

const ICON_PATHS = {
  up: '<path d="m18 15-6-6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  move: '<path d="m5 9-3 3 3 3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
  upload: '<path d="M12 16V4"/><path d="m6 10 6-6 6 6"/><path d="M4 20h16"/>',
  download: '<path d="M12 4v12"/><path d="m6 10 6 6 6-6"/><path d="M4 20h16"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><path d="M7.5 7.5h.01"/>'
};

/**
 * Inline SVG icon. Pass a label only when the icon is the sole content of a control.
 */
function icon(name, label = "") {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" ${a11y}>${ICON_PATHS[name] || ""}</svg>`;
}

/**
 * Brief, non-blocking status message (replaces alert()).
 * @param {"info"|"success"|"error"} type
 */
function notify(message, type = "info") {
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

/**
 * Modal dialog built on <dialog> (focus trap, Esc to cancel, backdrop).
 * Resolves with the chosen action's value, or null if cancelled.
 * @param {{title: string, message?: string, content?: Node, actions: {label: string, value: string, variant?: string}[]}} options
 */
function openDialog({ title, message = "", content = null, actions }) {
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
    if (content) dialog.querySelector(".app-dialog-content").appendChild(content);

    // Settle on the button press / Esc directly rather than waiting for the async "close" event
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value && value !== "cancel" ? value : null);
    };
    dialog.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      finish(e.submitter?.value);
    });
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(null);
    });
    dialog.addEventListener("close", () => finish(dialog.returnValue));

    document.body.appendChild(dialog);
    dialog.showModal();
    // Focus the primary action; for destructive confirmations that's Cancel (the first button)
    (dialog.querySelector(".btn-primary") || dialog.querySelector("button"))?.focus();
  });
}

/**
 * Yes/no confirmation (replaces confirm()). Resolves true only if confirmed.
 */
async function confirmDialog({ title, message, confirmLabel = "Confirm", danger = false }) {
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

/**
 * Pick one option from a list (replaces prompt()). Resolves with the value or null.
 */
async function chooseDialog({ title, message, label, options, confirmLabel = "Choose" }) {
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

// Dropdown menus are <details class="menu">: close them after a choice or an outside click
document.addEventListener("click", (e) => {
  document.querySelectorAll("details.menu[open]").forEach(menu => {
    if (!menu.contains(e.target) || e.target.closest(".menu-item")) menu.removeAttribute("open");
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  document.querySelectorAll("details.menu[open]").forEach(menu => {
    menu.removeAttribute("open");
    menu.querySelector("summary")?.focus();
  });
});

// Theme: System / Light / Dark. The saved choice is applied before first paint by a tiny
// inline script in each page's <head>; this only handles the toggle in the app bar.
const THEME_KEY = "opencase-theme";
const THEME_ORDER = ["system", "light", "dark"];
const THEME_LABELS = { system: "System", light: "Light", dark: "Dark" };

function getThemeChoice() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch (e) { /* storage blocked: fall back to the system setting */ }
  return "system";
}

function applyTheme(choice) {
  if (choice === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", choice);
  const button = document.getElementById("themeToggle");
  if (button) {
    button.textContent = `Theme: ${THEME_LABELS[choice]}`;
    button.title = "Switch between System, Light and Dark";
  }
}

function cycleTheme() {
  const next = THEME_ORDER[(THEME_ORDER.indexOf(getThemeChoice()) + 1) % THEME_ORDER.length];
  try {
    if (next === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch (e) { /* the choice still applies for this visit */ }
  applyTheme(next);
}

applyTheme(getThemeChoice());
