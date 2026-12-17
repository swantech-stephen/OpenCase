// Agent tool for Before you send (#619): the same check as the Before you send window. Read-only.
(function () {
  AgentTools.register({
    name: "check_outgoing_letter",
    description: "Checks a letter or email to the other side before it is sent: flags sentences that admit a fact, read as a threat, give a settlement figure not marked as a settlement communication, mention their insurance, share private advice or strategy, or are heated, each with why and a calmer rewrite. Read-only; nothing is sent.",
    parameters: { type: "object", properties: {
      text: { type: "string", description: "The full letter or email." },
      compare_with_case: { type: "boolean", description: "Also compare it with the case's facts using the model (default true)." } }, required: ["text"] },
    edits: false,
    guide: "check_outgoing_letter reviews a letter to the other side before sending; show each flag with its rewrite and let the person decide.",
    run: async (args, ctx) => {
      if (!String(args.text || "").trim()) return ctx.fail ? ctx.fail("Give the letter's text.") : { error: "Give the letter's text." };
      const r = await checkOutgoingLetter(args.text, { ai: args.compare_with_case !== false, outside: !!(ctx && ctx.inPool) });
      return {
        result: { summary: r.summary, flags: r.flags.map(f => ({ kind: f.label, sentence: f.sentence, why: f.why, rewrite: f.rewrite || "(leave it out)" })), ...(r.aiError ? { note: `The AI comparison didn't run (${r.aiError}); these are the built-in checks.` } : {}) },
        step: { text: `Checked the letter: ${r.summary}` }
      };
    }
  });
})();
