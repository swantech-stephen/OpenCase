// Agent tool for pre-suit notices (#668): the same suggestions, dates and notice letters as the window.
(function () {
  AgentTools.register({
    name: "presuit_notices",
    description: "Before suing a city, county, school district, the State or the federal government (a pothole, a city bus, a police car, a public hospital), or for professional malpractice: " +
      "which notice of claim or affidavit may be required (ante litem notice, government claim, notice of claim, Tort Claims Act, FTCA Standard Form 95, expert affidavit) in Georgia, California, New York, Texas, Florida, " +
      "New Jersey, Arizona, Massachusetts, Pennsylvania, Oregon, Colorado, Utah, Minnesota or Virginia, the time to give notice, the earliest and last day to sue, and a draft notice.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "PN1. Omit with rule to add one; omit both to list with suggestions." },
        rule: { type: "string", enum: ["ga-city", "ga-county", "ga-state", "ftca", "expert-affidavit", "ca-public", "ny-local", "ny-state", "tx-gov", "fl-gov", "nj-public", "az-public", "ma-public", "pa-local", "or-public", "co-public", "ut-gov", "mn-local", "va-local", "va-state"] },
        recipient: { type: "string" }, incidentOn: { type: "string" }, sentOn: { type: "string" }, method: { type: "string" },
        receivedOn: { type: "string" }, deniedOn: { type: "string" }, place: { type: "string" }, injury: { type: "string" }, amount: { type: "number" },
        done: { type: "boolean" }, draft: { type: "boolean", description: "Draft the notice letter" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For ante litem notices, a notice of claim or claim against a government (city, county, school district, State), the FTCA claim or a malpractice expert affidavit, use presuit_notices.",
    run: async (args, ctx) => {
      const view = n => ({ ...n, label: PresuitNotices.RULES[n.rule].label, cite: PresuitNotices.RULES[n.rule].cite, ...PresuitNotices.dates(n), missing: PresuitNotices.missing(n) });
      if (!args.id && !args.rule) return { result: { notices: PresuitNotices.list(caseData).map(view), suggestions: PresuitNotices.suggestions(caseData) }, step: { text: "Checked pre-suit notices" } };
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const keys = ["rule", "recipient", "incidentOn", "sentOn", "method", "receivedOn", "deniedOn", "place", "injury", "amount", "done"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      const out = args.id ? PresuitNotices.edit(caseData, args.id, fields) : PresuitNotices.add(caseData, fields);
      if (out.error) return ctx.fail(out.error);
      let drafted = null;
      if (args.draft) { drafted = draftPresuitNotice(out.notice.id); if (drafted.error) return ctx.fail(drafted.error); }
      saveCaseState();
      return { result: { ...view(out.notice), drafted, note: "Check the statutes for your claim. This is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : `${out.notice.id}: ${PresuitNotices.RULES[out.notice.rule].label}` } };
    }
  });
})();
