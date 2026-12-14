// Agent tool: clip_recording. What the Clip row under a recording in the page viewer does (clip-recording.js):
// records part of a recording, with the transcript's captions drawn in, as a new exhibit with a certificate.
(function () {
  AgentTools.register({
    name: "clip_recording",
    description: "Clips part of an audio or video exhibit into a new exhibit, with captions from its transcript drawn in and a certificate " +
      "naming the source file, its checksum and the start and end times. Recording takes as long as the clip plays (at most 10 minutes).",
    parameters: {
      type: "object",
      required: ["exhibit", "start", "end"],
      properties: {
        exhibit: { type: "string", description: "The recording's exhibit id, e.g. \"Exhibit 7\"." },
        start: { type: "string", description: "Where the clip starts, like 1:05." },
        end: { type: "string", description: "Where the clip ends, like 1:35." },
        captions: { type: "boolean", description: "Draw the transcript's captions in (default true when there is a transcript)." }
      }
    },
    edits: true,
    subagents: false,
    guide: "clip_recording makes a captioned clip of a recording exhibit as a new exhibit; tell the user its exhibit id and that the certificate is saved on it.",
    run: async (args, ctx) => {
      const ex = CaseDocs.exhibits(caseData).find(x => x.id.toLowerCase() === String(args.exhibit || "").trim().toLowerCase());
      if (!ex) return ctx.fail(`No exhibit called "${args.exhibit}".`);
      const pageIndex = ex.pages.findIndex(p => p.media);
      if (pageIndex < 0) return ctx.fail(`${ex.id} isn't a recording.`);
      const start = AvClip.parseClock(args.start), end = AvClip.parseClock(args.end);
      const r = AvClip.range(start, end, ex.pages[pageIndex].media.duration);
      if (r.error) return ctx.fail(r.error);
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      const out = await makeClip(ex, { pageIndex, start: r.start, end: r.end, captions: args.captions !== false });
      return {
        result: { exhibit: out.exhibit.id, fileName: out.fileName, captions: out.captions, certificate: out.certificate },
        step: { text: `Clipped ${ex.id} ${AvClip.clock(r.start)}–${AvClip.clock(r.end)} as ${out.exhibit.id}${out.captions ? ` with ${out.captions} captions` : ""}` }
      };
    }
  });
})();
