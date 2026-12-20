// Agent tool: the same as Phone apps → Case card → Update the case card on my phones (#1168)
(function () {
  AgentTools.register({
    name: "send_case_card_to_phone",
    description: "Update the Case card phone app: send the case number, court, judge, each side's lawyer with phone and email, the next dates and deadlines, and who's who to the person's phones, kept there for no signal.",
    parameters: { type: "object", properties: {} },
    edits: false,
    subagents: false,
    guide: "send_case_card_to_phone refreshes the read-only Case card on the person's phones.",
    run: async (args, ctx) => {
      const out = await sendCaseCardToPhone();
      if (out.error) return ctx.fail(out.error);
      return { result: { phones: out.phones, dates: out.card.dates.length, people: out.card.people.length, note: out.phones ? "Each phone picks it up the next time it has signal." : "No phone has the Case card yet: add it in Phone apps." },
        step: { text: `Sent the case card to ${out.phones} phone${out.phones === 1 ? "" : "s"}` } };
    }
  });
})();
