// Function Module: playDemoAgentRun
// The demo has no AI model, so a visitor could not see the agent work. This plays a recorded run on the featured
// demo case: the model's side (which tools it asked for, and what it said at the end) was written down ahead of
// time; everything else is the real thing. The chat's own loop runs, the tools are the app's tools and change
// this case, and each step shows as it happens. The thread says it is a recording. The demo keeps no History, so
// the run keeps the case as it was (in memory only) and the thread's Undo button puts that back (#1356). streamChatOnce (case-chat.js) asks demoReplayNext() for the model's next message while one plays.

/** The recorded runs, by demo case. `turns` is the model's side: tool calls, then the closing message. */
window.DEMO_AGENT_RUNS = {
  piper: {
    prompt: "What is due next, and where is my proof thin? Fix what you can and tell me what is left for me.",
    turns: [
      { tools: [["list_deadlines", {}], ["get_case_board", {}]] },
      // The log shows the work was over before the market opened: the suggestion already on the board
      { tools: [["review_board_suggestions", { decision: "accept", links: [{ from: "Exhibit 2", to: "Fact 7" }] }]] },
      // Count 2's last element had nothing proving it; the invoice states the price
      { tools: [["link_board_items", { confirmed: true, links: [{ from: "Exhibit 3, Pg 1", to: "Count 2 element 3", type: "proves", note: "The invoice states the flat price for the work." }] }]] },
      { tools: [["get_case_board", {}]] },
      { text: () => demoAgentRunSummary() }
    ]
  }
};

/** The closing message, written from the case as the tools left it, so its dates and counts are this case's */
window.demoAgentRunSummary = function demoAgentRunSummary() {
  const next = DeadlineRules.list(caseData).filter(d => !d.done && d.due).sort((a, b) => String(a.due).localeCompare(String(b.due)))[0];
  const elements = CaseBoard.proofChart(caseData).flatMap(count => count.elements.map(e => ({ ...e, count: count.label })));
  const disputed = elements.filter(e => e.status === "disputed");
  const bare = elements.filter(e => e.status === "none");
  const lines = [];
  lines.push(next ? `**Due next:** ${next.title}, on ${ClerkDates.formatDate(next.due)}.` : "**Due next:** nothing with a date yet.");
  lines.push("");
  lines.push("**What I changed** (the case board):");
  lines.push("- Accepted the suggested link: your job log (Exhibit 2) contradicts their claim that you played during market hours (Fact 7). The log has the work finished at 11:40 a.m.");
  lines.push("- Linked the invoice (Exhibit 3, Pg 1) to *What the work was reasonably worth*, which had nothing proving it.");
  lines.push("");
  lines.push(`**Where the proof stands:** ${elements.length} elements across your claims; ${bare.length ? `${bare.length} with no proof yet` : "every one now has something proving it"}${disputed.length ? `, ${disputed.length} disputed` : ""}.`);
  if (disputed.length) {
    lines.push("");
    lines.push("**Left for you:**");
    disputed.forEach(e => {
      const why = e.against && e.against[0] ? `they say otherwise (${String(e.against[0]).split(/ \(|:/)[0]})` : "a fact it rests on is denied in their answer";
      lines.push(`- ${e.count}, *${e.text}*: ${why}. A document or a witness who was there would answer it.`);
    });
  }
  lines.push("");
  lines.push("Open the **Case board** to see the links, or press **Undo the agent's changes** below to take them back.");
  return lines.join("\n");
};

/** Whether this demo case has a recorded run to play */
window.demoAgentRunFor = function demoAgentRunFor(key) {
  return Object.prototype.hasOwnProperty.call(DEMO_AGENT_RUNS, key) ? DEMO_AGENT_RUNS[key] : null;
};

/**
 * The model's next message in the run being played: tool calls as a model sends them, or the closing text shown
 * a few words at a time. When the recording is over (or the visitor types their own message) it says there is no
 * model in the demo, instead of an error.
 */
