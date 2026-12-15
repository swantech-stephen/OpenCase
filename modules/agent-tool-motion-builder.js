// Agent tool: draft_motion. What Motions & trial → Motion builder does (open-motion-builder.js): drafts a motion
// from the case file, citing only pages in the case and law from the law library, then runs the citation check.
(function () {
  AgentTools.register({
    name: "draft_motion",
    description: "Drafts a motion into the drafts list from the case file: to compel, to dismiss, in limine, or for summary judgment. " +
      "Every fact cites a page in the case; law comes only from the law library; the citation check runs on the result.",
    parameters: {
      type: "object",
      required: ["motion"],
      properties: {
        motion: { type: "string", enum: Object.keys(MotionBuilder.MOTIONS), description: "compel, protective (answer their motion for a protective order and ask to compel), dismiss, limine or summary" },
        focus: { type: "string", description: "What the motion should cover, in the user's words (optional)." }
      }
    },
    edits: true,
    subagents: false,
    guide: "draft_motion drafts a motion into the drafts list; tell the user its title, what was left out, and any law to check.",
    run: async (args, ctx) => {
      if (!MotionBuilder.MOTIONS[args.motion]) return ctx.fail(`Unknown motion "${args.motion}". Choose: ${Object.keys(MotionBuilder.MOTIONS).join(", ")}.`);
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      const out = await draftMotion(args.motion, { focus: args.focus || "", outside: ctx.inPool });
      return {
        result: { title: out.title, facts: out.facts, sections: out.sections, citationsLeftOut: out.dropped, lawToCheck: out.unoffered,
          citationCheck: out.check && out.check.findings ? out.check.findings.length : null },
        step: { text: `Drafted ${out.title}: ${out.facts} cited facts, ${out.sections} argument sections${out.dropped ? `, ${out.dropped} bad citations left out` : ""}` }
      };
    }
  });
})();
