// Tool routing against the real tools: a small model is offered only some tools per request, so every skill
// button's prompt (with its blanks filled in) and plain requests must still reach the tools that do the job.
const test = require("node:test");
const assert = require("node:assert/strict");
require("./load-agent-tools")();
require("../modules/tools.js");
const C = require("../modules/chat-agent");
const S = require("../modules/agent-skills");
const R = require("../modules/agent-tool-router");

const reg = AgentTools.schemas("agent");
const pool = C.toolsFor("agent", [...window.CHAT_TOOLS, ...reg.read], { extraActions: reg.actions });
const fill = p => p.replace(/\[([^\]]+)\]/g, (m, x) => (/^(Exhibit|Discovery) \d/.test(x) ? x : "the lease"));
const pick = (text, max) => R.pick({ text, tools: pool, skills: S.list(), max }).names;

test("every registered tool file loads in Node", () => {
  const { failed } = require("./load-agent-tools")();
  assert.deepEqual(failed, []);
  assert.ok(pool.length > 60, String(pool.length));
});

for (const max of [16, 8]) {
  test(`every skill's prompt, blanks filled in, is offered all its tools with ${max} tools per request`, () => {
    const lost = S.list().map(s => [s.id, s.tools.filter(t => !pick(fill(s.prompt), max).includes(t))]).filter(([, l]) => l.length);
    assert.deepEqual(lost, []);
  });
}

test("plain requests reach the tool for the job", () => {
  const cases = [
    ["black out the social security numbers before I file", "redact_personal_info"],
    ["what's my next deadline?", "list_deadlines"],
    ["draft a motion to compel", "draft_motion"],
    ["get me ready for the hearing on Friday", "prepare_hearing"],
    ["which exhibits answer their request for production 3?", "suggest_exhibits_for_request"],
    ["translate page 2 of Exhibit 4 into Spanish", "translate_page"]
  ];
  const missed = cases.filter(([text, tool]) => !pick(text, 16).includes(tool));
  assert.deepEqual(missed, []);
});
