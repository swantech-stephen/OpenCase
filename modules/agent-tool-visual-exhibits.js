// Agent tool: make_visual_exhibit (issue #276). The agent's way to press Download PDF / Download video in Visual
// exhibits (visual-exhibits-view.js): the chosen chronology events become slides, plus side-by-side comparisons.
(function () {
  AgentTools.register({
    name: "make_visual_exhibit",
    description: "Make a demonstrative exhibit, as Visual exhibits does: one slide per chosen chronology event (its date, what happened, " +
      "the page it cites, on a timeline), plus side-by-side comparisons of two cited pages. Saves a PDF (to file or hand up) or a video " +
      "(to play at a hearing) to the user's downloads. Nothing in the case changes.",
    parameters: {
      type: "object",
      properties: {
        events: { type: "array", items: { type: "integer" }, description: "1-based event numbers, as get_timeline lists them." },
        comparisons: {
          type: "array",
          items: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 },
          description: "Pairs of page tags to show side by side, e.g. [[\"Exhibit 2, Pg 1\", \"Exhibit 5, Pg 3\"]]."
        },
        format: { type: "string", enum: ["pdf", "video"] },
        title: { type: "string", description: "Title slide text; the case name when left out." }
      },
      required: ["format"]
    },
    edits: false,
    subagents: false,
    guide: "For a demonstrative (a timeline of key events with their evidence, or two pages side by side) as a PDF or video, make_visual_exhibit.",
    run: async (args, ctx) => {
      const facts = (args.events || []).map(n => Number(n) - 1).filter(i => (caseData.timeline || [])[i]);
      const comparisons = (args.comparisons || []).filter(p => Array.isArray(p) && p.length === 2);
      if (!facts.length && !comparisons.length) return ctx.fail("Name at least one event (get_timeline numbers them) or a comparison.");
      const bad = comparisons.flat().filter(t => !ExhibitRef.resolve(caseData, t));
      if (bad.length) return ctx.fail(`Nothing in the case matches: ${bad.join("; ")}.`);
      const out = await makeVisualExhibit({ facts, comparisons, format: args.format === "video" ? "video" : "pdf", title: args.title || "" });
      const text = `Saved ${out.fileName}: ${out.slides} slides`;
      return { result: { ok: true, ...out }, step: { text } };
    }
  });
})();
