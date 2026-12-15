// Loads every agent-tool-*.js in Node with the shared modules as globals, to test routing against the real tools
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", "modules");
module.exports = function loadTools() {
  global.window = global; global.self = global;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    const m = /else root\.(\w+) = factory\(\)/.exec(src);
    if (m && !global[m[1]]) { try { global[m[1]] = require(path.join(dir, f)); } catch (_) {} }
  }
  const failed = [];
  for (const f of fs.readdirSync(dir).filter(f => /^agent-tool-(?!registry|router).*\.js$/.test(f))) {
    try { require(path.join(dir, f)); } catch (e) { failed.push(`${f}: ${e.message}`); }
  }
  return { tools: global.AgentTools.schemas ? global.AgentTools.all() : [], failed };
};
