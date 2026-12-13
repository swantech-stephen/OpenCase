// Agent tool: check_privilege (read-only, so Chat mode has it too). What Evidence → Privilege check shows
// (open-privilege-screen.js): exhibits that may be privileged, why, on which pages, and what was decided.
(function () {
  AgentTools.register({
    name: "check_privilege",
    edits: false,
    description: "The Privilege check: exhibits that may be privileged (attorney-client wording, work product, or counsel listed under People), " +
      "with the reasons, pages and status: open (not yet decided), withheld, redacted or cleared.",
    parameters: { type: "object", properties: { open_only: { type: "boolean", description: "Only the ones not yet decided." } } },
    guide: "Before producing, check_privilege lists exhibits that may be privileged; point out the open ones and ask the user before withhold_exhibit.",
    run: async (args) => {
      const flags = PrivilegeScreen.screen(caseData).filter(f => !args.open_only || f.status === "open");
      return {
        result: {
          flagged: flags.length,
          open: flags.filter(f => f.status === "open").length,
          exhibits: flags.slice(0, 50).map(f => ({ exhibit: f.label, status: f.status, why: PrivilegeScreen.describe(f), pages: f.pages, suggestedBasis: PrivilegeScreen.basisFor(f) })),
          note: "The user decides in Evidence → Privilege check: Withhold, Redact or Not privileged."
        }
      };
    }
  });
})();
