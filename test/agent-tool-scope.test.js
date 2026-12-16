// Agent tools run from their own ES module, so they can only call functions on window (or their own). A helper
// declared with `const`/`function` at the top of another browser module is private to that module and would throw
// "is not defined" only when the agent calls the tool. This catches that before it ships.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

test("agent tools call only window functions or their own helpers", () => {
  const dir = path.join(__dirname, "..", "modules");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".js"));
  const privateIn = new Map();
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    if (src.includes("module.exports")) continue; // shared modules attach one namespace to window
    for (const m of src.matchAll(/^(?:const|let|function)\s+([A-Za-z_$][\w$]*)/gm)) {
      if (new RegExp(`window\\.${m[1].replace(/\$/g, "\\$")}\\s*=`).test(src)) continue;
      if (!privateIn.has(m[1])) privateIn.set(m[1], f);
    }
  }
  const bad = [];
  for (const f of files.filter(f => f.startsWith("agent-tool-"))) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    const own = new Set([...src.matchAll(/(?:const|let|function)\s+([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
    for (const m of src.matchAll(/(?<![\w.$])([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (own.has(name) || !privateIn.has(name) || privateIn.get(name) === f) continue;
      bad.push(`${f} calls ${name}(), which is private to ${privateIn.get(name)}`);
    }
  }
  assert.deepStrictEqual([...new Set(bad)], []);
});
