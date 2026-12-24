// Function Module: Case Chat (Chat with SuperSuit)
window.renderCaseChat = function renderCaseChat() {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  if (!Array.isArray(caseData.chatMessages)) {
    caseData.chatMessages = [];
  }

  // Every renderAll reaches here; a long thread is only rebuilt when it or the mode changed (issue #70)
  const renderKey = `${currentChatMode()}|${caseData.chatMessages.length}|${CaseHash.hashString(JSON.stringify(caseData.chatMessages))}|${(caseData.caseMemory || []).map(n => n.status[0]).join("")}`;
  if (container.dataset.renderKey === renderKey && !document.getElementById("chatStreamingBubble")) return;
  container.dataset.renderKey = renderKey;

  if (caseData.chatMessages.length === 0) {
    container.innerHTML = currentChatMode() === "agent" ? `
      <div class="chat-welcome">
        <p><strong>Agent mode</strong></p>
        <p class="muted">Tell SuperSuit what to work on, such as "analyze the case" or "check Exhibit 2 for the payment date". It reads your case, re-analyzes exhibits where needed and reports each step here. You can stop it at any time.</p>
      </div>
    ` : `
      <div class="chat-welcome">
        <p><strong>Welcome to Chat with SuperSuit!</strong></p>
        <p class="muted">Ask questions about your claims, evidence, timeline, discovery, or civil procedure rules. SuperSuit AI can inspect your exhibits, interrogatories, and timeline automatically. Switch to <strong>Agent</strong> to let it work on the case for you.</p>
      </div>
    `;
    return;
  }

  const lastAt = caseData.chatMessages.length - 1;
  container.innerHTML = caseData.chatMessages.map((msg, at) => {
    // A step the agent took (issue #80): one line, linking to the exhibit it changed
    if (msg.kind === "step") {
      const ref = msg.ref
        ? ` <button type="button" class="chat-step-link" data-ref="${esc(msg.ref)}" onclick="goToExhibitRef(this.dataset.ref)" title="Show ${esc(msg.ref)}">Show</button>`
        : Number.isInteger(msg.timelineIndex)
          ? ` <button type="button" class="chat-step-link" onclick="goToTimelineEvent(${msg.timelineIndex})" title="Show event ${msg.timelineIndex + 1}">Show</button>`
          : msg.open === "production"
            ? ` <button type="button" class="chat-step-link" onclick="exportEvidenceZip()" title="Accept or reject the suggestions in Produce evidence">Review</button>`
            : msg.open === "filing-check"
              ? ` <button type="button" class="chat-step-link" onclick="openFilingCheck({ rerun: false })" title="Accept or dismiss what the check found">Review</button>`
              : msg.open === "brief-breakdown"
                ? ` <button type="button" class="chat-step-link" onclick="openBriefBreakdown()" title="See each claim and the response outline">Open</button>`
                : "";
      return `<div class="chat-step${msg.failed ? " is-failed" : ""}"><span class="chat-step-text">${esc(msg.text || "")}</span>${ref}</div>`;
    }
    // After an agent run that changed the case (issue #94): its changes are one History entry
    // A note the agent wants to keep in Case memory (#451): never kept until the person says so
    if (msg.kind === "memory-offer") {
      const note = (caseData.caseMemory || []).find(n => n.id === msg.noteId);
      if (!note) return "";
      const state = note.status === "pending"
        ? `<button type="button" class="btn btn-sm btn-primary" onclick="settleMemoryNote('${esc(note.id)}', true)">Keep</button> <button type="button" class="btn btn-sm" onclick="settleMemoryNote('${esc(note.id)}', false)">Dismiss</button>`
        : `<span class="chat-memory-state">${note.status === "kept" ? "Kept in Case memory" : "Dismissed"}</span>`;
      return `<div class="chat-memory-offer"><span><strong>Remember?</strong> ${esc(note.text)}</span> ${state}</div>`;
    }
    if (msg.kind === "plan") return typeof renderChatPlan === "function" ? renderChatPlan(msg) : "";
    if (msg.kind === "undo-offer") {
      return `<div class="chat-undo-offer"><span>${esc(msg.text || "")}</span> <button type="button" class="btn btn-action" onclick="undoAgentRun(${Number(msg.historyAt) || 0})">Undo the agent's changes</button></div>`;
    }
    const isUser = msg.role === "user";
    // On a records matter the agent's "Exhibit 3" reads "Document 3", as the cards do (#1379); the person's own words stay
    const textHtml = isUser ? esc(msg.text || "").replace(/\n/g, "<br />") : chatReplyHtml(msg.text);
    return `
      <div class="chat-msg ${isUser ? "chat-msg-user" : "chat-msg-assistant"}">
        <div class="chat-msg-bubble">
          <div class="chat-msg-author">${isUser ? "You" : "SuperSuit AI"}</div>
          <div class="chat-msg-content${isUser ? "" : " md"}">${textHtml}</div>
          ${isUser ? "" : `<button type="button" class="chat-read-aloud btn-link" onclick="readChatMessage(this)" aria-label="${esc(tr("Read aloud"))}" title="${esc(tr("Read aloud"))}">🔊</button>`}
        </div>
        ${!isUser && at === lastAt && Array.isArray(msg.suggestions) && msg.suggestions.length ? `<div class="chat-suggestions" role="group" aria-label="${esc(tr("Next steps"))}">${msg.suggestions.map(s => `<button type="button" class="chat-chip" data-prompt="${esc(s.prompt)}" title="${esc(s.prompt)}" onclick="sendQuickChatMessage(this.dataset.prompt)">${esc(s.label)}</button>`).join("")}</div>` : ""}
      </div>
    `;
  }).join("");

  container.scrollTop = container.scrollHeight;
};

