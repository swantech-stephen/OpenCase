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
  },
  // The other demo cases (#1355): each matches evidence to what the other side asked for, or to a fact with no source
  pigs: {
    prompt: "Their request for production is due soon. Link what I have that answers it, and tell me which facts still have no source.",
    turns: [
      { tools: [["list_deadlines", {}], ["get_production_requests", {}]] },
      { tools: [["link_exhibits_to_request", { requestNumber: 1, exhibitIds: ["Exhibit 1"] }]] },
      { tools: [["get_timeline", {}]] },
      { text: () => demoAgentRunClosing(["Linked the feed store receipt (Exhibit 1) to their Request for Production 1, which asks for the receipts for the straw and other materials."]) }
    ]
  },
  goldilocks: {
    prompt: "They asked me to admit things about the chair. Is there a document for any of it? Cite what you find and tell me what has no source.",
    turns: [
      { tools: [["list_deadlines", {}], ["get_timeline", {}]] },
      { tools: [["cite_exhibit_in_event", { eventNumber: 8, exhibitId: "Exhibit 3", page: 1 }]] },
      { text: () => demoAgentRunClosing(["Cited the repair invoice (Exhibit 3, Pg 1) in Fact 8, their request to admit that the chair was repaired by a licensed carpenter. Read the invoice before you answer: it is the record of who did the work."]) }
    ]
  },
  jack: {
    prompt: "What do I have that answers their request for production? Link it, and tell me which facts still have no source.",
    turns: [
      { tools: [["list_deadlines", {}], ["get_production_requests", {}]] },
      { tools: [["link_exhibits_to_request", { requestNumber: 1, exhibitIds: ["Exhibit 3"] }]] },
      { tools: [["get_timeline", {}]] },
      { text: () => demoAgentRunClosing(["Linked the 1998 household inventory (Exhibit 3) to their Request for Production 1, which asks for the documents behind the claim to the goose and the harp."]) }
    ]
  },
  hansel: {
    prompt: "Link my records to their request for production, and find a source for the facts they denied.",
    turns: [
      { tools: [["list_deadlines", {}], ["get_production_requests", {}]] },
      { tools: [["link_exhibits_to_request", { requestNumber: 1, exhibitIds: ["Exhibit 3"] }]] },
      { tools: [["cite_exhibit_in_event", { eventNumber: 3, exhibitId: "Exhibit 4", page: 1 }]] },
      { text: () => demoAgentRunClosing([
        "Linked the urgent care note (Exhibit 3) to their Request for Production 1, which asks for the medical records behind the claim for medical bills.",
        "Cited the woodcutter's statement (Exhibit 4, Pg 1) in Fact 3, which they denied: he saw the shed door fastened from the outside."
      ]) }
    ]
  },
  // A records matter (#1367): no court, so the run keeps the books and the dates
  farm: {
    prompt: "What is coming due, and are my records in order for the year? Fix what you can and tell me what is left for me.",
    turns: [
      { tools: [["records_overview", {}], ["list_deadlines", {}]] },
      // Three of the four money lines sort themselves by what they say
      { tools: [["expenses", { action: "guess" }]] },
      // The pinned note says to ask about crop insurance before spring; nothing on the calendar said so
      { tools: [["renewals", () => ({ add: { title: "Ask the insurance agent about crop insurance for next season", kind: "other", due: demoDayAhead(75), every: 0, who: "Clara Hen, Example Mutual Insurance", notes: "From the note pinned after the hail: the farm policy does not cover the corn." } })]] },
      { tools: [["expenses", { action: "summary" }]] },
      { text: () => demoRecordsRunSummary() }
    ]
  }
};

/** The day `days` from today, YYYY-MM-DD: a recorded step that sets a date sets one still ahead */
window.demoDayAhead = function demoDayAhead(days) {
  return new Date(Math.floor(Date.now() / 86400000) * 86400000 + days * 86400000).toISOString().slice(0, 10);
};

/** The closing message of the records run, written from the records as the tools left them */
window.demoRecordsRunSummary = function demoRecordsRunSummary() {
  const due = DeadlineRules.list(caseData).filter(d => !d.done && d.due).sort((a, b) => String(a.due).localeCompare(String(b.due))).slice(0, 3);
  const year = Expenses.years(caseData)[0];
  const sum = year ? Expenses.yearSummary(caseData, year) : null;
  const money = Damages.money;
  const loose = (Payments.state(caseData).lines || []).filter(l => !l.category);
  const lines = [];
  lines.push("**Coming due:**");
  if (!due.length) lines.push("- Nothing with a date yet.");
  due.forEach(d => lines.push(`- ${ClerkDates.formatDate(d.due)}: ${d.title}`));
  lines.push("");
  lines.push("**What I changed:**");
  if (sum) lines.push(`- Sorted ${sum.byCategory.reduce((n, c) => n + c.count, 0)} of this year's money lines by what they say: ${sum.byCategory.map(c => `${c.category} (${money(c.total)})`).join(", ")}. They are a starting point; you or your tax preparer decide where each goes.`);
  lines.push("- Added a date to **Dates and renewals**: ask the insurance agent about crop insurance for next season. Your pinned note said to, and nothing on the calendar did.");
  lines.push("");
  lines.push("**Left for you:**");
  loose.forEach(l => lines.push(`- *${l.description}* (${money(l.amount)}) has no category. I couldn't tell from the words.`));
  lines.push("- The hail on the north field has a picture and a note, and no claim or loss record. The policy on file says it does not cover the crop.");
  lines.push("- The lease's notice date is on the calendar. If you mean to change the lease, that is the day to have a letter delivered by.");
  lines.push("");
  lines.push("Open **Records overview** to see it all in one place, or press **Undo the agent's changes** below to take them back.");
  return lines.join("\n");
};

/** A closing message for a run that linked or cited: what is due, what changed, and the facts still with no source */
window.demoAgentRunClosing = function demoAgentRunClosing(changed) {
  const next = DeadlineRules.list(caseData).filter(d => !d.done && d.due).sort((a, b) => String(a.due).localeCompare(String(b.due)))[0];
  const facts = (caseData.timeline || []).map((item, i) => ({ n: i + 1, text: String(item.event || ""), status: String(item.status || "") }));
  const bare = facts.filter(f => !/#\[/.test(f.text));
  const lines = [];
  lines.push(next ? `**Due next:** ${next.title}, on ${ClerkDates.formatDate(next.due)}.` : "**Due next:** nothing with a date yet.");
  lines.push("");
  lines.push("**What I changed:**");
  changed.forEach(line => lines.push(`- ${line}`));
  lines.push("");
  lines.push(`**Sources:** ${facts.length - bare.length} of ${facts.length} facts in the chronology cite a page of a document.`);
  if (bare.length) {
    lines.push("");
    lines.push("**Left for you** (no document for these; a witness or a paper you haven't added would be the source):");
    bare.slice(0, 5).forEach(f => lines.push(`- Fact ${f.n}${f.status ? ` (${f.status.toLowerCase()})` : ""}: ${f.text.length > 90 ? `${f.text.slice(0, 88).trim()}…` : f.text}`));
  }
  lines.push("");
  lines.push("Press **Undo the agent's changes** below to take them back.");
  return lines.join("\n");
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
      // Arguments that hold a date are worked out when the step plays, so the date is still ahead
      tool_calls: turn.tools.map(([name, args], i) => ({ id: `demo_${demoReplay.at}_${i}`, type: "function", function: { name, arguments: JSON.stringify(typeof args === "function" ? args() : args) } }))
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
