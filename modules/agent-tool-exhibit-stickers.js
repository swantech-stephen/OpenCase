// Agent tool for exhibit stickers and stamped trial copies (issue #566): the same functions the window's buttons call.
AgentTools.register({
  name: "exhibit_stickers",
  description: "Mark the trial exhibits: print exhibit stickers (P-1, P-2 … with the case number) on a label sheet, or download each trial exhibit stamped with its exhibit number on the first page (and Bates-style page numbers), named by trial number. Without an action, lists what would be printed.",
  parameters: { type: "object", properties: {
    action: { type: "string", enum: ["", "print", "download"], description: "print the sticker sheet, or download the stamped copies" },
    sheet: { type: "string", enum: ["5160", "5163", "5167"], description: "Label sheet (Avery number)" },
    each: { type: "number", description: "Stickers per exhibit (e.g. 2 for the original and the judge's copy)" },
    page_numbers: { type: "boolean", description: "Also number every page of the stamped copies" }
  } },
  edits: false,
  subagents: false,
  guide: "exhibit_stickers: print exhibit stickers or download the trial exhibits stamped with their numbers.",
  run: async (args = {}, ctx) => {
    const c = ctx.caseData || caseData;
    const list = TrialExhibits.list(c);
    if (!list.length) return ctx.fail("No trial exhibits are picked yet. Pick them in Motions & trial → Trial exhibits.");
    const stickers = ExhibitStickers.stickers(c, { each: args.each });
    const result = { exhibits: list.map(t => ({ number: t.label, exhibit: t.ex.id })), stickers: stickers.length, firstPageStamp: ExhibitStickers.stampFor(c, list[0].label, 0, { pageNumbers: !!args.page_numbers }) };
    if (args.action === "print") { result.printed = printExhibitStickers({ sheet: args.sheet, each: args.each }); return { result, step: `Printing ${stickers.length} exhibit sticker(s)` }; }
    if (args.action === "download") { const out = await downloadStampedTrialExhibits({ pageNumbers: !!args.page_numbers }); result.downloaded = out && { file: out.name, count: out.count }; return { result, step: `Downloaded ${out ? out.count : 0} stamped exhibit(s)` }; }
    return { result, step: `${list.length} trial exhibit(s) to mark` };
  }
});
