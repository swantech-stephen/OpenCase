// Agent tools for the exhibit concordance (issue #596): look up what a document is called anywhere, and record a name.
AgentTools.register({
  name: "exhibit_lookup",
  description: "Which document is their Exhibit B, Exhibit 4 to the complaint, Bates DEF000123 or trial exhibit P-4? Looks up every number and name an exhibit goes by (exhibit concordance). Leave query empty to list them all.",
  parameters: { type: "object", properties: { query: { type: "string", description: "The name or number, e.g. \"Defendant's Exhibit B\", \"DEF000123\", \"P-4\"" } } },
  edits: false,
  subagents: true,
  guide: "exhibit_lookup: find which document is \"their Exhibit B\", a Bates number or a trial exhibit number; empty query lists the whole concordance.",
  run: async (args, ctx) => {
    const q = String(args.query || "").trim();
    if (!q) {
      const rows = Concordance.rows(ctx.caseData);
      return { result: rows.length ? rows.map(Concordance.lineOf).join("\n") : "No exhibits.", step: `Listed ${rows.length} exhibit row${rows.length === 1 ? "" : "s"}` };
    }
    const hits = Concordance.lookup(ctx.caseData, q);
    if (!hits.length) return { result: `Nothing goes by "${q}". Use exhibit_alias to record what a document is called there once you know.`, step: `No exhibit called ${q}` };
    return { result: hits.slice(0, 3).map(h => `${Concordance.lineOf(h.row)} (matched ${h.why})`).join("\n"), step: `${q}: ${hits[0].row.ours.join(" / ")}` };
  }
});

AgentTools.register({
  name: "exhibit_alias",
  description: "Record another name an exhibit goes by: Exhibit A to the complaint, their Exhibit B to a motion, Deposition Exhibit 7 (exhibit concordance).",
  parameters: {
    type: "object",
    properties: {
      exhibit: { type: "string", description: "Our exhibit, e.g. \"Exhibit 3\"" },
      role: { type: "string", enum: Object.keys(Concordance.ROLES) },
      label: { type: "string", description: "What it's called there, e.g. \"Exhibit B\"" },
      where: { type: "string", description: "The filing or deposition, e.g. \"Def. Motion to Dismiss\"" }
    },
    required: ["exhibit", "label"]
  },
  edits: true,
  subagents: true,
  guide: "exhibit_alias: when a filing or deposition calls one of our exhibits by another name, record it.",
  run: async (args, ctx) => {
    const claim = ctx.claimEdit();
    if (claim) return ctx.fail(claim);
    const res = Concordance.addAlias(ctx.caseData, args.exhibit, args);
    if (res.error) return ctx.fail(res.error);
    if (typeof saveCaseState === "function") saveCaseState();
    const text = `${res.exhibit} is also ${Concordance.aliasText(res.alias)}`;
    return { result: res.already ? `Already recorded: ${text}.` : `${text}.`, step: text };
  }
});