window.currentChatMode = function currentChatMode() {
  return ChatAgent.normalizeMode(window.chatWidgetState?.mode);
};

window.sendQuickChatMessage = function sendQuickChatMessage(prompt) {
  const input = document.getElementById("chatInput");
  if (!input) return;
  input.value = prompt;
  window.chatQuickPrompt = prompt;   // sent by a button, not typed: no plan first, and not the person's statement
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
  if (caseChatRun) caseChatRun.stopped = true;
  caseData.chatMessages = [];
  saveCaseState();
  renderCaseChat();
};

window.buildCaseChatContext = function buildCaseChatContext({ budget = CaseContext.BUDGET, query = "" } = {}) {
  const info = caseData.caseInfo || {};
  const role = caseData.partyRole || "PLAINTIFF";
  // Each list is cut to its share of a model-sized budget on a very large case (CaseContext); the agent reads the rest
  const { text: lists } = CaseContext.sectionsText(caseData, { budget, exhibits: CaseDocs.exhibits(caseData) || [], tagsOf: ex => CaseDocs.customTags(ex) });

  // Answers given to the old "Analyze case" orchestrator's questions, kept in older cases
  const earlierAnswers = (Array.isArray(caseData.arguments) ? caseData.arguments : [])
    .filter(a => a && (a.answer || a.question))
    .map(a => `- Q: ${a.question || "(question)"}\n  A: ${a.answer || ""}`)
    .join("\n");

  return [
    `CASE DETAILS:`,
    MatterType.contextLine(caseData),
    `Our Role: ${role}`,
    `Jurisdiction: ${Jurisdictions.forInfo(info).name}`,
    `Court: ${info.courtType || Jurisdictions.forInfo(info).defaultCourtType} of ${info.county || '[' + Jurisdictions.forInfo(info).locationLabel + ']'}`,
    `Parties: ${info.plaintiff || '[Plaintiff]'} vs. ${info.defendant || '[Defendant]'}`,
    `Case Number: ${info.caseNumber || 'Not assigned'}`,
    caseData.claimSummary ? `\nSTATEMENT OF CLAIM / SUMMARY:\n${String(caseData.claimSummary).slice(0, Math.min(6000, Math.floor(budget / 4)))}` : "",
    `\nCOUNTS / CLAIMS:\n${lists.counts}`,
    `\nCHRONOLOGY / TIMELINE:\n${lists.timeline}`,
    `\nEXHIBITS / EVIDENCE:\n${lists.exhibits}`,
    `\nINTERROGATORIES (${(caseData.interrogatories || []).length}):\n${lists.interrogatories}`,
    `\nDOCUMENT REQUESTS (${(caseData.documentRequests || []).length}):\n${lists.documentRequests}`,
    earlierAnswers ? `\nEARLIER ANSWERS FROM THE USER:\n${earlierAnswers}` : "",
    // What the user answered on Questions for you (#545): don't ask again
    window.UserQuestions && UserQuestions.counts(caseData).answered ? `\nTHE USER'S ANSWERS TO YOUR QUESTIONS:\n${UserQuestions.contextBlock(caseData, { budget: Math.min(3000, Math.floor(budget / 8)) })}` : "",
    // Case memory and what the person already said (#451), the parts that fit this message first
    window.Testimony ? `\n${Testimony.contextBlock(caseData, { query, budget: Math.min(6000, Math.floor(budget / 5)) })}` : ""
  ].filter(s => s && s.trim()).join("\n");
};

/**
 * Creates or updates a live streaming assistant bubble in #chatMessages without re-rendering prior messages.
 */
/** The agent's reply as HTML, in the words this matter's screen uses */
window.chatReplyHtml = function chatReplyHtml(text) {
  const html = Markdown.toHtml(text || "");
  return window.screenDialect === "records" ? RecordsWording.html(html) : html;
};

function updateStreamingBubble(text) {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  let contentEl = document.getElementById("chatStreamingContent");
  if (!contentEl) {
    const wrapper = document.createElement("div");
    wrapper.id = "chatStreamingBubble";
    wrapper.className = "chat-msg chat-msg-assistant";
    wrapper.innerHTML = `
      <div class="chat-msg-bubble">
        <div class="chat-msg-author">SuperSuit AI</div>
        <div id="chatStreamingContent" class="chat-msg-content md"></div>
      </div>
    `;
    container.appendChild(wrapper);
    contentEl = document.getElementById("chatStreamingContent");
  }

  contentEl.innerHTML = chatReplyHtml(text);
  container.scrollTop = container.scrollHeight;
}

function removeStreamingBubble() {
  const el = document.getElementById("chatStreamingBubble");
  if (el) el.remove();
}