window.demoReplayNext = async function demoReplayNext(onToken, signal) {
  const wait = ms => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, demoReplay.fast ? 0 : ms);
    if (signal) signal.addEventListener("abort", () => { clearTimeout(t); reject(AiRetry.stopped()); }, { once: true });
  });
  const turn = demoReplay.turns[demoReplay.at];
  demoReplay.at += 1;
  if (!turn) {
    const text = "This is the demo, so there is no AI model to answer that. With SuperSuit on your own computer, the chat works with a local model (LM Studio) or your own OpenAI, Anthropic or Gemini key.";
    if (onToken) onToken(text);
    return { role: "assistant", content: text };
  }
  await wait(900);
  if (turn.tools) {
    return {
      role: "assistant", content: null,
      tool_calls: turn.tools.map(([name, args], i) => ({ id: `demo_${demoReplay.at}_${i}`, type: "function", function: { name, arguments: JSON.stringify(args) } }))
    };
  }
  const text = typeof turn.text === "function" ? turn.text() : String(turn.text || "");
  // Shown as it would arrive from a model: a few words at a time
  const words = text.split(/(?<=\s)/);
  for (let i = 0; i < words.length; i += 4) {
    if (onToken) onToken(words.slice(0, i + 4).join(""));
    await wait(35);
  }
  return { role: "assistant", content: text };
};

/** Plays the recorded run for the open demo case in the chat, in Agent mode */
window.playDemoAgentRun = async function playDemoAgentRun({ fast = false } = {}) {
  const key = document.getElementById("demoCasePick")?.value || DemoCases.FEATURED;
  const recorded = demoAgentRunFor(key);
  if (!recorded || caseChatRun) return false;
  // Start from the case as the demo opens it, so the recording's steps find what they expect
  if (demoReplay) await switchDemoCase(key);   // (loading the case clears the earlier run)
  demoReplay = { key, turns: recorded.turns, at: 0, fast, before: JSON.parse(JSON.stringify(caseData)), undoAt: 0 };
  document.body.classList.add("demo-agent-played");
  chatWidgetState.open = true;
  chatWidgetState.expanded = true;   // room to read the steps and the closing message
  setChatMode("agent");
  caseData.chatMessages = [{
    role: "assistant", timestamp: new Date().toISOString(),
    text: "**A recorded run.** The demo has no AI model, so the model's part here (which tools to use, and its closing message) was recorded. The tools are the real ones: they change this case as you watch."
  }];
  updateChatWidgetVisibility();
  renderCaseChat();
  const input = document.getElementById("chatInput");
  if (input) input.value = recorded.prompt;
  window.chatQuickPrompt = recorded.prompt;   // a prepared prompt: not the visitor's own statement, and not planned first
  await handleCaseChatSubmit();
  // The same offer a real run ends with; undoAgentRun (case-history-browser.js) hands it to undoDemoAgentRun
  demoReplay.undoAt = Date.now();
  caseData.chatMessages.push({ role: "assistant", kind: "undo-offer", text: "The agent changed the case.", historyAt: demoReplay.undoAt, timestamp: new Date().toISOString() });
  renderCaseChat();
  // End on the closing message's first line, with the Undo offer under it
  // (when both don't fit; otherwise the thread is already at its end, showing both)
  const box = document.getElementById("chatMessages");
  const closing = [...document.querySelectorAll("#chatMessages .chat-msg-assistant")].pop();
  if (box && closing && box.scrollHeight - closing.offsetTop > box.clientHeight) closing.scrollIntoView({ block: "start" });
  return true;
};

/** Undo the agent's changes, for the recorded run: the case goes back to how it was before the run; the thread stays */
window.undoDemoAgentRun = function undoDemoAgentRun() {
  if (!demoReplay || !demoReplay.before || caseChatRun) return false;
  const thread = (caseData.chatMessages || []).filter(m => m.kind !== "undo-offer");
  caseData = demoReplay.before;
  demoReplay.before = null;
  caseData.chatMessages = [...thread, { role: "assistant", text: "Undone. The case is as it was before the run.", timestamp: new Date().toISOString() }];
  normalizeCaseData();
  renderAll();
  renderCaseChat();
  const board = document.getElementById("caseBoard");
  if (board && !board.hidden) renderCaseBoard();
  notify("Undid the agent's changes.", "success");
  return true;
};
