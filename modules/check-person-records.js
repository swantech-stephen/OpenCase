// Function Module: checkPersonRecords (issue #279)
// People → Research → "Check against their testimony": the AI sets the person's saved findings against what they
// said in their deposition and answers; record-conflicts.js keeps only conflicts with real citations and exact quotes.

/** Resolves with { added, dropped, statements, findings } */
window.checkPersonRecords = async function checkPersonRecords(personId, { outside = false } = {}) {
  const person = People.list(caseData).find(p => p.id === personId);
  if (!person) throw new Error("Person not found.");
  const statements = RecordConflicts.testimony(caseData, person).length;
  const findings = RecordConflicts.findings(caseData, person).length;
  if (!findings) throw new Error(`Save some findings for ${person.name} first.`);
  if (!statements) throw new Error(`Nothing ${person.name} said is in the case yet: add their deposition (marked with the witness) or, for a party, their answers.`);
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0.1, messages: RecordConflicts.messages(caseData, person),
    response_format: { type: "json_schema", json_schema: { name: "record_conflicts", strict: true, schema: RecordConflicts.SCHEMA } }
  }, `Checking ${person.name}'s records against their testimony`);
  const reply = window.agentPool ? await agentPool.run(() => run(), { label: `Records vs testimony · ${person.name}`, group: "record-conflicts", outside }) : await run();
  const out = RecordConflicts.accept(caseData, person, reply || {});
  saveCaseState();
  return { ...out, statements, findings };
};