/**
 * Streams a completion from LM Studio (or falls back to cloudChat if configured),
 * assembling both incremental content tokens and streamed tool_calls. A dropped connection, a busy server or a
 * model that goes quiet is tried again (AiRetry); `signal` cuts it off when the user stops.
 */
async function streamChatCompletion(messages, tools, onToken, { signal = null, title = "Chat", job = "agent" } = {}) {
  return AiRetry.withRetry(() => streamChatOnce(messages, tools, onToken, signal, job),
    { messages, signal, onRetry: text => { aiRetryNote(title, text); const st = document.getElementById("chatStatusText"); if (st) st.textContent = text + "…"; } });
}

async function streamChatOnce(messages, tools, onToken, signal, job = "agent") {
  // The demo's recorded run (demo-agent-run.js): the model's side comes from the recording
  if (window.demoReplay) return demoReplayNext(onToken, signal);
  if (window.cloudProviderConfigured && window.cloudProviderConfigured()) {
    const res = await window.cloudChat({ messages, tools, temperature: 0.3 }, { signal, title: "Chat" });
    const msg = typeof res === "string" ? { role: "assistant", content: res } : res;
    if (msg?.content && onToken) onToken(msg.content);
    return msg;
  }

  const payload = {
    // The model chosen in AI settings, or the one picked for this job (MODEL_NAME is only the old built-in default)
    model: jobModelFor("Chat", job),
    messages,
    ...(tools ? { tools, tool_choice: "auto" } : {}),
    temperature: 0.3,
    stream: true
  };

  let res;
  try {
    res = await lmStudioFetch("/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      ...(signal ? { signal } : {})
    });
  } catch (err) {
    if (AiRetry.isStop(err) || (signal && signal.aborted)) throw AiRetry.stopped();
    const e = new Error("Couldn't reach the AI model. Check AI settings, or that LM Studio's server is running.");
    e.network = true;
    throw e;
  }

  if (!res.ok) {
    const e = new Error(`AI model returned HTTP ${res.status}. Check AI settings or verify local model is running.`);
    e.status = res.status;
    try { e.body = (await res.text()).slice(0, 600); } catch {}
    throw e;
  }

  if (!res.body) {
    const data = await res.json();
    const fallbackMsg = data?.choices?.[0]?.message || { role: "assistant", content: "(No response received from model)" };
    if (fallbackMsg.content && onToken) onToken(fallbackMsg.content);
    return fallbackMsg;
  }

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullContent = "";
  const toolCallsMap = new Map();

  const handleLine = rawLine => {
    const line = rawLine.trim();
    if (!line || !line.startsWith("data:")) return;
    const dataStr = line.slice(5).trim();
    if (dataStr === "[DONE]") return;
    let parsed;
    try { parsed = JSON.parse(dataStr); } catch { return; }
    const delta = parsed?.choices?.[0]?.delta || parsed?.choices?.[0]?.message;
    if (!delta) return;

    // Streamed text tokens
    if (typeof delta.content === "string" && delta.content.length > 0) {
      fullContent += delta.content;
      if (onToken) onToken(fullContent);
    }

    // Streamed tool_calls fragments
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        if (!toolCallsMap.has(idx)) {
          toolCallsMap.set(idx, { id: tc.id || `call_${Date.now()}_${idx}`, type: "function", function: { name: "", arguments: "" } });
        }
        const entry = toolCallsMap.get(idx);
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.function.name += tc.function.name;
        if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
      }
    }
  };

  for await (const value of AiRetry.readWithStall(res.body.getReader(), { signal })) {
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    lines.forEach(handleLine);
  }
  buffer += decoder.decode();
  // The last line can come without a newline after it
  if (buffer) handleLine(buffer);

  const tool_calls = Array.from(toolCallsMap.values());
  recordAiUsage({ title: "Chat", provider: "lmstudio", model: payload.model, messages: payload.messages, reply: (fullContent || "") + (tool_calls.length ? JSON.stringify(tool_calls) : "") });
  const assembled = { role: "assistant", content: fullContent || null };
  if (tool_calls.length > 0) {
    assembled.tool_calls = tool_calls;
  }
  return assembled;
}

// Stop cuts off the AI call in progress, then the agent stops before its next step
window.stopCaseChat = function stopCaseChat() {
  if (!caseChatRun) return;
  caseChatRun.stopped = true;
  if (caseChatRun.abort) caseChatRun.abort.abort();
  agentPool.stopGroup("chat");
  const statusText = document.getElementById("chatStatusText");
  if (statusText) statusText.textContent = "Stopping after this step…";
  const stopBtn = document.getElementById("chatStopBtn");
  if (stopBtn) stopBtn.disabled = true;
};

function setChatRunning(running) {
  const sendBtn = document.getElementById("chatSendBtn");
  const stopBtn = document.getElementById("chatStopBtn");
  if (sendBtn) {
    sendBtn.disabled = running;
    sendBtn.classList.toggle("hidden", running);
  }
  if (stopBtn) {
    stopBtn.disabled = false;
    stopBtn.classList.toggle("hidden", !running);
  }
  document.getElementById("chatWidgetPanel")?.classList.toggle("is-running", running);
}

