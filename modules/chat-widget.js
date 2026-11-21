// Function Module: Chat widget (floating launcher + panel for Chat with OpenCase)
window.CHAT_WIDGET_STORAGE_KEY = "opencase.chatWidget";
window.chatWidgetState = { open: false, expanded: false };

window.loadChatWidgetState = function loadChatWidgetState() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHAT_WIDGET_STORAGE_KEY) || "{}");
    return { open: !!saved.open, expanded: !!saved.expanded };
  } catch {
    return { open: false, expanded: false };
  }
};

window.saveChatWidgetState = function saveChatWidgetState() {
  try {
    localStorage.setItem(CHAT_WIDGET_STORAGE_KEY, JSON.stringify(chatWidgetState));
  } catch { /* storage unavailable: state just won't persist */ }
};

// Show the launcher only while an AI is connected; the panel follows the saved open state
window.updateChatWidgetVisibility = function updateChatWidgetVisibility() {
  const launcher = document.getElementById("chatLauncher");
  const panel = document.getElementById("chatWidgetPanel");
  const expandBtn = document.getElementById("chatExpandBtn");
  if (!launcher || !panel) return;

  const connected = !!window.aiAvailable;
  const open = connected && chatWidgetState.open;

  launcher.classList.toggle("hidden", !connected);
  launcher.setAttribute("aria-expanded", String(open));
  launcher.setAttribute("aria-label", open ? "Close Chat with OpenCase" : "Open Chat with OpenCase");
  panel.classList.toggle("hidden", !open);
  panel.classList.toggle("is-expanded", chatWidgetState.expanded);
  if (expandBtn) {
    const label = chatWidgetState.expanded ? "Collapse chat" : "Expand chat";
    expandBtn.setAttribute("aria-label", label);
    expandBtn.setAttribute("aria-pressed", String(chatWidgetState.expanded));
    expandBtn.title = label;
  }
  if (open) {
    const box = document.getElementById("chatMessages");
    if (box) box.scrollTop = box.scrollHeight;
  }
};

window.openChatWidget = function openChatWidget() {
  if (!window.aiAvailable) return;
  chatWidgetState.open = true;
  saveChatWidgetState();
  updateChatWidgetVisibility();
  document.getElementById("chatInput")?.focus();
};

window.closeChatWidget = function closeChatWidget() {
  const wasOpen = chatWidgetState.open;
  chatWidgetState.open = false;
  saveChatWidgetState();
  updateChatWidgetVisibility();
  if (wasOpen) document.getElementById("chatLauncher")?.focus();
};

window.toggleChatWidget = function toggleChatWidget() {
  if (chatWidgetState.open) closeChatWidget(); else openChatWidget();
};

window.toggleChatWidgetExpanded = function toggleChatWidgetExpanded() {
  chatWidgetState.expanded = !chatWidgetState.expanded;
  saveChatWidgetState();
  updateChatWidgetVisibility();
};

window.initChatWidget = function initChatWidget() {
  window.chatWidgetState = loadChatWidgetState();
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !chatWidgetState.open) return;
    // Let open dialogs and menus handle their own Escape first
    if (document.querySelector("dialog[open], details.menu[open]")) return;
    const panel = document.getElementById("chatWidgetPanel");
    if (panel && !panel.classList.contains("hidden")) closeChatWidget();
  });
  updateChatWidgetVisibility();
};
