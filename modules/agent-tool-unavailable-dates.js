// Agent tools for dates the user can't make (issue #568): the same functions the window's buttons call.
AgentTools.register({
  name: "list_unavailable_dates",
  description: "List the dates I can't make (unavailable, away, busy, vacation, travel) and the hearings, depositions and deadlines that conflict with them. Can also draft the dates-unavailable paragraph for a scheduling report or letter.",
  parameters: { type: "object", properties: { draft_paragraph: { type: "boolean", description: "Also save the dates-unavailable paragraph in Drafts" } } },
  edits: false,
  subagents: true,
  guide: "list_unavailable_dates: the user's unavailable dates and the court dates or deadlines that clash with them.",
  run: async (args = {}, ctx) => {
    const c = ctx.caseData || caseData;
    const today = DiscoveryResponse.todayIso();
    const ranges = UnavailableDates.list(c).map(r => ({ id: r.id, dates: UnavailableDates.rangeText(r), reason: r.reason }));
    const conflicts = UnavailableDates.conflicts(c, { today }).map(x => ({ kind: x.kind, title: x.title, date: x.date, unavailable: UnavailableDates.rangeText(x.range), advice: x.advice }));
    const paragraph = args.draft_paragraph ? draftUnavailableParagraph() : UnavailableDates.paragraph(c, { today, party: unavailableParty() });
    return { result: { ranges, conflicts, paragraph, drafted: !!args.draft_paragraph }, step: `${ranges.length} unavailable date${ranges.length === 1 ? "" : "s"}, ${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"}` };
  }
});

AgentTools.register({
  name: "add_unavailable_dates",
  description: "Mark a date or range I can't make (unavailable, out of town, away, work, travel, medical) so hearings, depositions and deadlines on it are flagged. Or remove one by id.",
  parameters: { type: "object", properties: {
    from: { type: "string", description: "First day, YYYY-MM-DD" },
    to: { type: "string", description: "Last day, YYYY-MM-DD (same as from for one day)" },
    reason: { type: "string", description: "Private reason, never put in the paragraph" },
    remove_id: { type: "string", description: "Id of a range to remove instead" }
  } },
  edits: true,
  subagents: true,
  guide: "add_unavailable_dates: record a date or range the user can't make (from, to, reason), or remove_id.",
  run: async (args = {}, ctx) => {
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    if (args.remove_id) {
      return removeUnavailableDates(args.remove_id) ? { result: { removed: args.remove_id }, step: "Removed an unavailable date" } : ctx.fail(`No unavailable date ${args.remove_id}.`);
    }
    const out = addUnavailableDates({ from: args.from, to: args.to, reason: args.reason });
    if (out.error) return ctx.fail(out.error);
    const conflicts = UnavailableDates.conflicts(ctx.caseData || caseData, { today: DiscoveryResponse.todayIso() }).filter(c => c.range.id === out.id);
    return { result: { added: { id: out.id, dates: UnavailableDates.rangeText(out) }, conflicts: conflicts.map(c => ({ kind: c.kind, title: c.title, date: c.date, advice: c.advice })) }, step: `Marked ${UnavailableDates.rangeText(out)} unavailable` };
  }
});
