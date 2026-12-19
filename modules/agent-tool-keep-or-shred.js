// Agent tool for Keep or shred, the same as Records → Keep or shred (#1122)
(function () {
  AgentTools.register({
    name: "keep_or_shred",
    description: "How long to keep records and what can be shredded: shows each kind of record (money lines, mileage, pay periods, ended contracts, " +
      "equipment, cancelled insurance, pesticide, sales, program payments) older than the years the user keeps it, sets a keep period, " +
      "puts a hold on during a dispute, or logs records as shredded or archived. Never deletes anything and never says how long the law requires.",
    parameters: { type: "object", properties: {
      set_years: { type: "object", description: "Keep periods to set, like { \"money\": 7 }; 0 or blank means keep. Only periods the user gave.", additionalProperties: { type: "number" } },
      hold: { type: "boolean", description: "Turn the hold on (a dispute is open or expected) or off" },
      hold_note: { type: "string", description: "What the hold is about" },
      log_cleared: { type: "object", description: "Log records as cleared", properties: {
        kind: { type: "string", enum: ["money", "mileage", "payroll", "contracts", "equipment", "insurance", "pesticide", "sales", "programs"] },
        through: { type: "string", description: "Records dated on or before this date (YYYY-MM-DD)" },
        how: { type: "string", enum: ["shredded", "archived", "moved", "deleted"] } } } } },
    edits: true,
    guide: "keep_or_shred shows records past the user's own keep periods, sets periods and a hold, and logs what was shredded; it never picks a period for them.",
    run: async (args, ctx) => {
      const changing = args.set_years || args.hold != null || args.hold_note != null || args.log_cleared;
      if (changing) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const done = [];
      for (const [k, v] of Object.entries(args.set_years || {})) { const r = KeepOrShred.setYears(caseData, k, v); if (r.error) return ctx.fail(r.error); done.push(`${k}: ${v || "keep"}`); }
      if (args.hold != null || args.hold_note != null) { const p = KeepOrShred.read(caseData); KeepOrShred.setHold(caseData, args.hold != null ? args.hold : p.hold, args.hold_note); done.push(`hold ${KeepOrShred.read(caseData).hold ? "on" : "off"}`); }
      if (args.log_cleared) { const r = KeepOrShred.logCleared(caseData, args.log_cleared); if (r.error) return ctx.fail(r.error); done.push(`logged ${r.entry.kind} through ${r.entry.through}`); }
      if (changing) saveCaseState();
      const s = KeepOrShred.status(caseData, { farm: keepOrShredFarm() });
      return { result: { ...s, changed: done }, step: `${done.length ? `${done.join(", ")}. ` : ""}${KeepOrShred.summaryText(s)}` };
    }
  });
})();
