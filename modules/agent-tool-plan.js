// Agent tool: run_plan_step (#575), one step of a plan as its own subagent with only the action tools it names.
// Plans saved as routines replay through it (Case → Work the case, or run_playbook).
AgentTools.register({
  name: "run_plan_step",
  description: "Run one step of a saved plan as its own subagent, limited to the action tools the step names. To hand out new work, use run_subagents instead.",
  parameters: { type: "object", properties: {
    title: { type: "string", description: "The step's title" },
    instructions: { type: "string", description: "What the step must do" },
    tools: { type: "array", items: { type: "string" }, description: "The action tools it may use, by exact name" },
    documents: { type: "array", items: { type: "string" }, description: "Documents it reads, by label" }
  }, required: ["instructions"] },
  edits: true,
  subagents: false,
  guide: "run_plan_step runs one step of a saved plan with only its named tools; saved plans run through run_playbook.",
  run: async (args, ctx) => {
    if (!String(args.instructions || "").trim()) return ctx.fail("Give the step's instructions.");
    const task = AgentPlan.task({ title: args.title || "Plan step", instructions: args.instructions, tools: Array.isArray(args.tools) ? args.tools : [], documents: Array.isArray(args.documents) ? args.documents : [] });
    const r = await runPlanStep(task, { run: ctx.run });
    return { result: { status: r.status, summary: r.summary || "", error: r.error || "", changes: (r.changes || []).length },
      step: { text: `${task.title}: ${r.status}${r.error ? ` (${r.error})` : ""}`, failed: r.status !== "done" } };
  }
});
