// The agent tool registry: how a feature makes itself available to the chat agent without growing chat-agent.js
// and run-agent-action.js. A feature's agent tool lives in its own module (agent-tool-<feature>.js) and registers
// a definition that calls the same function the feature's button calls, so whatever a person can do from the page
// the agent can do too, and the other way round:
//
//   AgentTools.register({
//     name: "find_responses",
//     description: "…",                 // what the model reads
//     parameters: { type: "object", properties: { … } },
//     edits: true,                        // changes the case: Agent mode only, and it counts against the run's limit
//     guide: "To fill in missing responses, …", // one line added to the agent's instructions
//     run: async (args, ctx) => ({ result, step })   // ctx: { run, caseData, subagent, inPool, claimEdit, fail }
//   });
//
// Read-only tools (edits: false) are offered in Chat mode too. Dual-format, no DOM code (sets window.AgentTools).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentTools = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const NAME = /^[a-z][a-z0-9_]{1,63}$/;

  function create() {
    const tools = new Map();

    /** Adds (or replaces) a tool. Returns the definition, or throws on a bad one so a mistake shows at once. */
    function register(def) {
      if (!def || !NAME.test(String(def.name || ""))) throw new Error(`Agent tool needs a snake_case name (got "${def && def.name}").`);
      if (typeof def.run !== "function") throw new Error(`Agent tool ${def.name} needs run(args, ctx).`);
      if (!String(def.description || "").trim()) throw new Error(`Agent tool ${def.name} needs a description.`);
      const clean = {
        name: def.name,
        description: String(def.description).trim(),
        parameters: def.parameters && typeof def.parameters === "object" ? def.parameters : { type: "object", properties: {} },
        edits: def.edits !== false,
        subagents: def.subagents !== false,   // false: not offered to subagents (for work that should be done once)
        // Most tools that can change the case also read: with no fields they say where things stand. Such a tool is
        // offered in Ask mode too (#1336). There ctx.claimEdit() refuses, so everything it would change is refused
        // where it already asks before changing. That holds for a tool that asks with claimEdit; one that opens a
        // dialog for the user (subagents: false) or never asks stays Agent-only. reads: false keeps a tool out.
        reads: def.edits !== false && def.reads !== false && def.subagents !== false && (def.reads === true || /\bclaimEdit\b/.test(String(def.run))),
        guide: String(def.guide || "").trim(),
        rules: Array.isArray(def.rules) ? def.rules.map(String) : null,   // court systems whose rules it knows (#772)
        run: def.run
      };
      tools.set(clean.name, clean);
      return clean;
    }

    const get = name => tools.get(String(name || "")) || null;
    const has = name => tools.has(String(name || ""));
    const all = () => [...tools.values()];

    const schema = t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } });

    /**
     * The registered tools' schemas for a run: { read, actions }. Ask mode gets the read-only ones and the ones
     * that read too, with a line saying changes need Agent mode; a subagent doesn't get tools marked subagents: false.
     */
    const ASK_NOTE = " (Ask mode: it can look, not change anything; changes need Agent mode.)";
    function schemas(mode, { subagent = false } = {}) {
      const offered = all().filter(t => !(subagent && !t.subagents));
      const asking = mode !== "agent";
      return {
        read: [...offered.filter(t => !t.edits).map(schema),
          ...(asking ? offered.filter(t => t.edits && t.reads).map(t => schema({ ...t, description: t.description + ASK_NOTE })) : [])],
        actions: asking ? [] : offered.filter(t => t.edits).map(schema)
      };
    }

    /** The registered tools' lines for the agent's instructions. */
    function guideLines(mode = "agent") {
      return all().filter(t => t.guide && (mode === "agent" || !t.edits || t.reads)).map(t => `- ${t.name}: ${t.guide}`);
    }

    /**
     * Runs a registered tool. Edit tools refuse outside Agent mode; a tool's own error comes back as { error } for
     * the model rather than ending the run. Returns { result, step? }.
     */
    /** "No notice undefined." means an argument was left out: say so, and which ones the tool takes */
    function missingArg(text, tool) {
      if (!/(^|[\s"'“(])undefined($|[\s"'”).,:;])/.test(text)) return text;
      const names = tool && tool.parameters && tool.parameters.properties ? Object.keys(tool.parameters.properties) : [];
      return `${text.replace(/(^|[\s"'“(])undefined(?=$|[\s"'”).,:;])/g, "$1(not given)")}${tool ? ` An argument was left out.${names.length ? ` This tool takes: ${names.slice(0, 12).join(", ")}.` : ""}` : ""}`;
    }

    /** An argument the tool doesn't have ("words" for "query") is dropped without a word: say so in the result */
    function noteArgs(result, args, parameters) {
      const known = parameters && parameters.properties ? Object.keys(parameters.properties) : null;
      // A tool that lists no arguments may simply not have written them down
      if (!known || !known.length || !result || typeof result !== "object" || Array.isArray(result) || !args || typeof args !== "object") return result;
      const extra = Object.keys(args).filter(k => !known.includes(k));
      if (!extra.length) return result;
      const takes = `This tool takes: ${known.slice(0, 12).join(", ")}.`;
      if (typeof result.error === "string") { if (!result.error.includes("This tool takes")) result.error = `${result.error} ${takes} (Not one of them: ${extra.slice(0, 6).join(", ")}.)`; }
      else result.ignoredArguments = `${extra.slice(0, 6).join(", ")} ${extra.length === 1 ? "isn't an argument" : "aren't arguments"} of this tool, so ${extra.length === 1 ? "it was" : "they were"} left out. ${takes}`;
      return result;
    }

    async function call(name, rawArgs, ctx = {}) {
      const tool = get(name);
      if (!tool) return { result: { error: `Unknown tool ${name}.` } };
      if (tool.edits && !tool.reads && ctx.run && ctx.run.mode !== "agent") {
        return { result: { error: "Actions are only available in Agent mode. Ask the user to switch the chat to Agent." } };
      }
      let args = rawArgs;
      if (typeof args === "string") { try { args = JSON.parse(args || "{}"); } catch { return { result: { error: "The arguments weren't valid JSON." } }; } }
      try {
        const out = await tool.run(args && typeof args === "object" ? args : {}, ctx);
        if (!out || typeof out !== "object") return { result: { ok: true } };
        // A step given as plain text is the step's text
        if (typeof out.step === "string") out.step = out.step.trim() ? { text: out.step } : undefined;
        // A tool that knows only some court systems' rules says when it is showing the federal ones instead (#772)
        if (Array.isArray(tool.rules) && out.result && typeof out.result === "object" && !Array.isArray(out.result)) {
          const RS = typeof module === "object" && module.exports ? require("./rule-source") : self.RuleSource;
          const cd = ctx.caseData || (typeof caseData !== "undefined" ? caseData : null);
          const n = RS && cd ? RS.note(cd, tool.rules) : "";
          if (n) out.result.rulesNote = n;
        }
        const shaped = "result" in out || "step" in out ? out : { result: out };
        if (shaped.result && typeof shaped.result === "object" && typeof shaped.result.error === "string") {
          shaped.result.error = missingArg(shaped.result.error, tool);
          if (shaped.step && typeof shaped.step.text === "string") shaped.step.text = missingArg(shaped.step.text);
        }
        noteArgs(shaped.result, args, tool.parameters);
        return shaped;
      } catch (err) {
        return { result: { error: err && err.message ? err.message : String(err) } };
      }
    }

    return { register, get, has, all, schemas, guideLines, call, missingArg, noteArgs };
  }

  const shared = create();
  return { create, register: shared.register, get: shared.get, has: shared.has, all: shared.all, schemas: shared.schemas, guideLines: shared.guideLines, call: shared.call, missingArg: shared.missingArg, noteArgs: shared.noteArgs };
});
