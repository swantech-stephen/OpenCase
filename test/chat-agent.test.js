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
  assert.deepEqual(ChatAgent.toolsFor("agent", READ_ONLY).map(t => t.function.name), ["get_exhibit", "reanalyze_exhibit"]);
  assert.deepEqual(ChatAgent.toolsFor("agent", undefined).map(t => t.function.name), ["reanalyze_exhibit"]);
  assert.equal(ChatAgent.isActionTool("reanalyze_exhibit"), true);
  assert.equal(ChatAgent.isActionTool("get_exhibit"), false);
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
  assert.match(ChatAgent.SYSTEM_ADDENDUM, new RegExp(`at most ${ChatAgent.MAX_ACTIONS_PER_RUN} actions`));
  assert.match(ChatAgent.SYSTEM_ADDENDUM, new RegExp(`at most ${ChatAgent.MAX_REANALYSES_PER_EXHIBIT} times`));
  assert.ok(ChatAgent.MAX_TURNS.agent > ChatAgent.MAX_TURNS.chat);
});
