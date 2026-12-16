// Every tool the chat agent can be offered, loaded in Node: the read tools (modules/tools.js), the action tools
// (chat-agent.js) and the ones agent-tool-*.js files register. Browser files run in a sandbox whose unknown globals are
// harmless stand-ins, so only what a file sets up when it loads (names, descriptions, parameters) matters.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const dir = path.join(__dirname, "..", "modules");

// A value that can be read, called, iterated or spread as anything, and never throws
function standIn() {
  const fn = function () { return standIn(); };
  return new Proxy(fn, {
    get: (t, k) => (k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : k === "then" ? undefined : standIn()),
    ownKeys: () => ["prototype"].filter(k => Object.getOwnPropertyDescriptor(fn, k)),
    has: () => true
  });
}

function load() {
  const registered = [];
  const globals = { AgentTools: { register: t => registered.push(t) }, console, Object, Array, String, Number, Boolean, JSON, Math, Date, RegExp, Set, Map, Promise, Error, Symbol, Infinity, NaN, parseInt, parseFloat, isNaN, encodeURIComponent };
  // Shared modules the tool files may read when they load (enums in parameters)
  fs.readdirSync(dir).filter(f => f.endsWith(".js")).forEach(f => {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    const m = src.match(/else root\.(\w+) = factory\(\)/);
    if (m) { try { globals[m[1]] = require(path.join(dir, f)); } catch {} }
  });
  globals.AgentTools = { register: t => registered.push(t) };   // after the loop, which loads the real registry
  const ctx = vm.createContext(new Proxy(globals, { get: (t, k) => (k in t ? t[k] : typeof k === "symbol" ? undefined : standIn()), has: () => true }));
  globals.window = globals.self = globals.globalThis = ctx;
  const run = f => { try { vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx, { filename: f }); } catch (e) { throw new Error(`${f}: ${e.message}`); } };
  run("tools.js");
  const reads = (globals.CHAT_TOOLS || []).filter(t => t && t.function);
  fs.readdirSync(dir).filter(f => /^agent-tool-(?!registry|router).*\.js$/.test(f)).forEach(run);
  const ChatAgent = require(path.join(dir, "chat-agent.js"));
  const asSchema = t => ({ type: "function", function: { name: t.name, description: String(t.description || ""), parameters: t.parameters || { type: "object", properties: {} } } });
  if (process.env.DEBUG_TOOLS) console.error({ reads: reads.length, actions: ChatAgent.ACTION_TOOLS.length, registered: registered.length });
  const all = [...reads, ...ChatAgent.ACTION_TOOLS, ...registered.map(asSchema)];
  const seen = new Set();
  return all.filter(t => !seen.has(t.function.name) && seen.add(t.function.name));
}

module.exports = { load };
