// Agent tool: draft_motion. What Motions & trial → Motion builder does (open-motion-builder.js): drafts a motion
// from the case file, citing only pages in the case and law from the law library, then runs the citation check.
(function () {
  AgentTools.register({
    name: "draft_motion",
    description: "Drafts a motion into the drafts list from the case file: to compel, to dismiss, in limine, or for summary judgment, " +
      "or a response opposing a motion the other side filed (respond to their motion, argument by argument, with the response deadline). " +
      "Every fact cites a page in the case; law comes only from the law library; the citation check runs on the result.",
    parameters: {
      type: "object",
      required: ["motion"],
      properties: {
        motion: { type: "string", enum: Object.keys(MotionBuilder.MOTIONS), description: "compel, protective (answer their motion for a protective order and ask to compel), dismiss, limine, summary, or respond (a response in opposition to any motion they filed; give against)" },
        against: { type: "string", description: "For respond: their motion, as list_documents names it (\"Discovery 4\") or words of its title." },
        focus: { type: "string", description: "What the motion should cover, in the user's words (optional)." }
      }
    },
    edits: true,
    subagents: false,
    guide: "draft_motion drafts a motion into the drafts list; tell the user its title, what was left out, and any law to check.",
    run: async (args, ctx) => {
      if (!MotionBuilder.MOTIONS[args.motion]) return ctx.fail(`Unknown motion "${args.motion}". Choose: ${Object.keys(MotionBuilder.MOTIONS).join(", ")}.`);
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      if (MotionBuilder.MOTIONS[args.motion].against && !MotionBuilder.theirMotion(caseData, args.against)) return ctx.fail(`Name their motion in against (list_documents shows the case's documents)${args.against ? `: no document "${args.against}"` : ""}.`);
      const out = await draftMotion(args.motion, { focus: args.focus || "", outside: ctx.inPool, against: args.against || "" });
      return {
        result: { title: out.title, ...(out.against ? { against: out.against, responseDue: out.deadline ? out.deadline.due : "no served date on record", deadlineSteps: out.deadline ? out.deadline.steps : [] } : {}), facts: out.facts, sections: out.sections, citationsLeftOut: out.dropped, lawToCheck: out.unoffered,
          citationCheck: out.check && out.check.findings ? out.check.findings.length : null },
        step: { text: `Drafted ${out.title}: ${out.facts} cited facts, ${out.sections} argument sections${out.dropped ? `, ${out.dropped} bad citations left out` : ""}` }
      };
    }
  });
})();