/**
 * The model ↔ tools loop of one chat run (or one subagent): asks the model, runs the tools it calls, and repeats
 * until it answers in text. Returns the answer, or "" when the steps ran out or the user pressed Stop. A
 * run_subagents call runs each task as its own loop with a fresh conversation (see runSubagents).
 */
async function runChatToolLoop({ thread, tools: offered, pool = null, run, statusText, systemPrompt, stream = false, subagent = null }) {
  const maxTurns = run.maxTurns;
  // The tools offered can grow during the run (find_tools); `pool` is everything the run may use
  const tools = [...offered];
  const all = Array.isArray(pool) && pool.length ? pool : tools;
  const allNames = [...new Set([...all, ...tools].map(t => t.function.name))];
  const seenCalls = new Map();
  let nudged = false;
  // The model's context, when LM Studio says what it is: the conversation sent is kept inside it (the run keeps
  // its full thread). When it isn't known, the conversation is only shortened after the model says it was too big.
  let contextTokens = 0;
  try { contextTokens = typeof modelContextTokens === "function" ? await modelContextTokens() : 0; } catch {}
  // A tool's result is cut to what the model's window can take (#574)
  const resultChars = ModelProfile.profile(contextTokens).resultChars;
  let room = 0, toldShort = false, toldFolded = 0;
  const who = subagent ? `Subagent ${subagent.index + 1}/${subagent.total} · ${subagent.title}: ` : "";
  // Several subagents at once share one status line: theirs shows "3 running, 2 of 10 done" instead
  const setStatus = text => { if (!statusText) return; statusText.textContent = subagent?.progress ? subagent.progress() : text; };
  const stopped = () => run.stopped || !!(subagent && subagent.stopped && subagent.stopped());
  const signal = chatSignal(run, subagent);
  for (let turn = 0; turn < maxTurns; turn++) {
    if (stopped()) return "";
    {
      setStatus(who + (turn === 0
        ? (subagent ? "starting…" : "Waiting for AI model to analyze your question…")
        : `Sending retrieved case records back to AI model (step ${turn + 1}${maxTurns === Infinity ? "" : ` of ${maxTurns}`})…`));
    }

    let isStreamingText = false;
    let msg;
    for (let squeeze = 0; ; squeeze++) {
      const limit = room || AgentContext.budget(contextTokens, tools);
      const fitted = limit ? AgentContext.fit(thread, limit) : { thread, shortened: 0 };
      if (fitted.folded && fitted.folded > toldFolded) {
        toldFolded = fitted.folded;
        logAI(subagent ? subagent.label : "Chat", `Folded ${fitted.folded} earlier step${fitted.folded === 1 ? "" : "s"} into a short note to fit the model's context${contextTokens ? ` (${contextTokens} tokens)` : ""}`);
        setStatus(who + `Folded ${fitted.folded} earlier step${fitted.folded === 1 ? "" : "s"} to fit the model…`);
      }
      if (fitted.shortened && !toldShort) { toldShort = true; logAI(subagent ? subagent.label : "Chat", `Shortened ${fitted.shortened} earlier result${fitted.shortened === 1 ? "" : "s"} to stay inside the model's context${contextTokens ? ` (${contextTokens} tokens)` : ""}`); }
      try {
        msg = await streamChatCompletion(fitted.thread, tools.length ? tools : undefined, stream ? (partialText) => {
          if (!isStreamingText) {
            isStreamingText = true;
            if (statusText) statusText.textContent = "Streaming AI response…";
          }
          updateStreamingBubble(partialText);
        } : null, { signal, title: subagent ? subagent.label : "Chat", job: subagent ? "subagent" : "agent" });
        break;
      } catch (err) {
        // Stopped mid-reply: the run ends quietly, like a stop between steps
        if (AiRetry.isStop(err) || stopped()) { if (stream) removeStreamingBubble(); return ""; }
        // Too big for the model: send less (each time about 40% less) and try again
        if (AgentContext.isOverflow(err) && squeeze < 3) {
          room = Math.max(AgentContext.MIN_BUDGET / 2, Math.floor(AgentContext.size(fitted.thread) * 0.6));
          setStatus(who + "The model's context is full; sending a shorter conversation…");
          continue;
        }
        if (AgentContext.isOverflow(err)) throw new Error("the request is bigger than the model's context even after shortening. Load the model with a larger context in LM Studio, or lower Tools offered per request in AI settings");
        throw err;
      }
    }

    // A small model often writes its tool call as text instead of making it
    if (msg && (!msg.tool_calls || !msg.tool_calls.length) && tools.length) {
      const written = ToolRouter.textToolCalls(msg.content, allNames);
      if (written.length) { msg = { role: "assistant", content: null, tool_calls: written }; logAI("Agent", `${who}Read ${written.length} tool call${written.length === 1 ? "" : "s"} the model wrote as text`); }
    }
    if (!msg?.tool_calls || msg.tool_calls.length === 0 || typeof window.executeChatTool !== "function") {
      const answer = String(msg?.content || "").replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "").trim();
      // An empty reply after the tools ran: ask once for the answer instead of giving up
      if (!answer && turn > 0 && !nudged && !stopped()) {
        nudged = true;
        if (stream) removeStreamingBubble();
        thread.push({ role: "user", content: "Now give your answer: say what you found or did, in plain words." });
        continue;
      }
      return msg?.content || "(No response received from model)";
    }

    // If the model emitted any pre-tool text, clear the temporary bubble before running tools
    if (stream) removeStreamingBubble();
    thread.push(msg);

    for (let i = 0; i < msg.tool_calls.length; i++) {
      const call = msg.tool_calls[i];
      // A misspelled tool name ("getExhibit", "functions.get_exhibit") is run as the tool it means
      const fixed = call.function && !allNames.includes(call.function.name) ? ToolRouter.repairName(call.function.name, allNames) : null;
      if (fixed) call.function.name = fixed;
      const toolName = call.function?.name;
      // Arguments a small model got nearly right (a number as text, a misnamed parameter, "Admitted" for "admitted")
      const schema = (all.find(t => t.function.name === toolName) || tools.find(t => t.function.name === toolName) || {}).function?.parameters;
      const mended = schema ? ToolRouter.repairArgs(schema, call.function?.arguments) : null;
      if (mended && mended.fixed.length) call.function.arguments = JSON.stringify(mended.args);
      const stepPrefix = who + (msg.tool_calls.length > 1 ? `[${i + 1}/${msg.tool_calls.length}] ` : "");

      if (subagent?.progress) {
        setStatus("");
      } else if (typeof window.describeToolActivity === "function") {
        window.describeToolActivity(toolName, call.function?.arguments, stepPrefix);
      } else if (statusText) {
        statusText.textContent = `${stepPrefix}Running ${toolName}…`;
      }

      let result;
      if (stopped()) {
        result = { error: "Stopped by the user." };
      } else if (toolName === ToolRouter.FIND) {
        const need = String(ChatAgent.parseArgs(call.function?.arguments).need || "");
        const found = ToolRouter.search(need, all, AgentSkills.list ? AgentSkills.list() : [], 6);
        const have = new Set(tools.map(t => t.function.name));
        found.forEach(f => { if (!have.has(f.name)) { tools.push(f.tool); have.add(f.name); } });
        result = found.length
          ? { added: found.map(f => ({ name: f.name, about: f.about })), note: "These tools are now available. Call the one you need." }
          : { error: `No tool matches "${need}". Describe what you want to do in other words, or tell the user it can't be done from the chat.` };
      } else if (!allNames.includes(toolName) && !(AgentTools.has(toolName) && Packs.offTools(caseData).has(toolName)) /* named outright though its pack is off: it still runs */) {
        result = { error: `There is no tool named ${toolName}. Closest: ${ToolRouter.nearest(toolName, allNames).join(", ")}.${tools.some(t => t.function.name === ToolRouter.FIND) ? " Or call find_tools with what you need." : ""}` };
      } else if (ToolRouter.sameCall(seenCalls, call)) {
        result = { error: "You already made this exact call and have its result above. Don't repeat it: use that result, try something different, or give your answer." };
      } else if (AgentTools.has(toolName)) {
        // A tool another module registered: it calls the same function as the feature's own button
        const action = await AgentTools.call(toolName, call.function?.arguments, {
          run, caseData, subagent, inPool: !!subagent,
          claimEdit: () => ChatAgent.claimEdit(run),
          fail: error => ({ result: { error } })
        });
        result = action.result;
        if (action.step) {
          const step = subagent ? { ...action.step, text: `${subagent.label}: ${action.step.text}` } : action.step;
          caseData.chatMessages.push({ role: "assistant", kind: "step", ...step, timestamp: new Date().toISOString() });
          if (subagent && subagent.changes) subagent.changes.push(action.step.text);
          renderCaseChat();
        }
      } else if (toolName === ChatAgent.SUBAGENT_TOOL && !subagent && run.mode === "agent") {
        result = await runSubagents(ChatAgent.parseArgs(call.function?.arguments), { run, statusText, systemPrompt });
      } else if (ChatAgent.isActionTool(toolName) && !(subagent && toolName === ChatAgent.SUBAGENT_TOOL)) {
        const action = await runAgentAction(toolName, call.function?.arguments, run);
        result = action.result;
        if (action.step) {
          const step = subagent ? { ...action.step, text: `${subagent.label}: ${action.step.text}` } : action.step;
          caseData.chatMessages.push({ role: "assistant", kind: "step", ...step, timestamp: new Date().toISOString() });
          if (subagent && subagent.changes) subagent.changes.push(action.step.text);
          renderCaseChat();
        }
      } else if (ChatAgent.isActionTool(toolName)) {
        result = { error: "A subagent can't start subagents. Do the task yourself." };
      } else {
        result = await window.executeChatTool(toolName, call.function?.arguments);
      }
      // A failed call that left out a required argument is told which, with what each is for
      if (mended && mended.missing.length && result && typeof result === "object" && result.error && !result.hint) {
        result = { ...result, hint: `This call left out: ${mended.missing.join("; ")}. Call ${toolName} again with them.` };
      }
      // After a change to the case, reading the same thing again is a fair check, not a loop
      if (ChatAgent.isActionTool(toolName) || (AgentTools.get(toolName) || {}).edits) seenCalls.clear();
      thread.push({
        role: "tool",
        tool_call_id: call.id,
        name: toolName,
        content: ToolRouter.clipResult(result, resultChars)
      });
    }

    setStatus(who + "Synthesizing findings from case records…");
  }
  return "";
}

