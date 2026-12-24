// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const ChatAgent = require("../modules/chat-agent");

const READ_ONLY = [{ type: "function", function: { name: "get_exhibit" } }];
const exhibits = [{ id: "Exhibit 1" }, { id: "Exhibit 2" }, { id: "Exhibit 3" }];

test("unknown or missing modes fall back to chat", () => {
  assert.equal(ChatAgent.normalizeMode("agent"), "agent");
  assert.equal(ChatAgent.normalizeMode("chat"), "chat");
  assert.equal(ChatAgent.normalizeMode(undefined), "chat");
  assert.equal(ChatAgent.normalizeMode("AGENT"), "chat");
});

test("only Agent mode gets the action tools, on top of the read-only ones", () => {
  assert.deepEqual(ChatAgent.toolsFor("chat", READ_ONLY).map(t => t.function.name), ["get_exhibit"]);
  const actions = ["record_contradictions", "reanalyze_exhibit", "add_timeline_event", "cite_exhibit_in_event", "tag_document", "link_exhibits_to_request", "write_production_response", "set_bates_numbering", "download_production", "withhold_exhibit", "download_privilege_log", "set_confidentiality", "add_claim_elements", "link_board_items", "review_board_suggestions", "remove_board_link", "add_to_board", "add_board_note", "edit_claim_element", "arrange_board", "add_discovery_request", "propose_people", "read_scanned_pages", "mark_transcript", "quote_deposition", "draft_deposition_outline", "propose_damages", "ingest_discovery_document", "suggest_responses", "suggest_exhibits_for_request", "review_production_suggestions", "run_subagents"];
  assert.deepEqual(ChatAgent.toolsFor("agent", READ_ONLY).map(t => t.function.name), ["get_exhibit", ...actions]);
  assert.deepEqual(ChatAgent.toolsFor("agent", undefined).map(t => t.function.name), actions);
  for (const name of actions) assert.equal(ChatAgent.isActionTool(name), true, name);
  assert.equal(ChatAgent.isActionTool("get_exhibit"), false);
  // A subagent gets the same tools but can't start subagents of its own
  assert.deepEqual(ChatAgent.toolsFor("agent", READ_ONLY, { subagent: true }).map(t => t.function.name), ["get_exhibit", ...actions.filter(a => a !== "run_subagents")]);
  // The read-only list given in is not changed
  assert.equal(READ_ONLY.length, 1);
});

test("an exhibit is found by id or number, written the ways a model writes it", () => {
  for (const ref of ["Exhibit 2", "exhibit 2", "2", " 2 ", "Ex. 2", "ex 2", "#2", 2]) {
    assert.equal(ChatAgent.findExhibitIndex(exhibits, ref), 1, String(ref));
  }
  assert.equal(ChatAgent.findExhibitIndex(exhibits, "Exhibit 4"), -1);
  assert.equal(ChatAgent.findExhibitIndex(exhibits, "0"), -1);
  assert.equal(ChatAgent.findExhibitIndex(exhibits, ""), -1);
  assert.equal(ChatAgent.findExhibitIndex(exhibits, "Discovery 2"), -1);
  assert.equal(ChatAgent.findExhibitIndex([], "1"), -1);
  // An id wins over a position
  assert.equal(ChatAgent.findExhibitIndex([{ id: "Exhibit 1" }, { id: "3" }], "3"), 1);
});

test("pages are valid, unique, sorted and capped; none asked means the first pages", () => {
  assert.deepEqual(ChatAgent.pickPages([3, 1, 3, 9, 0, "2"], 5), [1, 2, 3]);
  assert.deepEqual(ChatAgent.pickPages(undefined, 2), [1, 2]);
  assert.deepEqual(ChatAgent.pickPages([], 10), [1, 2, 3, 4]);
  assert.deepEqual(ChatAgent.pickPages([99], 3), [1, 2, 3]);
  assert.deepEqual(ChatAgent.pickPages(2, 3), [2]);
  assert.deepEqual(ChatAgent.pickPages([1, 2, 3, 4, 5, 6], 6).length, ChatAgent.MAX_PAGES_PER_ACTION);
  assert.deepEqual(ChatAgent.pickPages([1], 0), []);
});

