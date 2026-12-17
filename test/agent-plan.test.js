const test = require("node:test");
const assert = require("node:assert");
const AgentPlan = require("../modules/agent-plan");
const ChatAgent = require("../modules/chat-agent");

test("big jobs are planned first, small ones are not", () => {
  assert.ok(AgentPlan.isLarge("check every response against the filings"));
  assert.ok(AgentPlan.isLarge("build the people list from all 300 pages"));
  assert.ok(AgentPlan.isLarge("go through the whole production"));
  assert.ok(!AgentPlan.isLarge("what is the date of Exhibit 2?"));
  assert.ok(!AgentPlan.isLarge("add a fact that the payment was late"));
  assert.ok(!AgentPlan.isLarge("Read every page of the long letter"));
});

test("clean keeps known tools, matches documents to labels and drops empty steps", () => {
  const raw = JSON.stringify({ steps: [
    { title: "Answers 1-20", instructions: "Find the answers to interrogatories 1-20.", tools: ["propose_responses", "delete_everything", "run_subagents"], documents: ["discovery 2", "Exhibit 9"] },
    { title: "", instructions: "  ", tools: [], documents: [] },
    { title: "", instructions: "Sum up what is missing.", tools: [], documents: [] }
  ] });
  const out = AgentPlan.clean(raw, { known: ["propose_responses", "run_subagents"], documents: [{ label: "Discovery 2" }, { label: "Answer" }] });
  assert.equal(out.steps.length, 2);
  assert.deepEqual(out.steps[0].tools, ["propose_responses"]);
  assert.deepEqual(out.steps[0].unknownTools, ["delete_everything"]);
  assert.deepEqual(out.steps[0].documents, ["Discovery 2"]);
  assert.equal(out.steps[1].title, "Step 2");
  assert.equal(out.steps[1].state, "waiting");
  assert.ok(AgentPlan.clean("not json at all", {}).error);
  assert.ok(AgentPlan.clean({ steps: [] }, {}).error);
});

test("move, remove, estimate and the notes passed to later steps", () => {
  const steps = [{ id: "a", title: "A", instructions: "x", tools: [], documents: ["D1"], state: "done", summary: "Found 3 answers." },
    { id: "b", title: "B", instructions: "y", tools: ["t"], documents: [], state: "waiting" },
    { id: "c", title: "C", instructions: "z", tools: [], documents: [], state: "waiting" }];
  assert.deepEqual(AgentPlan.move(steps, 2, -1).map(s => s.id), ["a", "c", "b"]);
  assert.deepEqual(AgentPlan.move(steps, 0, -1).map(s => s.id), ["a", "b", "c"]);
  assert.deepEqual(AgentPlan.remove(steps, 1).map(s => s.id), ["a", "c"]);
  const est = AgentPlan.estimate(steps, { local: true });
  assert.equal(est.requests, 3 + 4 + 2);
  assert.match(est.text, /3 steps, about 9 AI requests/);
  assert.match(AgentPlan.priorNotes(steps, 2), /A: Found 3 answers\./);
  assert.equal(AgentPlan.priorNotes(steps, 0), "");
  const task = AgentPlan.task(steps[0], "\n\nnotes");
  assert.match(task.instructions, /Read these documents: D1\.\n\nnotes$/);
});

test("a saved plan replays as run_plan_step calls", () => {
  const out = AgentPlan.toRoutineSteps([{ title: "A", instructions: "do a", tools: ["x"], documents: [] }, { title: "B", instructions: " ", tools: [] }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].tool, "run_plan_step");
  assert.deepEqual(out[0].args, { title: "A", instructions: "do a", tools: ["x"], documents: [] });
});

test("a plan step gets exactly the action tools it names, and none when it names none", () => {
  const tool = name => ({ type: "function", function: { name, description: name, parameters: { type: "object", properties: {} } } });
  const read = [tool("get_exhibit")];
  const extra = [tool("propose_responses"), tool("add_fact")];
  const names = opts => ChatAgent.toolsFor("agent", read, { subagent: true, extraActions: extra, ...opts }).map(t => t.function.name);
  const one = names({ only: ["propose_responses"], exact: true });
  assert.ok(one.includes("propose_responses") && !one.includes("add_fact") && one.includes("get_exhibit"));
  const none = names({ only: [], exact: true });
  assert.ok(!none.includes("propose_responses") && !none.includes("add_fact") && none.includes("get_exhibit"));
  assert.ok(names({ only: [] }).includes("add_fact"), "without exact, no names still means every tool");
  const parsed = ChatAgent.subagentTasks({ tasks: [{ title: "t", instructions: "i", exact: true }] }, {});
  assert.equal(parsed.tasks[0].exact, true);
});
