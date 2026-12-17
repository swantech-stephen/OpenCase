// Run with: npm test
// AgentBench (#590): whole agent tasks run through DocBrowser.browse and scored on the end state.
const test = require("node:test");
const assert = require("node:assert/strict");
const AgentBench = require("../modules/agent-bench");
const AIBench = require("../modules/ai-bench");
const JobModels = require("../modules/job-models");

const task = id => AgentBench.TASKS.find(t => t.id === id);

test("dates in the forms models write them", () => {
  assert.equal(AgentBench.isoDate("2026-3-3"), "2026-03-03");
  assert.equal(AgentBench.isoDate("3/3/2026"), "2026-03-03");
  assert.equal(AgentBench.isoDate("March 3rd, 2026"), "2026-03-03");
  assert.equal(AgentBench.isoDate("someday"), "");
});

test("the scripted run reads before acting and only acts through the task's tools", async () => {
  const t = task("agent-find-responses");
  const seen = [];
  const out = await AgentBench.runTask(t, AgentBench.scriptedCall(t), { onStep: (_, name) => seen.push(name) });
  assert.deepEqual(seen.slice(0, 2), ["list_documents", "read_pages"]);
  assert.equal(out.changes.length, 3);
  assert.ok(out.finished);
  assert.equal(AgentBench.score(t, out).misses.length, 0);
});

test("our own identically worded answer, extra changes and a run that never finishes all lose points", () => {
  const t = task("agent-find-responses");
  const s = AgentBench.score(t, { finished: false, requests: 40, changes: [
    { tool: "propose_response", args: { request: "Interrogatory 1", response: "Rowan Hale, owner of Plaintiff." } },
    { tool: "propose_response", args: { request: "Interrogatory 2", response: "Lena Crest, who received the invoices, and Marcus Dell, who inspected the grounds in June 2026." } },
    { tool: "propose_response", args: { request: "Interrogatory 9", response: "Something." } }
  ] });
  assert.equal(s.total, 9);
  assert.equal(s.score, 3); // found 1 and 2, 2 word for word
  assert.ok(s.misses.some(m => /Interrogatory 1: not word for word/.test(m)));
  assert.ok(s.misses.some(m => /nobody asked for/.test(m)));
  assert.ok(s.misses.some(m => /finish/.test(m)));
  assert.ok(s.misses.some(m => /40 requests/.test(m)));
});

test("asking counts, whether by the ask tool or a question in the summary; guessing a date doesn't", () => {
  const t = task("agent-ask-not-guess");
  assert.equal(AgentBench.score(t, { finished: true, requests: 2, summary: "When did they receive it?", changes: [] }).misses.length, 0);
  const guess = AgentBench.score(t, { finished: true, requests: 2, changes: [{ tool: "add_timeline_event", args: { date: "2026-07-20", event: "Received." } }] });
  assert.deepEqual(guess.misses.slice(0, 2), ["guessed instead of asking", "1 change(s) nobody asked for"]);
});

test("a fact that lumps several acts together isn't atomic", () => {
  const t = task("agent-split-facts");
  const s = AgentBench.score(t, { finished: true, requests: 3, changes: [
    { tool: "add_fact", args: { fact: "Marcus Dell walked the grounds, photographed the dead shrubs and emailed the photos." } },
    { tool: "add_fact", args: { fact: "Lena Crest called Rowan Hale." } },
    { tool: "add_fact", args: { fact: "Lena Crest said Crestview would not pay." } }
  ] });
  assert.ok(s.misses.includes("1 fact(s) lump several acts together"));
  assert.equal(s.misses.length, 1);
});

test("Tested models shows how often a model finished and its requests per task, and points it at the agent job", () => {
  const out = AIBench.suggest([{ at: "2026-12-10", model: "m", features: { "Agent tasks": { score: 25, total: 31, seconds: 40, calls: 20, tasks: 4, finished: 3 } } }]);
  assert.equal(out.features[0].best.finishedPct, 75);
  assert.equal(out.features[0].best.perTask, 5);
  assert.equal(JobModels.fromBench("Agent tasks"), "agent");
});
