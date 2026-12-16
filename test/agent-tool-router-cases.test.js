// Tool router test set (#567): plain requests and the tools each must be offered, run against every real tool and
// skill, so a new feature whose words overlap can't quietly take an older request's tools away.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/agent-tool-router");
const Skills = require("../modules/agent-skills");
const cases = require("./fixtures/router-cases.json");
const tools = require("./helpers-real-tools").load();

test("the real tool list is loaded", () => {
  assert.ok(tools.length > 100, `only ${tools.length} tools`);
  R.CORE.forEach(n => assert.ok(tools.some(t => t.function.name === n), `core tool ${n} missing`));
});

test("every case names tools that exist", () => {
  const names = new Set(tools.map(t => t.function.name));
  assert.deepEqual(cases.flatMap(c => c.tools).filter(n => !names.has(n)), []);
});

test("every skill has a case", () => {
  const covered = new Set(cases.flatMap(c => c.tools));
  const missing = Skills.list().filter(s => !s.tools.some(t => covered.has(t)) && !s.tools.includes("run_playbook") && !s.tools.includes("run_subagents"));
  assert.deepEqual(missing.map(s => s.id), []);
});

test("each request is offered the tools it needs at the default limit", () => {
  const misses = cases.map(c => {
    const got = R.pick({ text: c.text, tools, skills: Skills.list(), max: R.DEFAULT_MAX }).names;
    const lost = c.tools.filter(n => !got.includes(n));
    return lost.length ? `"${c.text}" lacks ${lost.join(", ")}` : null;
  }).filter(Boolean);
  assert.deepEqual(misses, []);
});
