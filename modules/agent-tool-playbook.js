// Agent tool: run_playbook. Runs one of the case playbooks (playbooks.js), the same as Case → Work the case:
// a fixed sequence of the app's tools over the whole case, ending in a brief. What it finds waits for the user.
AgentTools.register({
  name: "run_playbook",
  description: "Runs a playbook: a set sequence of steps over the whole case that ends in a brief. " +
    Playbooks.list().map(p => `${p.id}: ${p.label} (${p.description})`).join(" ") +
    " Also runs a routine the user recorded (their own playbook, such as 'my new evidence routine') by its name; give document for the document it should run on ('Exhibit 14')." +
    " Returns one line per step. Use it for broad requests such as 'work the case', 'where do things stand' or 'what's missing', instead of calling the steps one by one.",
  parameters: { type: "object", properties: {
    playbook: { type: "string", description: `A playbook id (${Playbooks.list().map(p => p.id).join(", ")}) or the name of a routine the user recorded` },
    document: { type: "string", description: "For a recorded routine: the document to run it on, such as 'Exhibit 14' or 'Discovery 2'" },
    document_2: { type: "string", description: "For a routine recorded on two documents: the second one" } }, required: ["playbook"] },
  edits: true,
  subagents: false,
  guide: "For a broad request (work the case, where things stand, fill in what's missing, check before filing), run_playbook does the whole sequence and returns a brief; then tell the user what needs their decision.",
  run: async (args, ctx) => {
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    const values = { document: args.document || "", "document 2": args.document_2 || "" };
    const out = await runPlaybook(String(args.playbook || ""), { outside: ctx.inPool, values });
    if (out.error) return ctx.fail(out.error);
    const look = out.rows.filter(r => r.attention);
    return {
      result: { brief: out.rows.filter(r => r.text).map(r => ({ step: r.label, result: r.text, ...(r.attention ? { needsTheUser: true } : {}) })),
        note: look.length ? "Tell the user what each flagged line means and where to review it. Suggestions wait for them to accept." : "Nothing needs the user right now." },
      step: { text: `Ran the playbook "${Playbooks.byId(out.id).label}": ${look.length} thing${look.length === 1 ? "" : "s"} to look at` }
    };
  }
});
