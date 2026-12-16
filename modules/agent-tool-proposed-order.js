// Agent tool for proposed orders (#479): the same as the Proposed order button on a motion in Drafts.
(function () {
  AgentTools.register({
    name: "draft_proposed_order",
    description: "Drafts the proposed order to file with a motion: it grants what the motion asks, taking the relief word for word from the motion's conclusion, with the judge's signature line. Give the motion draft's title; with none, uses the newest motion draft.",
    parameters: { type: "object", properties: { motion: { type: "string", description: "The motion draft's title, as listed in Drafts" } } },
    edits: true,
    guide: "draft_proposed_order makes the proposed order for a motion draft; tell the person to reword the highlighted relief as orders.",
    run: async (args, ctx) => {
      const motions = (caseData.drafts || []).filter(d => ProposedOrder.isMotion(d));
      const want = String(args.motion || "").trim().toLowerCase();
      const motion = want ? motions.find(d => d.title.toLowerCase() === want) || motions.find(d => d.title.toLowerCase().includes(want)) : motions[0];
      if (!motion) return ctx.fail(want ? `No motion draft named “${args.motion}”. Motion drafts: ${motions.map(d => d.title).join("; ") || "none"}.` : "No motion in Drafts yet.");
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const out = draftProposedOrder(motion.id);
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, title: out.draft.title, existed: !!out.existed, reliefFromMotion: !!out.relief },
        step: { text: out.existed ? `Opened the proposed order for ${motion.title}` : `Drafted ${out.draft.title}` } };
    }
  });
})();
