// Agent tool: step_by_step. The same walkthroughs as Case → Step-by-step help (situations.js). Read-only: it says
// which steps the case already shows done and which tools do the rest.
AgentTools.register({
  name: "step_by_step",
  description: "Step-by-step help for a situation, such as answering the other side's motion for a protective order with a motion to compel. Without `situation`, lists the situations. With it, returns each step: what it is, whether the case shows it done, and what to ask or which tool does it.",
  parameters: { type: "object", properties: { situation: { type: "string", description: "The situation's id, from the list" } } },
  edits: false,
  guide: "step_by_step walks a person through a situation (e.g. id protective-order-compel). Use it when they don't know what comes next: start with the first step not done, explain it plainly, do it with the step's tools when asked, then move on. Say it's general information, not legal advice, and that rules differ by court.",
  run: async args => {
    if (!args.situation) return { result: { situations: Situations.list() }, step: "Listed the step-by-step guides" };
    const w = Situations.walk(args.situation, caseData);
    if (!w) return { result: { error: `No situation "${args.situation}". Choose: ${Situations.list().map(s => s.id).join(", ")}` } };
    const next = Situations.current(w);
    return {
      result: {
        title: w.title, disclaimer: w.disclaimer, rules: w.rules, next: next ? next.id : null,
        steps: w.steps.map((s, i) => ({ n: i + 1, id: s.id, step: s.title, what: s.what, done: s.done === null ? "check yourself" : s.done, note: s.note || undefined, buttons: s.actions.map(a => a.label), howToHelp: s.ask }))
      },
      step: `Step-by-step: ${w.title}${next ? `, next: ${next.title}` : ", every step shows done"}`
    };
  }
});
