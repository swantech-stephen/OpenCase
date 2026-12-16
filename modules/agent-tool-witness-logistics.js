// Agent tools for witness logistics (issue #555), the same as the Witness logistics window (open-witness-logistics.js).
(function () {
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  AgentTools.register({
    name: "witness_call_sheet",
    description: "Reads the witness plan for trial: each witness's day, order, start time, minutes, whether they come on their own or by subpoena, what they bring, and flags such as not confirmed, no subpoena or no contact.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "witness_call_sheet shows who is coming to trial and when, with anyone not confirmed flagged.",
    run: async () => {
      const sheet = WitnessLogistics.callSheet(caseData, { today: today() });
      return { result: { ok: true, trial: WitnessLogistics.read(caseData), days: sheet.map(d => ({ day: d.day, unconfirmed: d.unconfirmed,
        witnesses: d.witnesses.map(w => ({ name: w.name, role: w.role, start: w.start, minutes: w.minutes, attendance: w.attendance, bring: w.bring, needs: w.needs, confirmedOn: w.confirmedOn, flags: w.flags.map(f => f.text) })) })) } };
    }
  });

  AgentTools.register({
    name: "plan_witness",
    description: "Sets a trial witness's logistics, like Witness logistics: whether they come on their own or need a subpoena, the day, calling order, minutes on the stand, contact, availability, what to bring, interpreter or accessibility needs, and when they confirmed. The person must be in People. Can also draft their letter.",
    parameters: { type: "object", properties: {
      name: { type: "string", description: "The witness's name as in People" },
      attendance: { type: "string", enum: Object.keys(WitnessLogistics.ATTENDANCE) },
      subpoenaId: { type: "string" }, day: { type: "string", description: "YYYY-MM-DD" },
      order: { type: "number" }, minutes: { type: "number" }, contact: { type: "string" }, availability: { type: "string" },
      bring: { type: "array", items: { type: "string" } }, needs: { type: "string" },
      confirmedOn: { type: "string", description: "YYYY-MM-DD; only when the user says the witness confirmed" },
      draft_letter: { type: "boolean", description: "Also draft the letter to this witness" } }, required: ["name"] },
    edits: true,
    guide: "plan_witness sets a trial witness's day, order, attendance and what they bring; draft_letter writes them a plain letter.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const { name, draft_letter: letter, ...fields } = args;
      const out = planWitness(name, fields);
      if (out.error) return ctx.fail(out.error);
      if (letter) draftWitnessLetter(name);
      return { result: { ok: true, witness: out.row.name, flags: WitnessLogistics.flags(caseData, out.row, today()).map(f => f.text), letter: !!letter },
        step: { text: `Witness plan for ${out.row.name}${letter ? " and a letter" : ""}` } };
    }
  });
})();