test("tool arguments parse from a string or object, and bad JSON gives no arguments", () => {
  assert.deepEqual(ChatAgent.parseArgs('{"exhibitId":"1"}'), { exhibitId: "1" });
  assert.deepEqual(ChatAgent.parseArgs({ exhibitId: "1" }), { exhibitId: "1" });
  assert.deepEqual(ChatAgent.parseArgs("{oops"), {});
  assert.deepEqual(ChatAgent.parseArgs(""), {});
  assert.deepEqual(ChatAgent.parseArgs("null"), {});
});

test("a run limits actions in total and per exhibit, and refuses after Stop or in Chat mode", () => {
  const run = ChatAgent.createRun("agent");
  assert.equal(ChatAgent.claimAction(run, "Exhibit 1"), null);
  assert.equal(ChatAgent.claimAction(run, "Exhibit 1"), null);
  assert.match(ChatAgent.claimAction(run, "Exhibit 1"), /already re-analyzed 2 times/);
  // A refused action is not counted
  assert.equal(run.actions, 2);
  for (let i = 2; i < ChatAgent.MAX_ACTIONS_PER_RUN; i++) assert.equal(ChatAgent.claimAction(run, `Exhibit ${i}`), null);
  assert.match(ChatAgent.claimAction(run, "Exhibit 9"), /most allowed/);

  const stopped = ChatAgent.createRun("agent");
  stopped.stopped = true;
  assert.match(ChatAgent.claimAction(stopped, "Exhibit 1"), /stopped/);

  assert.match(ChatAgent.claimAction(ChatAgent.createRun("chat"), "Exhibit 1"), /Agent mode/);
  assert.equal(ChatAgent.createRun("nonsense").mode, "chat");
});

test("each step reads as one plain line", () => {
  assert.equal(ChatAgent.stepText("Exhibit 2", [1], ""), "Re-analyzed Exhibit 2 (page 1)");
  assert.equal(ChatAgent.stepText("Exhibit 2", [1, 2, 3], "When was it paid?"), "Re-analyzed Exhibit 2 (pages 1–3) — “When was it paid?”");
  assert.equal(ChatAgent.stepText("Exhibit 2", [1, 3], ""), "Re-analyzed Exhibit 2 (pages 1, 3)");
  assert.equal(ChatAgent.stepText("Exhibit 2", [1], "", "failed"), "Couldn't re-analyze Exhibit 2 (page 1).");
});

test("the agent's instructions state the same limits the run enforces", () => {
  assert.match(ChatAgent.SYSTEM_ADDENDUM, new RegExp(`re-analyze at most ${ChatAgent.MAX_ACTIONS_PER_RUN} times`));
  assert.match(ChatAgent.SYSTEM_ADDENDUM, new RegExp(`one exhibit at most ${ChatAgent.MAX_REANALYSES_PER_EXHIBIT} times`));
  assert.match(ChatAgent.SYSTEM_ADDENDUM, new RegExp(`at most ${ChatAgent.MAX_EDITS_PER_RUN} other changes`));
  // Every action tool is named in the instructions
  for (const tool of ChatAgent.ACTION_TOOLS) assert.ok(ChatAgent.SYSTEM_ADDENDUM.includes(tool.function.name), tool.function.name);
  assert.ok(ChatAgent.MAX_TURNS.agent > ChatAgent.MAX_TURNS.chat);
});

test("edits have their own budget, separate from re-analysis", () => {
  const run = ChatAgent.createRun("agent");
  for (let i = 0; i < ChatAgent.MAX_EDITS_PER_RUN; i++) assert.equal(ChatAgent.claimEdit(run), null);
  assert.match(ChatAgent.claimEdit(run), /most allowed/);
  assert.equal(ChatAgent.claimAction(run, "Exhibit 1"), null, "re-analysis still allowed");
  const stopped = ChatAgent.createRun("agent");
  stopped.stopped = true;
  assert.match(ChatAgent.claimEdit(stopped), /stopped/);
  assert.match(ChatAgent.claimEdit(ChatAgent.createRun("chat")), /Agent mode/);
});

test("citations use the app's tag format and are not added twice, however they were spelled", () => {
  assert.equal(ChatAgent.citationTag("Exhibit 2", 3), "#[Exhibit 2, Pg 3]");
  assert.equal(ChatAgent.citationTag("Exhibit 2"), "#[Exhibit 2]");
  assert.equal(ChatAgent.citationTag("Exhibit 2", 0), "#[Exhibit 2]");
  const text = "Defendant paid. #[exhibit 2, page 3]";
  assert.equal(ChatAgent.withCitations(text, ["#[Exhibit 2, Pg 3]", "#[Exhibit 4]", "#[Exhibit 4]"]), "Defendant paid. #[exhibit 2, page 3] #[Exhibit 4]");
  assert.equal(ChatAgent.withCitations("", ["#[Exhibit 1]"]), "#[Exhibit 1]");
});

