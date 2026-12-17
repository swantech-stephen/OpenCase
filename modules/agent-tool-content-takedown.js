// Agent tool for getting content taken down (#847), the same as Get something taken down in the menu
(function () {
  AgentTools.register({
    name: "content_takedown",
    description: "Get something taken down or removed from a website, social media or an app: intimate photos or nudes posted without consent (revenge porn), a fake account or profile impersonating me, someone copied my photo or post (DMCA copyright takedown), harassing or threatening posts, or my address or phone posted (doxxing). Records each link, platform and kind with capture, report and removal dates and the report number; gives the route per kind and when to follow up; drafts a DMCA notice, an impersonation report, an intimate image removal request (TAKE IT DOWN Act, 48 hours) and a follow-up.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ name, email, phone, address } for the notices" },
      add_items: { type: "array", items: { type: "object" }, description: "[{ url, platform, kind: intimate|impersonation|copyright|harassment|doxxing|other, description, foundOn, capturedOn, reportedOn, reportRef, removedOn, workDescription, workUrl, minor: true|false }]" },
      draft: { type: "string", enum: ["dmca", "impersonation", "intimate", "followup"], description: "Draft a DMCA notice, impersonation report, intimate image removal request, or a follow-up for items still up" } } },
    edits: true,
    guide: "content_takedown handles getting posts, images or fake accounts removed online.",
    run: async (args, ctx) => {
      const C = ContentTakedown, steps = [];
      if (args.set || args.add_items || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { C.set(caseData, args.set); steps.push("Updated the contact details"); }
      for (const x of args.add_items || []) { const r = C.addItem(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (args.add_items?.length) steps.push(`Added ${args.add_items.length} item${args.add_items.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTakedownDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const t = C.read(caseData);
      return { result: { items: t.items.map(i => ({ ...i, status: C.status(i), route: C.KINDS[i.kind].route, followUpBy: C.followUpBy(i) })), totals: C.totals(caseData), warnings: C.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
