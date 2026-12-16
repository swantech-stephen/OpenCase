// Agent tools for the opening statement and closing argument (#543), the same as the Opening and closing window
(function () {
  AgentTools.register({
    name: "opening_closing",
    description: "Opening statement or closing argument: the saved draft with its word count and reading time, or a fresh draft built from the record (chronology, witnesses, exhibits; for the closing, each element of each claim and the evidence for it, skipping exhibits excluded or never admitted at trial). Read only.",
    parameters: { type: "object", properties: {
      kind: { type: "string", enum: ["opening", "closing"] },
      fresh: { type: "boolean", description: "Build a new draft from the record instead of reading the saved one (not saved)" },
      target: { type: "number", description: "Target length in minutes for a fresh draft" } }, required: ["kind"] },
    edits: false,
    guide: "opening_closing reads or builds the opening statement or closing argument from the record.",
    run: async (args) => {
      const s = Speeches.state(caseData)[args.kind];
      if (!s) return { result: { error: `The speech is "opening" or "closing".` } };
      if (args.fresh || !s.text.trim()) {
        const b = Speeches.build(caseData, args.kind, { target: args.target !== undefined ? args.target : s.target });
        return { result: { fresh: true, ...b, check: Speeches.CHECK } };
      }
      return { result: { saved: true, text: s.text, target: s.target, words: Speeches.words(s.text), readingTime: Speeches.readingTime(s.text), check: Speeches.CHECK } };
    }
  });
  AgentTools.register({
    name: "write_opening_closing",
    description: "Save the opening statement or closing argument: build it from the record, or save text written with the person, and set a target length in minutes.",
    parameters: { type: "object", properties: {
      kind: { type: "string", enum: ["opening", "closing"] },
      build: { type: "boolean", description: "Build it from the record (replaces the saved draft)" },
      text: { type: "string", description: "The speech to save, in the person's words" },
      target: { type: "number", description: "Target length in minutes" } }, required: ["kind"] },
    edits: true,
    guide: "write_opening_closing builds or saves the opening statement or closing argument.",
    run: async (args, ctx) => {
      if (!Speeches.KINDS.includes(args.kind)) return ctx.fail(`The speech is "opening" or "closing".`);
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const name = args.kind === "opening" ? "opening statement" : "closing argument";
      if (args.build) {
        const b = buildSpeech(args.kind, { target: args.target });
        return { result: { built: true, words: b.words, readingTime: b.readingTime, slots: b.slots, skipped: b.skipped || [], text: b.text }, step: { text: `Built the ${name} from the record` } };
      }
      const r = setSpeech(args.kind, { text: args.text, target: args.target });
      return { result: r, step: { text: `Saved the ${name}` } };
    }
  });
})();