test("an event already in the chronology is found, ignoring case, punctuation and citations", () => {
  const timeline = [
    { date: "Mar 3, 2026", event: "Plaintiff and Defendant signed the Agreement. #[Exhibit 1, Pg 1]" },
    { date: "", event: "Defendant stopped answering calls." },
    "A plain string event from an old case"
  ];
  assert.equal(ChatAgent.findSimilarEvent(timeline, "Mar 3, 2026", "plaintiff and defendant signed the agreement"), 0);
  assert.equal(ChatAgent.findSimilarEvent(timeline, "Apr 9, 2026", "Plaintiff and Defendant signed the Agreement."), -1, "another date is another event");
  assert.equal(ChatAgent.findSimilarEvent(timeline, "May 1, 2026", "Defendant stopped answering calls"), 1, "an undated event matches any date");
  assert.equal(ChatAgent.findSimilarEvent(timeline, "", "a plain string event from an old case."), 2);
  assert.equal(ChatAgent.findSimilarEvent(timeline, "", "Defendant paid the invoice."), -1);
  assert.equal(ChatAgent.findSimilarEvent(timeline, "", ""), -1);
});

test("event text is one line and capped", () => {
  assert.equal(ChatAgent.cleanEventText("  Paid\n\n by   check. "), "Paid by check.");
  const long = ChatAgent.cleanEventText("x".repeat(ChatAgent.MAX_EVENT_LENGTH + 50));
  assert.equal(long.length, ChatAgent.MAX_EVENT_LENGTH);
  assert.ok(long.endsWith("…"));
});

test("running out of changes marks the run and tells the model to hand over with \"continue\" (#117)", () => {
  const run = ChatAgent.createRun("agent");
  for (let i = 0; i < ChatAgent.MAX_EDITS_PER_RUN; i++) ChatAgent.claimEdit(run);
  assert.ok(ChatAgent.MAX_EDITS_PER_RUN >= 100);
  assert.match(ChatAgent.claimEdit(run), /say "continue"/);
  assert.equal(run.budgetHit, true);
  assert.match(ChatAgent.SYSTEM_ADDENDUM, /continue/);
});

test("the agent's limits come from AI settings; 0 lifts a limit", () => {
  assert.deepEqual(ChatAgent.normalizeLimits(null), ChatAgent.DEFAULT_LIMITS);
  assert.deepEqual(ChatAgent.normalizeLimits({ steps: 0, edits: "250", reanalyses: "x", parallel: 0 }),
    { ...ChatAgent.DEFAULT_LIMITS, steps: Infinity, edits: 250, parallel: Infinity });

  const run = ChatAgent.createRun("agent", { edits: 0, reanalyses: 0, steps: 0 });
  assert.equal(run.maxTurns, Infinity);
  for (let i = 0; i < 1000; i++) assert.equal(ChatAgent.claimEdit(run), null);
  for (let i = 0; i < 50; i++) assert.equal(ChatAgent.claimAction(run, `Exhibit ${i}`), null);
  // One exhibit is still re-read at most twice, so the agent can't loop on it
  ChatAgent.claimAction(run, "Exhibit 0");
  assert.match(ChatAgent.claimAction(run, "Exhibit 0"), /already re-analyzed/);

  const small = ChatAgent.createRun("agent", { edits: 2 });
  ChatAgent.claimEdit(small); ChatAgent.claimEdit(small);
  assert.match(ChatAgent.claimEdit(small), /already made 2 changes/);
  assert.equal(ChatAgent.createRun("chat", { steps: 0 }).maxTurns, ChatAgent.MAX_TURNS.chat);

  assert.match(ChatAgent.systemAddendum({ edits: 0, reanalyses: 0 }), /re-analyze as often as you need .* make as many other changes as the task needs/);
  assert.match(ChatAgent.systemAddendum({ edits: 250 }), /make at most 250 other changes/);
});

