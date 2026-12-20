// Plan first (#575): for a big job the agent answers with a numbered plan instead of starting work. Each step
// names the action tools it may use and the documents it will read; the person edits, removes or reorders steps
// and presses Run plan, and each step then runs as its own subagent with only its tools. Small models do better
// following a fixed plan than deciding as they go. Pure (no DOM): the chat side is chat-plan.js.
//
//   AgentPlan.isLarge(text) -> whether "For big jobs" should plan this request first
//   AgentPlan.messages({ request, caseContext, tools, documents }) / SCHEMA -> the planning request
//   AgentPlan.clean(raw, { known, documents }) -> { steps: [{ id, title, instructions, tools, documents, unknownTools }] } | { error }
//   AgentPlan.estimate(steps, { local }) -> { requests, minutes, text }
//   AgentPlan.move(steps, i, by) / remove(steps, i) / priorNotes(steps, i) / toRoutineSteps(steps)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentPlan = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const arr = v => (Array.isArray(v) ? v : []);
  const MAX_STEPS = 12;
  const STEP_TOOL = "run_plan_step";

  // "check every response", "all 300 pages", "each exhibit", "the whole case": jobs that touch many things.
  // "Every page of the letter" is one document, read in one run, so pages alone don't make a job big.
  const BIG = [
    /\b(every|each|all)\s+(of\s+(the|our|their)\s+)?(\w+\s+){0,2}(response|request|interrogator|admission|exhibit|document|fact|witness|event|count|claim|item|filing|text|message|photo|email)/i,
    /\b(whole|entire)\s+(case|record|file|production|discovery|chronology|timeline)\b/i,
    /\ball\s+\d{2,}\b|\b\d{2,}\s+(pages|documents|exhibits|responses|requests|messages|texts|photos|emails)\b/i,
    /\b(go through|work through|comb through|review)\s+(everything|all)\b/i,
    /\bstep by step\b|\bmake a plan\b|\bplan (it|this) (out|first)\b/i
  ];
  function isLarge(text) {
    const t = str(text);
    return BIG.some(re => re.test(t));
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "agent_plan", strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["steps"],
        properties: {
          steps: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "instructions", "tools", "documents"], properties: {
            title: { type: "string", description: "A few words: what this step does" },
            instructions: { type: "string", description: "What the subagent doing this step must do, complete enough to do it alone" },
            tools: { type: "array", items: { type: "string" }, description: "The action tools this step may use, by exact name; empty when it only reads" },
            documents: { type: "array", items: { type: "string" }, description: "The documents it will read, by their labels as listed; empty when it reads none" } } } }
        }
      }
    }
  };

  /** The planning request. tools: [{ name, description }] (action tools); documents: [{ label, name, pageCount }] */
  function messages({ request = "", caseContext = "", tools = [], documents = [] } = {}) {
    const toolLines = arr(tools).map(t => `- ${t.name}: ${str(t.description).split(/(?<=\.)\s/)[0].slice(0, 160)}`).join("\n");
    const docLines = arr(documents).map(d => `- ${d.label}${d.name ? ` (${d.name})` : ""}${d.pageCount ? `, ${d.pageCount} page${d.pageCount === 1 ? "" : "s"}` : ""}`).join("\n");
    return [
      { role: "system", content: [
        "You plan work for the SuperSuit agent before it starts. Do not do the work: write the plan.",
        `Break the request into at most ${MAX_STEPS} steps, in the order they should run. Each step is done by its own subagent that sees only its step's instructions (and short notes from the steps before it), so write each step's instructions completely: what to read, what to look for and what to record.`,
        "Keep steps small enough for a small model: one kind of work on a few documents or a short list of items. Split a big batch into several steps (for example responses 1-20, then 21-40).",
        "Name in tools only the action tools a step needs, from the list below, by exact name. Every step can read the whole case without naming a tool. Name in documents the documents it will read, by their labels from the list.",
        "Findings that belong in the case must be recorded with a tool (for example propose_responses), because a step's summary alone adds nothing.",
        "", "Action tools:", toolLines || "(none)",
        "", "Documents in the case:", docLines || "(none yet)"
      ].join("\n") },
      { role: "user", content: `${caseContext ? `The case, in brief:\n${str(caseContext).slice(0, 6000)}\n\n` : ""}The request to plan:\n${str(request)}` }
    ];
  }

  function parse(raw) {
    if (raw && typeof raw === "object") return raw;
    const MJ = typeof module === "object" && module.exports ? require("./model-json") : self.ModelJSON;
    try { return MJ ? MJ.parse(str(raw)) : JSON.parse(str(raw)); } catch { return null; }
  }

  let seq = 0;
  const newId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;

  /** The model's plan, checked: tools it may not use are dropped (and listed), documents matched to the case's labels */
  function clean(raw, { known = [], documents = [] } = {}) {
    const value = parse(raw);
    const list = Array.isArray(value) ? value : arr(value && value.steps);
    const knownSet = new Set(arr(known));
    const labels = arr(documents).map(d => str(d.label || d));
    const matchDoc = d => {
      const n = str(d).trim().toLowerCase();
      if (!n) return "";
      return labels.find(l => l.toLowerCase() === n) || labels.find(l => n.includes(l.toLowerCase())) || "";
    };
    const steps = list.filter(s => s && str(s.instructions).trim()).slice(0, MAX_STEPS).map((s, i) => {
      const asked = [...new Set(arr(s.tools).map(t => str(t).trim()).filter(Boolean))];
      const docs = [...new Set(arr(s.documents).map(matchDoc).filter(Boolean))];
      return {
        id: newId(),
        title: str(s.title).trim().slice(0, 80) || `Step ${i + 1}`,
        instructions: str(s.instructions).trim(),
        tools: asked.filter(t => knownSet.has(t) && t !== STEP_TOOL && t !== "run_subagents"),
        documents: docs,
        ...(asked.some(t => !knownSet.has(t)) ? { unknownTools: asked.filter(t => !knownSet.has(t)) } : {}),
        state: "waiting"
      };
    });
    if (!steps.length) return { error: "The model didn't give a plan with any steps. Try again, or turn Plan first off for this request." };
    return { steps };
  }

  /** About how many AI requests the plan takes, and how long: a step reads its documents and makes its changes */
  function estimate(steps, { local = true } = {}) {
    const live = arr(steps).filter(s => !s.removed);
    const requests = live.reduce((n, s) => n + 2 + Math.min(arr(s.documents).length, 6) + (arr(s.tools).length ? 2 : 0), 0);
    const minutes = Math.max(1, Math.round(requests * (local ? 20 : 6) / 60));
    const text = live.length
      ? `${live.length} step${live.length === 1 ? "" : "s"}, about ${requests} AI requests, roughly ${minutes} minute${minutes === 1 ? "" : "s"}${local ? " on a model on this computer" : ""}`
      : "No steps left to run.";
    return { requests, minutes, text };
  }

  /** Moves step i by `by` places (−1 up, +1 down); returns a new list */
  function move(steps, i, by) {
    const list = arr(steps).slice();
    const j = i + by;
    if (i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
    [list[i], list[j]] = [list[j], list[i]];
    return list;
  }

  function remove(steps, i) {
    return arr(steps).filter((_, k) => k !== i);
  }

  /** What the steps before step i found, for its subagent: each finished step's title and summary */
  function priorNotes(steps, i) {
    const done = arr(steps).slice(0, i).filter(s => s.state === "done" && str(s.summary).trim());
    if (!done.length) return "";
    return "\n\nWhat the steps before this one found:\n" + done.map(s => `- ${s.title}: ${str(s.summary).trim().slice(0, 600)}`).join("\n");
  }

  /** The step's task for run_subagents / run_plan_step */
  function task(step, notes = "") {
    const docs = arr(step.documents).length ? `\n\nRead these documents: ${step.documents.join(", ")}.` : "";
    return { title: str(step.title), instructions: `${str(step.instructions)}${docs}${notes}`, tools: arr(step.tools) };
  }

  /** A plan saved as a routine (Work the case): one run_plan_step call per step */
  function toRoutineSteps(steps) {
    return arr(steps).filter(s => !s.removed && str(s.instructions).trim()).map(s => ({
      tool: STEP_TOOL, label: str(s.title),
      args: { title: str(s.title), instructions: str(s.instructions), tools: arr(s.tools), documents: arr(s.documents) }
    }));
  }

  return { MAX_STEPS, STEP_TOOL, SCHEMA, isLarge, messages, clean, estimate, move, remove, priorNotes, task, toRoutineSteps };
});