/** The signal that cuts off a run's AI calls: the Stop button's, and a subagent's own Stop in the panel. */
function chatSignal(run, subagent) {
  const signals = [run.abort && run.abort.signal, subagent && subagent.signal].filter(Boolean);
  if (signals.length < 2) return signals[0] || null;
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const both = new AbortController();
  signals.forEach(sg => sg.aborted ? both.abort() : sg.addEventListener("abort", () => both.abort(), { once: true }));
  return both.signal;
}

/**
 * run_subagents: each task gets its own conversation (the case, the agent's instructions and its one task), so
 * the model's whole attention goes to it. They run in the shared subagent pool (agent-pool.js), so AI settings →
 * "at the same time" holds across the chat, Find response and the case board together, and each shows in the
 * Subagents panel, where it can be stopped on its own. All share the run: the same limits on changes, the same
 * Stop button, and one Undo for everything. A task that fails (a dropped connection, a busy model) is tried once
 * more. Returns, in task order, each one's status, summary and the changes it made.
 */
async function runSubagents(args, { run, statusText, systemPrompt }) {
  const parsed = ChatAgent.subagentTasks(args, run.limits);
  if (parsed.error) return { error: parsed.error };
  const { tasks } = parsed;
  const step = (text, failed = false) => {
    caseData.chatMessages.push({ role: "assistant", kind: "step", text, ...(failed ? { failed: true } : {}), timestamp: new Date().toISOString() });
    renderCaseChat();
  };
  const atOnce = Math.min(tasks.length, run.limits?.parallel > 0 ? run.limits.parallel : tasks.length);
  step(`Started ${tasks.length} subagent${tasks.length === 1 ? "" : "s"}${atOnce > 1 ? `, ${atOnce} at a time` : ""}: ${tasks.map(t => t.title).join(", ")}`);
  const registered = AgentTools.schemas("agent", { subagent: true });
  const known = new Set([...ChatAgent.ACTION_TOOLS, ...registered.actions].map(t => t.function.name));
  let finishedCount = 0, running = 0;
  const progress = tasks.length > 1 ? () => `Subagents: ${running} running, ${finishedCount} of ${tasks.length} done…` : null;

  const runOne = async (i, job) => {
    const task = tasks[i];
    const label = `Subagent ${i + 1}/${tasks.length} · ${task.title}`;
    const only = (task.tools || []).filter(n => known.has(n));
    const unknown = (task.tools || []).filter(n => !known.has(n));
    const pool = Packs.filterTools(caseData, ChatAgent.toolsFor("agent", [...window.CHAT_TOOLS, ...registered.read], { subagent: true, extraActions: registered.actions, only: only.length || task.exact ? only : null, exact: !!task.exact }));
    // Each subagent is offered the tools that fit its own task; it can load others with find_tools
    let subTokens = 0;
    try { subTokens = typeof modelContextTokens === "function" ? await modelContextTokens() : 0; } catch {}
    const picked = ToolRouter.pick({ text: `${task.title}\n${task.instructions}`, tools: pool, skills: AgentSkills.list ? AgentSkills.list() : [], max: ModelProfile.toolsFor(run.limits.tools, ChatAgent.DEFAULT_LIMITS.tools, ModelProfile.profile(subTokens)), must: only, core: ToolRouter.CORE.filter(n => n !== ChatAgent.SUBAGENT_TOOL) });
    const tools = picked.tools;
    const sub = { index: i, total: tasks.length, title: task.title, label, progress, changes: [], stopped: job.stopped, signal: job.signal };
    logAI("Agent", `${label}: started`);
    running += 1;
    try {
      for (let attempt = 1; ; attempt++) {
        const thread = [
          { role: "system", content: (run.promptFor ? run.promptFor(picked.names) : systemPrompt) + "\n" + (I18n.aiLine(currentLanguage(), { papers: true }) ? I18n.aiLine(currentLanguage(), { papers: true }) + "\n" : "") + ChatAgent.subagentAddendum({ ...task, tools: only }, i, tasks.length) },
          { role: "user", content: task.instructions }
        ];
        try {
          const summary = await runChatToolLoop({ thread, tools, pool, run, statusText, systemPrompt, subagent: sub });
          const status = summary ? "done" : (run.stopped || job.stopped()) ? "stopped" : "ran out of steps";
          step(`${label}: ${status}`, !summary);
          return { title: task.title, status, summary: summary || "", changes: sub.changes, ...(unknown.length ? { unknownTools: unknown } : {}) };
        } catch (err) {
          if (attempt >= 2 || run.stopped || job.stopped()) throw err;
          // Starting over would make its changes a second time, so a subagent that already changed the case isn't retried
          if (sub.changes.length) throw new Error(`${err.message || "AI error"} after ${sub.changes.length} change${sub.changes.length === 1 ? "" : "s"}; not retried, so they aren't made twice`);
          step(`${label}: ${err.message || "AI error"}; trying once more`, true);
        }
      }
    } catch (err) {
      step(`${label}: failed (${err.message})`, true);
      return { title: task.title, status: "failed", error: err.message, changes: sub.changes };
    } finally {
      running -= 1;
      finishedCount += 1;
      if (progress && statusText) statusText.textContent = progress();
    }
  };

  const results = await Promise.all(tasks.map((task, i) => agentPool.run(job => runOne(i, job), { label: `Chat · ${task.title}`, group: "chat" })
    .then(r => r || { title: task.title, status: "not started: stopped before its turn", changes: [] })));
  return { subagents: results };
}

