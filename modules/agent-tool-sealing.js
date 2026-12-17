// Agent tools for Filing under seal (#631): the same check and motion as the File under seal window.
(function () {
  AgentTools.register({
    name: "check_sealing_needs",
    description: "Lists the exhibits that would expose private information if filed (designated confidential under the protective order, Social Security, account or card numbers, birth dates, a minor's name), drafts that cite them, and any requests to file under seal or redacted with their rulings.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "check_sealing_needs lists private exhibits that may need sealing or redacting before a filing, and drafts that cite them.",
    run: async () => {
      const needs = Sealing.needs(caseData, { terms: sealTerms() });
      const drafts = (caseData.drafts || []).filter(d => d.type !== "motion-to-seal")
        .map(d => ({ draft: d.title, exhibits: Sealing.warnings(caseData, d.html, { terms: sealTerms() }).map(w => w.id) })).filter(d => d.exhibits.length);
      return {
        result: { exhibits: needs.map(n => ({ exhibit: n.id, why: Sealing.reasonText(n), redactionsDrawn: n.redacted })),
          draftsCitingThem: drafts,
          requests: (caseData.sealing || []).map(r => ({ id: r.id, mode: Sealing.MODES[r.mode], exhibits: r.exhibits, status: Sealing.STATUSES[r.status] })) },
        step: { text: `${needs.length} exhibit${needs.length === 1 ? "" : "s"} with private information; ${drafts.length} draft${drafts.length === 1 ? " cites" : "s cite"} them` }
      };
    }
  });

  AgentTools.register({
    name: "draft_motion_to_seal",
    description: "Drafts a motion to file exhibits under seal, or for leave to file redacted copies, with each exhibit's reason and the court's rule, and records the request so its ruling can be tracked.",
    parameters: { type: "object", properties: {
      exhibits: { type: "array", items: { type: "string" }, description: "Exhibit ids, e.g. [\"Exhibit 4\"]" },
      mode: { type: "string", enum: ["seal", "redact"], description: "seal: file under seal; redact: file redacted copies" },
      filing: { type: "string", description: "The filing they go with (optional)" }
    }, required: ["exhibits"] },
    edits: true,
    subagents: false,
    guide: "draft_motion_to_seal drafts the motion to seal or redact the exhibits check_sealing_needs found.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = draftMotionToSeal({ exhibits: (args.exhibits || []).map(String), mode: args.mode === "redact" ? "redact" : "seal", filing: args.filing || "" });
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, draft: out.draft && out.draft.title, exhibits: out.items.map(i => i.id), request: out.request.id },
        step: { text: `Drafted ${out.draft ? out.draft.title : "the motion"} for ${out.items.map(i => i.id).join(", ")}` } };
    }
  });
})();
