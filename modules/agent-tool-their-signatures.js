// Agent tool for Signatures, oath and service (#635): the same check as the Discovery deficiencies window.
(function () {
  AgentTools.register({
    name: "check_their_signatures",
    description: "Checks their discovery responses for a missing signature, interrogatory answers not verified under oath, or no dated certificate of service, with the rule for each. Missing ones go into the deficiency letter.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "check_their_signatures lists their discovery responses that are unsigned, unverified or have no dated certificate of service.",
    run: async () => {
      const list = TheirSignatures.review(caseData, { law: docLawId() });
      const open = list.filter(r => r.flags.length && !r.resolved);
      return {
        result: { responses: list.length,
          missing: open.map(r => ({ document: r.label, problems: r.flags.map(f => `${f.text}${f.rule ? ` (${f.rule})` : ""}`) })),
          fine: list.filter(r => !r.flags.length).map(r => r.label) },
        step: { text: list.length ? `Checked ${list.length} of their response${list.length === 1 ? "" : "s"} for signatures, oath and service: ${open.length} missing something` : "None of their responses to our requests are in the case" }
      };
    }
  });
})();
