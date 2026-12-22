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
  assert.deepEqual(People.personsWithKnowledge(data), ["Maria Lopez, 404-555-0100 (witness): knowledge of Apr 6, 2026: Maria Lopez saw the house fall."]);
  const html = People.witnessListHtml(data);
  assert.ok(html.includes("Maria Lopez") && !html.includes("Sam Counsel") && !html.includes("Proposed Person"));
});

test("a new person gets a known role or Other, aliases from a comma list, and trimmed fields", () => {
  const data = {};
  const { person } = People.add(data, { name: "  Ann   Lee ", role: "Wizard", aliases: "Annie; A. Lee, ", notes: "x".repeat(600) });
  assert.equal(person.name, "Ann Lee");
  assert.equal(person.role, "Other");
  assert.deepEqual(person.aliases, ["Annie", "A. Lee"]);
  assert.equal(person.notes.length, 500);
  assert.equal(People.add(data, { name: "annie" }).person, person, "an alias finds the same person");
  assert.deepEqual(People.kept(data), [person]);
});

test("names are matched as whole words, ignoring case and punctuation, and short aliases are skipped", () => {
  const person = { name: "Bo", aliases: ["Robert O'Neil", "Bob"] };
  assert.deepEqual(People.needles(person), ["robert o neil", "bob"]);
  const data = { timeline: [
    { date: "2026-01-02", event: "ROBERT O'NEIL signed the lease." },
    { date: "2026-01-03", event: "Bobby called." },
    { date: "2026-01-04", event: "Called Bob, no answer." }
  ] };
  assert.deepEqual(People.mentions(data, person).events.map(e => e.number), [1, 3]);
});

test("discovery mentions say whose request it is and count each side's own numbers", () => {
  const data = { partyRole: "plaintiff", interrogatories: [
    { servedBy: "PLAINTIFF", text: "Identify Carl Diaz." },
    { servedBy: "DEFENDANT", text: "State what you saw.", response: "Carl Diaz was there." },
    { servedBy: "PLAINTIFF", number: 7, text: "Describe Carl Diaz's role." }
  ] };
  const labels = People.mentions(data, { name: "Carl Diaz" }).discovery.map(d => d.label);
  assert.equal(labels.length, 3);
  assert.ok(labels.includes("Their Interrogatory 1"), labels.join());
  assert.deepEqual(labels, ["Our Interrogatory 1", "Their Interrogatory 1", "Our Interrogatory 7"]);
});

test("serve-on counsel is proposed only when the name looks like a lawyer", () => {
  const lawyer = People.fromCaseInfo({ caseInfo: { serveOnName: "Wendy Wolf, Esq.", serveOnAddress: "1 Main St\nAtlanta, GA" } });
  assert.deepEqual(lawyer.map(p => [p.name, p.role, p.contact]), [["Wendy Wolf", "Counsel", "1 Main St, Atlanta, GA"]]);
  assert.deepEqual(People.fromCaseInfo({ caseInfo: { serveOnName: "John Smith" } }), []);
  const two = People.fromCaseInfo({ caseInfo: { defendant: "Acme LLC and Bob Roe" } });
  assert.deepEqual(two.map(p => p.name), ["Acme LLC", "Bob Roe"]);
  assert.ok(two.every(p => p.aliases.length === 0), "with two defendants neither is just 'Defendant'");
});

test("the witness list escapes names and marks experts; notes win over the chronology", () => {
  const data = {};
  People.add(data, { name: "<Dr> Smith", role: "Expert", notes: "Structural cause" });
  const html = People.witnessListHtml(data);
  assert.ok(html.includes("&lt;Dr&gt; Smith") && !html.includes("<Dr>"));
  assert.ok(html.includes("Expert (expert)") && html.includes("Structural cause"));
  assert.deepEqual(People.personsWithKnowledge(data), ["<Dr> Smith (expert): Structural cause."]);
});

