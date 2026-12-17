// Agent tool for Who represents whom (#632): the same notice and record as the window.
(function () {
  AgentTools.register({
    name: "draft_counsel_notice",
    description: "Drafts our notice of appearance (pro se or a lawyer), substitution of counsel or notice of withdrawal, or records that the other side has a new lawyer or now represents themselves, which updates who certificates of service go to. Shows who represents each side now when called with no change.",
    parameters: { type: "object", properties: {
      side: { type: "string", enum: ["ours", "theirs"] },
      kind: { type: "string", enum: ["appearance", "substitution", "withdrawal"] },
      proSe: { type: "boolean", description: "The party represents themselves" },
      name: { type: "string", description: "The lawyer's name" }, bar: { type: "string" }, firm: { type: "string" },
      address: { type: "string" }, phone: { type: "string" }, email: { type: "string" },
      effective: { type: "string", description: "YYYY-MM-DD" }
    } },
    edits: true,
    subagents: false,
    guide: "draft_counsel_notice drafts a notice of appearance, substitution or withdrawal, or records the other side's new lawyer.",
    run: async (args, ctx) => {
      const line = e => (e.proSe ? "representing themselves" : [e.name, e.firm].filter(Boolean).join(", ") || "not set");
      if (!args.kind) return { result: { ours: line(Counsel.current(caseData, "ours")), theirs: line(Counsel.current(caseData, "theirs")) }, step: { text: "Checked who represents each side" } };
      if (!args.proSe && args.kind !== "withdrawal" && !String(args.name || "").trim()) return ctx.fail("Give the lawyer's name, or proSe: true.");
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.side === "theirs") {
        const e = recordTheirCounsel(args);
        return { result: { ok: true, recorded: Counsel.KINDS[e.kind], serveOn: caseData.caseInfo.serveOnName }, step: { text: `Recorded the other side's ${Counsel.KINDS[e.kind].toLowerCase()}` } };
      }
      const out = draftCounselNotice(args);
      return { result: { ok: true, draft: out.draft && out.draft.title, note: "Mark it filed in Who represents whom once it's filed, to update the signature block." }, step: { text: `Drafted ${out.draft ? out.draft.title : "the notice"}` } };
    }
  });
})();
