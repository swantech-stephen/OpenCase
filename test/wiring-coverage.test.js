// Wiring coverage (#950): every situation panel in case-kinds.js is reachable from
// the menu (with Spanish), has its agent tool imported, named in a skill and routed,
// and its shared module is imported, listed in AGENTS.md and hooked into deadlines.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { wiring } = require("./helpers-wiring");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

test("every situation panel is fully wired", () => {
  const rows = wiring();
  assert.ok(rows.length > 50, "expected the case kinds list to load");
  const bad = rows.filter(r => r.missing.length).map(r => `${r.id || r.open}: ${r.missing.join(", ")}`);
  assert.deepStrictEqual(bad, []);
});

test("every agent tool file is imported and every tool is named in a skill", () => {
  const index = read("modules/index.js");
  const skills = read("modules/agent-skills.js");
  const files = fs.readdirSync(path.join(root, "modules")).filter(f => /^agent-tool-.+\.js$/.test(f) && !/^agent-tool-(registry|router)\.js$/.test(f));
  const unimported = files.filter(f => !index.includes(`./${f}`));
  assert.deepStrictEqual(unimported, []);
  const unnamed = [];
  for (const f of files) {
    for (const m of read("modules/" + f).matchAll(/AgentTools\.register\(\{\s*name:\s*"([a-z_0-9]+)"/g)) {
      if (!skills.includes(`"${m[1]}"`) && !skills.includes(m[1])) unnamed.push(m[1]);
    }
  }
  assert.deepStrictEqual(unnamed, []);
});