/** The agent's (or chat's) instructions for a run, given the names of the tools offered */
function chatPromptFor(run, caseContext, poolNames) {
  const isAgent = run.mode === "agent";
  return names => {
    const keep = lines => ToolRouter.guideFor(lines, names, poolNames);
    const readTools = ["get_exhibit", "get_discovery_item", "get_answer", "get_timeline", "get_case_overview", "search_case"].filter(n => names.includes(n));
    const routed = names.length < poolNames.length
      ? `\nYou are shown the ${names.length} tools that fit this request, out of ${poolNames.length}. When you need to do something none of them does, call find_tools with a few words for it and the right tools are added.`
      : "";
    return `You are SuperSuit AI, an expert litigation assistant and co-counsel.
You are helping the user litigate the following case:

${caseContext}

Instructions:
1. Provide accurate, clear, and actionable legal and litigation assistance.
2. Ground your analysis directly in the case facts, counts, timeline, discovery items, and exhibits above.
3. Use your read-only tools (${readTools.join(", ") || "the ones you are given"}) whenever you need the full OCR text of an exhibit, the Answer, or exact discovery wording.
4. ${ChatAgent.REPLY_STYLE.join("\n   ")}
5. Markdown is shown: **bold** for the one thing that matters most, a table only for figures.${routed}${isAgent ? "\n" + ChatAgent.systemAddendum(run.limits, AgentTools.guideLines("agent"), keep) : ""}`;
  };
}

