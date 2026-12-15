// ChatAgent.claimEdit returns null when an edit may run and a reason string when it may not.
// Every agent tool must stop on that string; reading it backwards lets edits past the limit (or Ask mode, or Stop).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "modules");
const files = fs.readdirSync(dir).filter(f => /^agent-tool-.*\.js$/.test(f) && f !== "agent-tool-registry.js");

test("agent tools stop when claimEdit gives a reason", () => {
  const bad = [];
  for (const f of files) {
    const lines = fs.readFileSync(path.join(dir, f), "utf8").split("\n");
    lines.forEach((line, i) => {
      if (!line.includes("ctx.claimEdit()")) return;
      if (/!\s*ctx\.claimEdit\(\)/.test(line)) bad.push(`${f}:${i + 1} reads claimEdit backwards`);
      else if (/^\s*ctx\.claimEdit\(\);/.test(line)) bad.push(`${f}:${i + 1} ignores claimEdit's answer`);
      else if (/claim\.error\)/.test(lines[i + 1] || "") && !/if \(claim\)/.test(lines[i + 1])) bad.push(`${f}:${i + 2} only checks .error on a string`);
    });
  }
  assert.deepStrictEqual(bad, []);
});
