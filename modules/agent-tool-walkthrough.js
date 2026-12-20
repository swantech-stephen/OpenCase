// Agent tool for the move-in / move-out walkthrough (#1174), the same as Move-in and move-out walkthrough in the menu
(function () {
  AgentTools.register({
    name: "walkthrough",
    description: "Move-in or move-out walkthrough of a rental: the condition of each room and item (OK, dirty, damaged, missing) with photos, " +
      "usually sent room by room from the Walkthrough phone app. Lists them, shows the problems at move-out that weren't noted at move-in, " +
      "marks an item by hand, and drafts a condition report or the move-in next to the move-out comparison for a security deposit or repair dispute.",
    parameters: { type: "object", properties: {
      walk: { type: "string", description: "Walkthrough id (W1) for set_item or a report" },
      start: { type: "object", description: "{ kind: move-in|move-out, on: YYYY-MM-DD, address }" },
      set_item: { type: "object", description: "{ room, item, status: ok|dirty|damaged|missing, note }" },
      draft: { type: "string", description: "\"compare\" for the move-in next to the move-out, or a walkthrough id for its condition report" } } },
    edits: true,
    guide: "walkthrough holds move-in and move-out condition records (from the Walkthrough phone app), what changed between them, and drafts a condition report or comparison.",
    run: async (args, ctx) => {
      const steps = [];
      if (args.start || args.set_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let walk = args.walk || "";
      if (args.start) { const r = Walkthrough.start(caseData, args.start); if (r.error) return ctx.fail(r.error); walk = r.walk.id; steps.push(`Started ${r.walk.id}`); }
      if (args.set_item) {
        const s = args.set_item || {};
        const r = Walkthrough.setItem(caseData, walk, s.room, s.item, { ...(s.status !== undefined ? { status: s.status } : {}), ...(s.note !== undefined ? { note: s.note } : {}) });
        if (r.error) return ctx.fail(r.error);
        steps.push(`Marked ${r.room.name}: ${r.item.name}`);
      }
      if (args.start || args.set_item) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftWalkthrough(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const { moveIn, moveOut } = Walkthrough.pair(caseData);
      return { result: {
          walkthroughs: Walkthrough.list(caseData).map(w => ({ id: w.id, kind: w.kind, on: w.on, address: w.address, source: w.source || "typed", ...Walkthrough.counts(w),
            notOk: w.rooms.flatMap(r => r.items.filter(x => x.status && x.status !== "ok").map(x => ({ room: r.name, item: x.name, status: x.status, note: x.note, photos: x.photos.length }))).slice(0, 60) })),
          changed: moveIn && moveOut ? Walkthrough.compare(moveIn, moveOut).filter(r => r.changed).map(r => ({ room: r.room, item: r.item, moveIn: r.in && r.in.status, moveOut: r.out.status, note: r.out.note })) : null,
          drafted },
        step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
