// Function Module: Chat widget (floating launcher + panel for Chat with SuperSuit)
window.CHAT_WIDGET_STORAGE_KEY = "opencase.chatWidget";
// mode is "chat" (answers questions) or "agent" (also works on the case, issue #80); see chat-agent.js
window.chatWidgetState = { open: false, expanded: false, mode: "chat" };

window.loadChatWidgetState = function loadChatWidgetState() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHAT_WIDGET_STORAGE_KEY) || "{}");
    return { open: !!saved.open, expanded: !!saved.expanded, mode: ChatAgent.normalizeMode(saved.mode) };
  } catch {
    return { open: false, expanded: false, mode: "chat" };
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

  // The demo's recorded agent run shows in the chat with no model connected
  const connected = !!window.aiAvailable || !!window.demoReplay;
  const open = connected && chatWidgetState.open;

  launcher.classList.toggle("hidden", !connected);
  launcher.setAttribute("aria-expanded", String(open));
  launcher.setAttribute("aria-label", open ? "Close Chat with SuperSuit" : "Open Chat with SuperSuit");
  panel.classList.toggle("hidden", !open);
  panel.classList.toggle("is-expanded", chatWidgetState.expanded);
  if (expandBtn) {
    const label = chatWidgetState.expanded ? "Collapse chat" : "Expand chat";
    expandBtn.setAttribute("aria-label", label);
    expandBtn.setAttribute("aria-pressed", String(chatWidgetState.expanded));
    expandBtn.title = label;
  }
  updateChatModeControls();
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

// The Chat / Agent switch, the input's placeholder and which suggestion chips show follow the mode
window.updateChatModeControls = function updateChatModeControls() {
  const mode = ChatAgent.normalizeMode(chatWidgetState.mode);
  const panel = document.getElementById("chatWidgetPanel");
  if (panel) panel.classList.toggle("is-agent", mode === "agent");
  document.querySelectorAll("#chatModeToggle [data-chat-mode]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.chatMode === mode));
  });
  const input = document.getElementById("chatInput");
  if (input) {
    input.placeholder = mode === "agent"
      ? "Tell SuperSuit what to work on, e.g. analyze the case…"
      : "Ask about this case or legal rules...";
  }
  const hint = document.getElementById("chatModeHint");
  if (hint) {
    hint.textContent = mode === "agent"
      ? "Agent: works on the case for you, re-analyzing exhibits where needed. Each step shows here."
      : "Chat: ask questions about your case, evidence, timeline, or discuss strategy.";
  }
};

window.setChatMode = function setChatMode(mode) {
  const next = ChatAgent.normalizeMode(mode);
  if (chatWidgetState.mode === next) return;
  chatWidgetState.mode = next;
  saveChatWidgetState();
  updateChatModeControls();
  renderCaseChat(); // the empty-thread welcome differs by mode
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
