// Every browser module parses as an ES module, so a bad merge can't stop the whole app from loading unnoticed
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

test("every file in modules/ parses as an ES module", () => {
  const dir = path.join(__dirname, "..", "modules");
  const broken = fs.readdirSync(dir).filter(f => f.endsWith(".js")).map(name => {
    const out = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: fs.readFileSync(path.join(dir, name)), encoding: "utf8" });
    return out.status === 0 ? null : `${name}: ${(out.stderr.match(/SyntaxError.*/) || [out.stderr.trim()])[0]}`;
  }).filter(Boolean);
  assert.deepStrictEqual(broken, []);
});
