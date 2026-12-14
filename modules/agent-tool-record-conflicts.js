// Agent tool: check_person_records. What People → Research → "Check against their testimony" does
// (check-person-records.js): a person's saved findings against what they said under oath or in their answers.
(function () {
  AgentTools.register({
    name: "check_person_records",
    description: "Checks a person's saved public-record and social findings (People → Research) against what they said in their deposition " +
      "and, for a party, their discovery answers. Keeps only conflicts quoted word for word, saved on the person.",
    parameters: {
      type: "object", required: ["person"],
      properties: { person: { type: "string", description: "The person's name as in People." } }
    },
    edits: true,
    guide: "check_person_records sets a person's saved findings against their testimony; report each conflict with both citations.",
    run: async (args, ctx) => {
      const want = String(args.person || "").trim().toLowerCase();
      const person = People.list(caseData).find(p => String(p.name || "").toLowerCase() === want) || People.list(caseData).find(p => String(p.name || "").toLowerCase().includes(want));
      if (!want || !person) return ctx.fail(`No one called "${args.person}" in People.`);
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      let out;
      try { out = await checkPersonRecords(person.id, { outside: ctx.inPool }); } catch (err) { return ctx.fail(err.message); }
      const byId = id => (person.records || []).find(r => r.id === id) || {};
      return {
        result: { person: person.name, conflicts: out.added.map(c => ({ said: `${c.statement}: “${c.statementQuote}”`, record: `${byId(c.findingId).title}: “${c.findingQuote}”`, why: c.why })), leftOut: out.dropped },
        step: { text: `Checked ${person.name}'s ${out.findings} findings against ${out.statements} statements: ${out.added.length} conflict${out.added.length === 1 ? "" : "s"}` }
      };
    }
  });
})();
