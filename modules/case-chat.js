// Function Module: Case Chat (Chat with OpenCase)
window.switchRightTab = function switchRightTab(tabName) {
  const chatPanel = document.getElementById("caseChatPanel");
  const activityPanel = document.getElementById("activityPanel");
  const tabBtnChat = document.getElementById("tabBtnChat");
  const tabBtnActivity = document.getElementById("tabBtnActivity");

  if (tabName === "chat") {
    chatPanel?.classList.remove("hidden");
    activityPanel?.classList.add("hidden");
    tabBtnChat?.classList.add("active");
    tabBtnActivity?.classList.remove("active");
  } else {
    chatPanel?.classList.add("hidden");
    activityPanel?.classList.remove("hidden");
    tabBtnChat?.classList.remove("active");
    tabBtnActivity?.classList.add("active");
  }
};

window.renderCaseChat = function renderCaseChat() {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  if (!Array.isArray(caseData.chatMessages)) {
    caseData.chatMessages = [];
  }

  if (caseData.chatMessages.length === 0) {
    container.innerHTML = `
      <div class="chat-welcome">
        <p><strong>Welcome to Chat with OpenCase!</strong></p>
        <p class="muted">Ask questions about your claims, evidence, timeline, or civil procedure rules. Case details and exhibits are included automatically in the conversation context.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = caseData.chatMessages.map(msg => {
    const isUser = msg.role === "user";
    // Replies are Markdown (headings, lists, tables…); what the user typed is shown as written
    const textHtml = isUser ? esc(msg.text || "").replace(/\n/g, "<br />") : Markdown.toHtml(msg.text || "");
    return `
      <div class="chat-msg ${isUser ? "chat-msg-user" : "chat-msg-assistant"}">
        <div class="chat-msg-bubble">
          <div class="chat-msg-author">${isUser ? "You" : "OpenCase AI"}</div>
          <div class="chat-msg-content${isUser ? "" : " md"}">${textHtml}</div>
        </div>
      </div>
    `;
  }).join("");

  container.scrollTop = container.scrollHeight;
};

window.sendQuickChatMessage = function sendQuickChatMessage(prompt) {
  const input = document.getElementById("chatInput");
  if (!input) return;
  input.value = prompt;
  window.handleCaseChatSubmit();
};

window.clearCaseChat = async function clearCaseChat() {
  if (!caseData.chatMessages || caseData.chatMessages.length === 0) return;
  const ok = await confirmDialog({
    title: "Clear chat history?",
    message: "This will remove all messages from this case's chat thread.",
    confirmLabel: "Clear chat",
    danger: true
  });
  if (!ok) return;
  caseData.chatMessages = [];
  saveCaseState();
  renderCaseChat();
};

window.buildCaseChatContext = function buildCaseChatContext() {
  const info = caseData.caseInfo || {};
  const role = caseData.partyRole || "PLAINTIFF";
  const counts = (caseData.counts || []).map((c, i) =>
    `Count ${i + 1}: ${c.title || 'Untitled'} - ${c.description || ''} (Answer/Defense: ${c.answer || 'None'})`
  ).join("\n");

  const timeline = (caseData.timeline || []).map(t =>
    `- ${t.date || 'Undated'}: ${typeof t === 'object' ? (t.event || '') : t} [Status: ${t.status || 'Pending'}] [Filed: ${t.filed ? 'Yes' : 'No'}]`
  ).join("\n");

  const exhibits = (caseData.exhibits || []).map((ex, i) =>
    `- Exhibit ${i + 1} (${ex.id}): ${ex.userDescription || ex.description || 'No description'} [Bates: ${ex.batesStart || 'N/A'} - ${ex.batesEnd || 'N/A'}]`
  ).join("\n");

  return [
    `CASE DETAILS:`,
    `Our Role: ${role}`,
    `Jurisdiction: ${Jurisdictions.forInfo(info).name}`,
    `Court: ${info.courtType || Jurisdictions.forInfo(info).defaultCourtType} of ${info.county || '[' + Jurisdictions.forInfo(info).locationLabel + ']'}`,
    `Parties: ${info.plaintiff || '[Plaintiff]'} vs. ${info.defendant || '[Defendant]'}`,
    `Case Number: ${info.caseNumber || 'Not assigned'}`,
    `\nCOUNTS / CLAIMS:\n${counts || 'None yet'}`,
    `\nCHRONOLOGY / TIMELINE:\n${timeline || 'None yet'}`,
    `\nEXHIBITS / EVIDENCE:\n${exhibits || 'None yet'}`
  ].join("\n");
};

window.handleCaseChatSubmit = async function handleCaseChatSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("chatSendBtn");
  const statusText = document.getElementById("chatStatusText");
  const text = (input?.value || "").trim();
  if (!text) return;

  if (!Array.isArray(caseData.chatMessages)) {
    caseData.chatMessages = [];
  }

  // Append user message
  caseData.chatMessages.push({ role: "user", text, timestamp: new Date().toISOString() });
  if (input) input.value = "";
  renderCaseChat();

  if (sendBtn) sendBtn.disabled = true;
  if (statusText) statusText.textContent = "Thinking…";

  try {
    const caseContext = buildCaseChatContext();
    const systemPrompt = `You are OpenCase AI, an expert litigation assistant and co-counsel.
You are helping the user litigate the following case:

${caseContext}

Instructions:
1. Provide accurate, clear, and actionable legal and litigation assistance.
2. Ground your analysis directly in the case facts, counts, timeline, and exhibits above.
3. Suggest concrete strategy, discoverable topics, questions, objections, or defenses where helpful.
4. Format answers in Markdown: short paragraphs, bulleted or numbered lists, **bold** for key points, and tables where they help.`;

    const recentHistory = caseData.chatMessages.slice(-8, -1).map(m => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.text
    }));

    const messages = [
      { role: "system", content: systemPrompt },
      ...recentHistory,
      { role: "user", content: text }
    ];

    let reply = "";
    if (window.cloudProviderConfigured && window.cloudProviderConfigured()) {
      reply = await window.cloudChat({ messages, temperature: 0.3 });
    } else {
      // Local LM Studio or local model fallback
      const payload = {
        model: window.MODEL_NAME || "google/gemma-4-e4b",
        messages,
        temperature: 0.3
      };
      const res = await fetch(window.LM_STUDIO_URL || "http://localhost:1234/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) {
        throw new Error(`AI model returned HTTP ${res.status}. Check AI settings or verify local model is running.`);
      }
      const data = await res.json();
      reply = data?.choices?.[0]?.message?.content || "(No response received from model)";
    }

    caseData.chatMessages.push({
      role: "assistant",
      text: reply,
      timestamp: new Date().toISOString()
    });
    saveCaseState();
  } catch (err) {
    caseData.chatMessages.push({
      role: "assistant",
      text: `⚠️ Could not reach AI provider: ${err.message}. Please verify your connection in AI Settings.`,
      timestamp: new Date().toISOString()
    });
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    if (statusText) statusText.textContent = "";
    renderCaseChat();
  }
};
