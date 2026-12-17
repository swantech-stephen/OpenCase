// Run with: npm test
// Agent replays (#595): model runs recorded with `npm run eval -- --agent --record` are replayed through the
// current agent loop (DocBrowser.browse with the bench's tools). A change that a recorded run no longer fits (a
// tool renamed, a required argument added or renamed, a different end state) fails here, naming the step.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const AgentBench = require("../modules/agent-bench");

const root = path.join(__dirname, "fixtures", "agent-replays");
const recordings = fs.existsSync(root)
  ? fs.readdirSync(root).flatMap(who => fs.readdirSync(path.join(root, who)).filter(f => f.endsWith(".json")).map(f => ({ who, file: path.join(root, who, f) })))
  : [];

test("there are recordings to replay", () => assert.ok(recordings.length >= 4));

for (const { who, file } of recordings) {
  const rec = JSON.parse(fs.readFileSync(file, "utf8"));
  test(`replay ${who} / ${rec.task}: same tools, same arguments, same end state`, async () => {
    const task = AgentBench.TASKS.find(t => t.id === rec.task);
    assert.ok(task, `${rec.task} is no longer a bench task: remove ${path.relative(process.cwd(), file)} or record again`);
    const replay = AgentBench.replayCall(rec.replies);
    const outcome = await AgentBench.runTask(task, replay.call, { nativeTools: rec.nativeTools !== false });
    assert.deepEqual(replay.problems, [], `${who} / ${rec.task} no longer fits the loop`);
    const s = AgentBench.score(task, outcome);
    assert.equal(s.score, rec.score, `${who} / ${rec.task} scored ${s.score}/${s.total} on replay, ${rec.score}/${rec.total} when recorded: ${s.misses.join("; ")}`);
  });
}

test("a renamed required argument makes a replay fail with the step and what's missing", async () => {
  const rec = JSON.parse(fs.readFileSync(path.join(root, "scripted", "agent-dated-events.json"), "utf8"));
  const tool = AgentBench.TOOLS.add_timeline_event.function.parameters;
  const saved = { required: tool.required, props: tool.properties };
  tool.properties = { ...saved.props, when: saved.props.date };
  tool.required = ["when", "event"];
  try {
    const replay = AgentBench.replayCall(rec.replies);
    await AgentBench.runTask(AgentBench.TASKS.find(t => t.id === "agent-dated-events"), replay.call);
    assert.match(replay.problems[0], /^step 2: add_timeline_event needs "when", the recording has date, event, source$/);
  } finally {
    tool.required = saved.required;
    tool.properties = saved.props;
  }
});

test("a tool that is no longer offered is named", async () => {
  const replay = AgentBench.replayCall([{ content: null, tool_calls: [{ id: "a", type: "function", function: { name: "old_tool", arguments: "{}" } }] }]);
  await replay.call([], [{ type: "function", function: { name: "finish", parameters: {} } }]);
  assert.match(replay.problems[0], /step 1: old_tool isn't offered any more \(offered: finish\)/);
});
