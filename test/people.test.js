const test = require("node:test");
const assert = require("node:assert/strict");
const People = require("../modules/people");
const { DEMO_CASES } = require("../modules/demo-cases");
const demo = () => JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));

test("people are listed once, found where they are mentioned, and proposed from the case details", () => {
  const data = demo();
  const proposals = People.fromCaseInfo(data);
  assert.ok(proposals.some(p => p.role === "Party"), JSON.stringify(proposals));
  const wolfe = proposals.find(p => p.name === "Ulric Wolfe");
  assert.deepEqual(wolfe.aliases, ["Defendant"]);
  assert.deepEqual(proposals.filter(p => p.contact === "Plaintiff").map(p => p.name), ["Penelope Porcino", "Percival Porcino", "Pip Porcino"]);
  const first = People.add(data, { ...wolfe, aliases: [...wolfe.aliases, "the wolf"] });
  assert.equal(first.added, true);
  assert.equal(People.add(data, { name: "ulric  wolfe" }).added, false);
  assert.equal(People.add(data, { name: "" }).error, "A name is needed.");
  const m = People.mentions(data, first.person);
  assert.ok(m.events.length > 0, "the chronology mentions the defendant by name");
  assert.ok(People.fromCaseInfo(data).every(p => p.name.toLowerCase() !== "ulric wolfe"));
});

test("counsel mentioned in an exhibit flags it, and the witness list and persons-with-knowledge use the list", () => {
  const data = { caseInfo: {}, timeline: [{ date: "Apr 6, 2026", event: "Maria Lopez saw the house fall." }],
    documents: [{ id: "Exhibit 1", tags: ["exhibit"], pages: [{ rawText: "Email from Sam Counsel, Esq. re: strategy" }] }, { id: "Exhibit 2", tags: ["exhibit"], pages: [{ rawText: "Invoice" }] }] };
  People.add(data, { name: "Sam Counsel", role: "Counsel" });
  People.add(data, { name: "Maria Lopez", role: "Witness", contact: "404-555-0100" });
  People.add(data, { name: "Proposed Person", role: "Witness", proposed: true });
  assert.deepEqual(People.possiblyPrivileged(data), [{ label: "Exhibit 1", counsel: ["Sam Counsel"] }]);
  assert.deepEqual(People.personsWithKnowledge(data), ["Maria Lopez, 404-555-0100 (witness): knowledge of Apr 6, 2026: Maria Lopez saw the house fall.."]);
  const html = People.witnessListHtml(data);
  assert.ok(html.includes("Maria Lopez") && !html.includes("Sam Counsel") && !html.includes("Proposed Person"));
});