/** Sets run.promptFor for work that runs without a chat message of its own (a plan's steps, #575) */
async function planRunPrompt(run, text) {
  let contextTokens = 0;
  try { contextTokens = typeof modelContextTokens === "function" ? await modelContextTokens() : 0; } catch {}
  const caseContext = buildCaseChatContext({ budget: AgentContext.caseBudget(contextTokens, CaseContext.BUDGET), query: text });
  const registered = AgentTools.schemas("agent");
  const poolNames = Packs.filterTools(caseData, ChatAgent.toolsFor("agent", [...window.CHAT_TOOLS, ...registered.read], { extraActions: registered.actions })).map(t => t.function.name);
  run.promptFor = chatPromptFor(run, caseContext, poolNames);
  return run.promptFor(poolNames);
}

/**
 * Runs one step of a plan as its own subagent, with only the action tools the step names (exact: none when it
 * names none). task: { title, instructions, tools }. Returns { title, status, summary, changes } or { status: "failed", error }.
 */
window.runPlanStep = async function runPlanStep(task, { run, statusText = null } = {}) {
  const systemPrompt = await planRunPrompt(run, `${task.title}\n${task.instructions}`);
  const out = await runSubagents({ tasks: [{ ...task, exact: true }] }, { run, statusText, systemPrompt });
  if (out.error) return { title: task.title, status: "failed", error: out.error, changes: [] };
  return out.subagents[0];
};

