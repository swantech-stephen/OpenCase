// Agent tools for expert witnesses (issue #318), the same as the Experts window (open-experts.js).
(function () {
  AgentTools.register({
    name: "list_experts",
    description: "Reads the experts on both sides: field, report, opinions (with the claim elements they go to), what they relied on, fees, disclosure dates, what's missing, and for each the earlier testimony found in the case file.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_experts shows both sides' experts, their opinions and earlier testimony in the case file.",
    run: async () => {
      const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      return { result: { ok: true, deadlines: Experts.deadlines(caseData), missing: Experts.gaps(caseData, today).map(g => g.text),
        experts: Experts.list(caseData).map(x => ({ id: x.id, name: Experts.nameOf(caseData, x), side: x.side, field: x.field,
          report: x.report ? journalExhibitLabel(x.report) : "", cv: x.cv ? journalExhibitLabel(x.cv) : "", disclosedOn: x.disclosedOn,
          opinions: x.opinions.map(o => ({ text: o.text, elements: o.elements.map(expertElementLabel) })), reliedOn: x.reliedOn, fees: x.feeRate,
          earlierTestimony: Experts.earlierTestimony(caseData, x) })) } };
    }
  });

  AgentTools.register({
    name: "record_expert",
    description: "Records an expert from their report or disclosure, like Add an expert in the Experts window: name, side, field, the report and CV exhibits, " +
      "each opinion (with the claim elements it goes to, as 'Count 1 element 2'), what they relied on and fees. Give id to update one. Only record what the documents say.",
    parameters: { type: "object", properties: {
      id: { type: "string" }, name: { type: "string" }, side: { type: "string", enum: ["ours", "theirs"] }, field: { type: "string" },
      report: { type: "string", description: "Exhibit with the report, such as Exhibit 7" }, cv: { type: "string" },
      reportOn: { type: "string" }, disclosedOn: { type: "string" },
      opinions: { type: "array", items: { type: "object", properties: { text: { type: "string" }, elements: { type: "array", items: { type: "string" } } }, required: ["text"] } },
      reliedOn: { type: "array", items: { type: "string" } }, feeRate: { type: "string" } } },
    edits: true,
    guide: "record_expert records an expert's opinions and reliance from their report; link each opinion to the claim elements it goes to.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const fields = { ...args };
      for (const k of ["report", "cv"]) {
        if (!args[k]) continue;
        const ex = CaseDocs.exhibits(caseData).find(x => String(x.id).toLowerCase() === String(args[k]).trim().toLowerCase());
        if (!ex) return ctx.fail(`No ${args[k]} in the case.`);
        fields[k] = journalExhibitUid(ex);
      }
      if (Array.isArray(args.opinions)) {
        fields.opinions = args.opinions.map(o => ({ text: o.text, elements: (o.elements || []).map(ref => CaseBoard.resolveRef(caseData, ref)).filter(r => r && r.type === "element").map(r => r.key) }));
      }
      const out = saveExpert(fields);
      if (out.error) return ctx.fail(out.error);
      const linked = linkExpertOpinions(out.expert.id).linked || 0;
      return { result: { ok: true, id: out.expert.id, linked }, step: { text: `Expert ${Experts.nameOf(caseData, out.expert)}: ${out.expert.opinions.length} opinions${linked ? `, ${linked} linked on the case board` : ""}` } };
    }
  });
})();
