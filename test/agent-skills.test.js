// The agent skills list (chat): every action tool is shown off by some skill, and fill-in prompts are marked
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../modules/agent-skills");
const ChatAgent = require("../modules/chat-agent");

// Tools other modules register (agent-tool-*.js) are browser code, so their names are read from the files
const fs = require("node:fs");
const path = require("node:path");
const dir = path.join(__dirname, "..", "modules");
const registered = fs.readdirSync(dir).filter(f => /^agent-tool-(?!registry).*\.js$/.test(f))
  .flatMap(f => [...fs.readFileSync(path.join(dir, f), "utf8").matchAll(/\bname: "([a-z0-9_]+)"/g)].map(m => m[1]));

test("every agent action tool has a skill, and every skill names real tools", () => {
  const actions = [...ChatAgent.ACTION_TOOLS.map(t => t.function.name), ...registered];
  const used = new Set(S.list().flatMap(s => s.tools));
  assert.deepEqual(actions.filter(a => !used.has(a)), [], "action tools without a skill");
  // A skill may also name read tools (modules/tools.js), so the router offers them with it
  const reads = [...fs.readFileSync(path.join(dir, "tools.js"), "utf8").matchAll(/\bname: "([a-z0-9_]+)"/g)].map(m => m[1]);
  assert.deepEqual([...used].filter(t => !actions.includes(t) && !reads.includes(t)), [], "skills naming tools that don't exist");
});

test("skills are unique, grouped, and fill-in prompts mark the part to fill", () => {
  const ids = S.list().map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(S.chips().length >= 4 && S.chips().length <= 6);
  // A records matter gets its own few, none of them a lawsuit's
  const records = S.chips({ records: true });
  assert.ok(records.length >= 4 && records.length <= 6);
  assert.ok(records.some(c => c.id === "records-overview") && !records.some(c => c.chip));
  assert.equal(S.groups().reduce((n, g) => n + g.skills.length, 0), ids.length);
  assert.deepEqual(S.blank("Ingest [Discovery 1]."), { start: 7, end: 20 });
  assert.equal(S.blank("Analyze the case."), null);
  for (const s of S.list()) assert.ok(s.label && s.description && s.prompt, s.id);
});