window.handleCaseChatSubmit = async function handleCaseChatSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  const input = document.getElementById("chatInput");
  const statusText = document.getElementById("chatStatusText");
  const text = (input?.value || "").trim();
  if (!text || caseChatRun) return;
  const quick = window.chatQuickPrompt != null && String(window.chatQuickPrompt).trim() === text;
  window.chatQuickPrompt = null;

  // The mode is fixed for the whole run, even if the toggle changes while it works
  const run = ChatAgent.createRun(currentChatMode(), agentLimits());
  run.abort = typeof AbortController === "function" ? new AbortController() : null;
  const isAgent = run.mode === "agent";
  caseChatRun = run;
  // What the person tells the chat about what happened goes on My statements, word for word (#451). Saved
  // before the agent's History step, so undoing the agent's changes doesn't take back what the person said.
  const said = window.keepStatement && !quick ? keepStatement(text, { source: "chat", ref: `Chat message ${(caseData.chatMessages || []).length + 1}` }) : null;
  if (said) await window.keepStatementDone;   // its fingerprint is on before the agent's step starts, so it isn't one of the agent's changes
  if (said && isAgent && caseHistory) { clearTimeout(saveCaseTimer); try { await writeCaseToBrowser(); } catch {} }
  // Everything the agent changes in this run is one step in History, so it can be undone at once
  if (isAgent) holdCaseHistory("the agent's changes");

  if (!Array.isArray(caseData.chatMessages)) {
    caseData.chatMessages = [];
  }

  // Append user message
  caseData.chatMessages.push({ role: "user", text, timestamp: new Date().toISOString() });
  if (input) input.value = "";
  renderCaseChat();

  setChatRunning(true);
  if (statusText) statusText.textContent = "Building case context and connecting to AI model…";
  if (isAgent) logAI("Agent", text);

  try {
    // The case summary takes about a third of a small model's context; the agent reads the rest with its tools
    let contextTokens = 0;
    try { contextTokens = typeof modelContextTokens === "function" ? await modelContextTokens() : 0; } catch {}
    const caseContext = buildCaseChatContext({ budget: AgentContext.caseBudget(contextTokens, CaseContext.BUDGET), query: text });
    // The tools for this request: all of them when AI settings says so, else the ones that fit what was asked
    const registered = AgentTools.schemas(run.mode);
    // The tools of packs that are off for this matter aren't offered (packs.js)
    const pool = Packs.filterTools(caseData, ChatAgent.toolsFor(run.mode, [...window.CHAT_TOOLS, ...registered.read], { extraActions: registered.actions }));
    const poolNames = pool.map(t => t.function.name);
    // Plan first (#575): a big job gets a plan to edit and run instead of starting at once
    if (isAgent && typeof planFirstFor === "function" && planFirstFor(text, { quick })) {
      if (statusText) statusText.textContent = "Writing a plan…";
      caseData.chatMessages.push(await makeChatPlan(text, { caseContext, pool, signal: run.abort && run.abort.signal }));
      saveCaseState();
      return;
    }
    const earlier = caseData.chatMessages.slice(0, -1).filter(m => m.role === "user" && !m.kind).slice(-3).map(m => m.text);
    const picked = ToolRouter.pick({ text, recent: earlier, tools: pool, must: ["suggest_next"] /* next steps are buttons, not prose */, skills: AgentSkills.list(), max: ModelProfile.toolsFor(run.limits.tools, ChatAgent.DEFAULT_LIMITS.tools, ModelProfile.profile(contextTokens)) });
    const promptFor = chatPromptFor(run, caseContext, poolNames);
    run.promptFor = promptFor;
    const systemPrompt = promptFor(picked.names);
    const languageLine = I18n.aiLine(currentLanguage(), { papers: true });

    // Agent steps are shown to the user only; the model gets the tool results within its own run
    const recentHistory = caseData.chatMessages.slice(0, -1).filter(m => !m.kind) /* steps and undo offers are not conversation */.slice(-7).map(m => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.text
    }));

    const thread = [
      { role: "system", content: languageLine ? `${systemPrompt}\n${languageLine}` : systemPrompt },
      ...recentHistory,
      { role: "user", content: text }
    ];

    if (picked.hidden) logAI(isAgent ? "Agent" : "Chat", `Offered ${picked.names.length} of ${poolNames.length} tools: ${picked.names.join(", ")}`);
    let reply = await runChatToolLoop({ thread, tools: picked.tools, pool, run, statusText, systemPrompt, stream: true });
    if (run.stopped && !reply) reply = "Stopped. Send another message to pick up where I left off.";

    if (!reply) {
      reply = isAgent
        ? `I reached the most steps one message allows (${run.maxTurns}; you can raise it in AI settings)${run.edits ? `, after ${run.edits} change${run.edits === 1 ? "" : "s"}` : ""}. Say **continue** and I'll pick up where I left off.`
        : "Reached maximum lookup steps while inspecting the case. Please narrow your question.";
    } else if (isAgent && run.budgetHit && !/\bcontinue\b/i.test(reply)) {
      // The change budget ran out (#117): make sure the user knows how to carry on
      reply += `\n\nI made the most changes one message allows (${run.limits.edits}; you can raise it in AI settings). Say **continue** to keep going.`;
    }

    removeStreamingBubble();
    caseData.chatMessages.push({
      role: "assistant",
      text: reply,
      ...(run.suggestions && run.suggestions.length && !run.stopped ? { suggestions: run.suggestions } : {}),
      timestamp: new Date().toISOString()
    });
    saveCaseState();
  } catch (err) {
    removeStreamingBubble();
    caseData.chatMessages.push({
      role: "assistant",
      text: `⚠️ Could not reach AI provider: ${err.message}. Please verify your connection in AI Settings.`,
      timestamp: new Date().toISOString()
    });
  } finally {
    if (caseChatRun === run) caseChatRun = null;
    setChatRunning(false);
    if (statusText) statusText.textContent = "";
    if (isAgent) logAI("Agent", run.stopped ? "Stopped by the user." : "Finished.");
    if (isAgent && await releaseCaseHistory()) {
      const entry = caseHistory.entries[caseHistory.entries.length - 1];
      caseData.chatMessages.push({ role: "assistant", kind: "undo-offer", text: "The agent changed the case.", historyAt: entry.at, timestamp: new Date().toISOString() });
    }
    saveCaseState();
    renderCaseChat();
  }
};
/** Keep or dismiss a note the agent proposed for Case memory (#451) */
window.settleMemoryNote = function settleMemoryNote(id, keep) {
  const out = Testimony.setNote(caseData, id, { status: keep ? "kept" : "dismissed" });
  if (out.error) return notify(out.error, "error");
  saveCaseState();
  renderCaseChat();
  if (typeof renderTestimonyPanel === "function") renderTestimonyPanel();
};
window.setChatRunning = setChatRunning;