test("a person is found by last name alone (Ms. Diaz, DIAZ:) and as 'Diaz, Carol', unless someone else shares it", () => {
  const cd = { caseInfo: {}, timeline: [{ date: "", event: "Ms. Diaz called the office." }, { date: "", event: "DIAZ, CAROL signed the lease." }, { date: "", event: "Bob Lee paid." }],
    people: [{ id: "a", name: "Carol Diaz", aliases: [] }, { id: "b", name: "Bob Lee", aliases: [] }, { id: "c", name: "Acme Roofing LLC", aliases: [] }] };
  assert.deepEqual(People.mentions(cd, cd.people[0]).events.map(e => e.number), [1, 2]);
  assert.ok(!People.needles(cd.people[2], cd).includes("llc"), "a company isn't found by its last word");
  cd.people.push({ id: "d", name: "Dan Diaz", aliases: [] });
  assert.deepEqual(People.mentions(cd, cd.people[0]).events.map(e => e.number), [2], "two Diazes: the last name alone could be either");
});

test("where a person is mentioned follows the text as it changes", () => {
  const data = { caseInfo: {}, people: [], exhibits: [{ id: "Exhibit 1", pages: [{ rawText: "Signed by Carol Diaz." }, { rawText: "Nothing here." }] }], timeline: [{ date: "2026-01-02", event: "The roof leaked." }], interrogatories: [{ text: "Identify the adjuster.", response: "" }] };
  const { person } = People.add(data, { name: "Carol Diaz", role: "Witness" });
  assert.deepEqual(People.mentions(data, person).exhibits, [{ label: "Exhibit 1", pages: [1] }]);
  assert.equal(People.mentions(data, person).events.length, 0);
  // the same page, fact and answer objects, with new text
  data.exhibits[0].pages[0].rawText = "Signed by someone else.";
  data.exhibits[0].pages[1].rawText = "Ms. Diaz inspected the roof.";
  data.timeline[0].event = "Carol Diaz inspected the roof.";
  data.interrogatories[0].response = "Diaz, Carol.";
  const m = People.mentions(data, person);
  assert.deepEqual(m.exhibits, [{ label: "Exhibit 1", pages: [2] }]);
  assert.equal(m.events.length, 1);
  assert.equal(m.discovery.length, 1);
  // a second person on the same pages isn't answered from the first one's lookup
  const other = People.add(data, { name: "Someone Else", role: "Witness" }).person;
  assert.deepEqual(People.mentions(data, other).exhibits, [{ label: "Exhibit 1", pages: [1] }]);
});

