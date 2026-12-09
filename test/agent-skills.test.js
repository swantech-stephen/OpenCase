// The agent skills list (chat): every action tool is shown off by some skill, and fill-in prompts are marked
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../modules/agent-skills");
const ChatAgent = require("../modules/chat-agent");

test("every agent action tool has a skill, and every skill names real tools", () => {
  const actions = ChatAgent.ACTION_TOOLS.map(t => t.function.name);
  const used = new Set(S.list().flatMap(s => s.tools));
  assert.deepEqual(actions.filter(a => !used.has(a)), [], "action tools without a skill");
  assert.deepEqual([...used].filter(t => !actions.includes(t)), [], "skills naming tools that don't exist");
});

test("skills are unique, grouped, and fill-in prompts mark the part to fill", () => {
  const ids = S.list().map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(S.chips().length >= 4 && S.chips().length <= 6);
  assert.equal(S.groups().reduce((n, g) => n + g.skills.length, 0), ids.length);
  assert.deepEqual(S.blank("Ingest [Discovery 1]."), { start: 7, end: 20 });
  assert.equal(S.blank("Analyze the case."), null);
  for (const s of S.list()) assert.ok(s.label && s.description && s.prompt, s.id);
});