test("run_subagents tasks are cleaned and capped, and each subagent is told its one task", () => {
  assert.match(ChatAgent.subagentTasks({}).error, /Give tasks/);
  assert.deepEqual(ChatAgent.subagentTasks({ tasks: [{ title: " RFP 1 ", instructions: " Match RFP 1 " }, { instructions: "Check Exhibit 2" }, { title: "empty" }] }).tasks,
    [{ title: "RFP 1", instructions: "Match RFP 1" }, { title: "Task 2", instructions: "Check Exhibit 2" }]);
  const many = Array.from({ length: ChatAgent.MAX_SUBAGENT_TASKS + 1 }, (_, i) => ({ title: `T${i}`, instructions: "x" }));
  assert.match(ChatAgent.subagentTasks({ tasks: many }).error, /At most 10 tasks/);
  assert.equal(ChatAgent.subagentTasks({ tasks: many }, { subagents: 0 }).tasks.length, many.length, "unlimited in AI settings");
  assert.match(ChatAgent.subagentTasks({ tasks: many.slice(0, 3) }, { subagents: 2 }).error, /At most 2 tasks/);
  assert.match(ChatAgent.systemAddendum({ subagents: 4 }), /at most 4 per call/);
  const text = ChatAgent.subagentAddendum({ title: "Match RFP 3" }, 2, 10);
  assert.match(text, /subagent 3 of 10/);
  assert.match(text, /"Match RFP 3"/);
  assert.match(ChatAgent.SYSTEM_ADDENDUM, /run_subagents with one task per item/);
});

test("registered tools join the agent's tools, and a subagent task can be narrowed to the tools it needs", () => {
  const A = require("../modules/chat-agent");
  const extra = [{ type: "function", function: { name: "find_responses", description: "x", parameters: {} } }];
  const read = [{ type: "function", function: { name: "get_timeline", description: "x", parameters: {} } }];
  const names = tools => tools.map(t => t.function.name);
  assert.ok(names(A.toolsFor("agent", read, { extraActions: extra })).includes("find_responses"));
  assert.deepEqual(names(A.toolsFor("chat", read, { extraActions: extra })), ["get_timeline"]);
  assert.deepEqual(names(A.toolsFor("agent", read, { subagent: true, extraActions: extra, only: ["find_responses", "add_timeline_event"] })), ["get_timeline", "add_timeline_event", "find_responses"]);
  assert.ok(!names(A.toolsFor("agent", read, { subagent: true })).includes(A.SUBAGENT_TOOL));

  const { tasks } = A.subagentTasks({ tasks: [{ title: "RFA 3", instructions: "Find it.", tools: ["find_responses", "find_responses", ""] }, { title: "Other", instructions: "Read." }] });
  assert.deepEqual(tasks[0].tools, ["find_responses"]);
  assert.equal(tasks[1].tools, undefined);
  assert.match(A.subagentAddendum(tasks[0], 0, 2), /action tools for it: find_responses/);
  assert.match(A.systemAddendum(A.DEFAULT_LIMITS, ["- find_responses: Use it."]), /More tools:\n- find_responses: Use it\./);
});

test("replies are told to stay short, and next steps are buttons", () => {
  const style = ChatAgent.REPLY_STYLE.join(" ");
  assert.match(style, /one or two short paragraphs/);
  assert.match(style, /suggest_next/);
  assert.match(ChatAgent.SYSTEM_ADDENDUM, /Finish in a sentence or two/);
  assert.doesNotMatch(ChatAgent.SYSTEM_ADDENDUM, /short summary of what you did and what the user should do next/);

  assert.deepEqual(ChatAgent.cleanSuggestions([
    { label: " Draft the  response ", prompt: "Draft a response to RFP 3." },
    { label: "draft the response", prompt: "again" },
    { label: "", prompt: "" },
    "Check the dates",
    { title: "Add it", message: "Add the payment to Money." },
    { label: "Five", prompt: "5" }, { label: "Six", prompt: "6" }
  ]), [
    { label: "Draft the response", prompt: "Draft a response to RFP 3." },
    { label: "Check the dates", prompt: "Check the dates" },
    { label: "Add it", prompt: "Add the payment to Money." },
    { label: "Five", prompt: "5" }
  ]);
  assert.deepEqual(ChatAgent.cleanSuggestions(null), []);
  assert.equal(ChatAgent.cleanSuggestions([{ label: "x".repeat(80), prompt: "p" }])[0].label.length, 48);
});