test("the agent's people list is cut to the first few mentions with a count, and whole for one person by name", () => {
  const data = { caseInfo: {}, people: [], exhibits: Array.from({ length: 30 }, (_, e) => ({ id: `Exhibit ${e + 1}`, pages: [{ rawText: "Signed by Carol Diaz." }] })),
    timeline: Array.from({ length: 40 }, () => ({ date: "2026-01-02", event: "Carol Diaz inspected the roof." })) };
  People.add(data, { name: "Carol Diaz", role: "Witness", aliases: ["the adjuster"] });
  People.add(data, { name: "Dan Ortiz", role: "Witness" });
  const all = People.forAgent(data);
  assert.equal(all.length, 2);
  assert.equal(all[0].mentionedIn.exhibits.length, 9);
  assert.match(all[0].mentionedIn.exhibits[8], /^and 22 more \(ask for this person by name/);
  assert.deepEqual(all[0].mentionedIn.counts, { exhibits: 30, facts: 40, discovery: 0 });
  assert.deepEqual(all[1].mentionedIn, { exhibits: [], facts: [], discovery: [], counts: { exhibits: 0, facts: 0, discovery: 0 } });
  // by name, or by part of a name or an alias: everything
  for (const q of ["Carol Diaz", "diaz", "Adjuster"]) {
    const one = People.forAgent(data, q);
    assert.equal(one.length, 1, q);
    assert.equal(one[0].mentionedIn.exhibits.length, 30);
    assert.equal(one[0].mentionedIn.facts.length, 40);
  }
  assert.deepEqual(People.forAgent(data, "nobody"), []);
});

test("asking the agent's list for 'Person 1' gives that person, not Person 10 to 19, and a long list is counts only", () => {
  const data = { caseInfo: {}, people: [], exhibits: [{ id: "Exhibit 1", pages: [{ rawText: Array.from({ length: 40 }, (_, i) => `Person ${i} signed.`).join(" ") }] }], timeline: [] };
  for (let i = 0; i < 40; i++) People.add(data, { name: `Person ${i}`, role: "Witness" });
  assert.deepEqual(People.forAgent(data, "Person 1").map(p => p.name), ["Person 1"]);
  assert.equal(People.forAgent(data, "Person 1")[0].mentionedIn.exhibits[0], "Exhibit 1, Pg 1");
  const all = People.forAgent(data);
  assert.equal(all.length, 40);
  assert.match(all[5].mentionedIn.exhibits[0], /^and 1 more/);
  assert.equal(all[5].mentionedIn.counts.exhibits, 1);
});

test("the kept answers follow a renamed person, a new alias, a new person with the same last name, and changed text", () => {
  const data = { caseInfo: {}, people: [], exhibits: [{ id: "Exhibit 1", pages: [{ rawText: "Ms. Diaz signed the report." }, { rawText: "The adjuster called on Monday." }] }],
    timeline: [{ date: "2026-01-02", event: "Carol Diaz inspected the roof.", response: "" }], documentRequests: [{ text: "All letters from Ortiz.", response: "" }] };
  const { person } = People.add(data, { name: "Carol Diaz", role: "Witness" });
  const pages = () => (People.mentions(data, person).exhibits[0] || { pages: [] }).pages;
  assert.deepEqual(pages(), [1]);
  assert.deepEqual(pages(), [1]);                                  // asked again: the same answer
  person.aliases = ["the adjuster"];                               // a new alias
  assert.deepEqual(pages(), [1, 2]);
  person.name = "Carol Ortiz";                                     // renamed: Diaz no longer finds her, Ortiz does
  assert.deepEqual(pages(), [2]);
  assert.equal(People.mentions(data, person).events.length, 0);
  assert.equal(People.mentions(data, person).discovery.length, 1);
  People.add(data, { name: "Dan Ortiz", role: "Witness" });         // two Ortizes: the last name alone isn't hers any more
  assert.equal(People.mentions(data, person).discovery.length, 0);
  data.timeline[0].response = "Admitted that Carol Ortiz was there.";   // the same fact, a new response
  assert.equal(People.mentions(data, person).events.length, 1);
  data.exhibits[0].pages[1].textExtract = "Carol Ortiz";            // another text field of the same page
  person.aliases = [];
  assert.deepEqual(pages(), [2]);
});

test("asking where everyone is mentioned a second time reads the kept answers", () => {
  const data = { caseInfo: {}, people: [], timeline: [],
    exhibits: Array.from({ length: 120 }, (_, e) => ({ id: `Exhibit ${e + 1}`, pages: Array.from({ length: 5 }, (_, p) => ({ rawText: `Page ${p + 1}. ` + Array.from({ length: 40 }, (_, k) => `Person ${(e + k) % 50} sent the estimate to Person ${(e + k + 7) % 50}.`).join(" ") })) })) };
  for (let i = 0; i < 50; i++) People.add(data, { name: `Person ${i}`, role: "Witness" });
  const all = () => People.list(data).map(p => People.mentions(data, p).exhibits.length);
  let t = Date.now();
  const first = all();
  const cold = Date.now() - t;
  t = Date.now();
  const again = all();
  const warm = Date.now() - t;
  assert.deepEqual(again, first);
  assert.ok(first.every(n => n > 0));
  // The second pass does no searching: well under the first, with room for a busy machine
  assert.ok(warm < Math.max(60, cold * 0.6), `first ${cold} ms, again ${warm} ms`);
});
