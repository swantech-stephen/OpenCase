const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/fact-kind");

const story = 'On March 3, 2025 Bob Ray came to my house and took my car from the driveway. He said "it is mine now". I felt robbed.\n\nTwo days later I paid $300 for a rental car.';

test("an entry is plain, atomic or testimony, and testimony gets an id", () => {
  const t = { event: story };
  assert.equal(F.kindOf(t), "");
  assert.equal(F.setKind(t, "testimony"), "testimony");
  assert.ok(t.tid);
  assert.equal(F.setKind(t, "nonsense"), "");
  assert.equal(F.kindOf({ kind: "atomic" }), "atomic");
  assert.equal(F.kindOf("a string entry"), "");
});

test("a long account is read in parts that break at paragraphs and sentences, losing nothing", () => {
  assert.deepEqual(F.parts(story), [story]);
  const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}. ${"Something happened that day. ".repeat(8)}`).join("\n\n");
  const parts = F.parts(long);
  assert.ok(parts.length > 3);
  assert.ok(parts.every(p => p.length <= F.PART_SIZE * 1.5));
  for (let i = 1; i <= 40; i++) assert.ok(parts.some(p => p.includes(`Paragraph ${i}.`)));
  assert.ok(parts.every(p => /[.!?]$/.test(p)));
  assert.deepEqual(F.parts(""), []);
});

test("the request drafts like a trial lawyer: one thing, definite, names, no guesses, with a worked example", () => {
  const m = F.messages(story, { speaker: "ANN LEE", otherSide: "BOB RAY", known: ["Bob Ray owns a tow truck."] });
  const sys = m[0].content;
  assert.match(sys, /ONE thing per fact/);
  assert.match(sys, /Break an event into its steps/);
  assert.match(sys, /on more than one occasion/);
  assert.match(sys, /No speculation/);
  assert.match(sys, /Names, never pronouns/);
  assert.match(sys, /Conduct, not feelings or labels/);
  assert.match(sys, /EXAMPLE \(a different case\)/);
  assert.match(sys, /no legal advice/);
  // The caption's capitals read as a name, and "I" is tied to it
  assert.match(sys, /"I", "me" and "my" mean Ann Lee/);
  assert.match(sys, /The other side, who will answer these, is Bob Ray/);
  assert.ok(m[1].content.includes("Already in the chronology:\n- Bob Ray owns a tow truck."));
  assert.ok(m[1].content.endsWith(story));
});

test("plain checks catch what makes a fact easy to deny, and pass a tight one", () => {
  const notes = f => F.lint(f).join(" | ");
  assert.match(notes("The cameras would have seen Ann Lee walking around the carport with seeds (getting them out of the car etc.)."), /guesses or hedges/);
  assert.match(notes("The cameras would have seen Ann Lee walking around the carport with seeds (getting them out of the car etc.)."), /vague wording/);
  assert.match(notes("The cameras would have seen Ann Lee walking around the carport with seeds (getting them out of the car etc.)."), /parentheses/);
  assert.match(notes("Carol Lee saw Ann Lee, and Ann Lee showed her the seeds."), /states two things/);
  assert.match(notes("Carol Lee saw Ann Lee, and Ann Lee showed her the seeds."), /pronoun/);
  assert.match(notes("I told Bob Ray about the leak."), /use the name/);
  assert.deepEqual(F.lint("Ann Lee and Carol Lee walked the property on more than one occasion."), []);
  assert.deepEqual(F.lint("Carol Lee saw Ann Lee plant seeds at the property."), []);
  assert.deepEqual(F.lint("Security cameras were installed at the house."), []);
  // Words inside a quotation are the speaker's own
  assert.deepEqual(F.lint('Bob Ray said, "it is mine now and I would take it again" on March 3, 2025.'), []);
});

test("drafts with problems go back for review with each problem named; clean drafts don't", () => {
  assert.equal(F.reviseMessages(story, [{ event: "Bob Ray took the car from the driveway on March 3, 2025.", quote: "took my car from the driveway" }]), null);
  const m = F.reviseMessages(story, [
    { event: "Bob Ray came to the house and he took the car.", quote: "came to my house and took my car", date: "2025-03-03" },
    { event: "Ann Lee paid $300 for a rental car.", quote: "I paid $300 for a rental car" }
  ], { speaker: "Ann Lee", otherSide: "Bob Ray" });
  assert.match(m[0].content, /senior lawyer reviewing a junior's draft/);
  assert.match(m[0].content, /ONE thing per fact/);
  assert.match(m[1].content, /1\. Bob Ray came to the house and he took the car\.\n   quote: came to my house and took my car\n   date: 2025-03-03\n   PROBLEMS: .*pronoun.*states two things/);
  assert.match(m[1].content, /2\. Ann Lee paid \$300 for a rental car\.\n   quote: I paid \$300 for a rental car\n   \(no problems\)/);
});

test("quotes lose stray quotation marks, 'Admit that' is dropped, a leftover problem is noted, and gaps are gathered", () => {
  const facts = F.clean({ facts: [
    { date: "", fact: "admit that Bob Ray came to Ann Lee's house.", quote: '"Bob Ray came to my house"' },
    { date: "", fact: "Bob Ray would have taken the car.", quote: "took my car" }
  ] }, story);
  assert.equal(facts[0].event, "Bob Ray came to Ann Lee's house.");
  assert.equal(facts[0].quote, "Bob Ray came to my house");
  assert.equal(facts[0].notes, undefined);
  assert.match(facts[1].notes.join(), /guesses or hedges/);
  assert.deepEqual(F.gapsOf([{ gaps: ["What time on March 3?", " What time on March 3? "] }, null, { gaps: ["Who else was there?"] }]), ["What time on March 3?", "Who else was there?"]);
  const t = { event: story, kind: "testimony" };
  F.suggest(t, facts, ["What time on March 3?"]);
  assert.deepEqual(t.atomGaps, ["What time on March 3?"]);
  assert.match(t.atoms[1].notes.join(), /guesses or hedges/);
});

test("facts are kept only when their quote is in the account, without repeats or ones already in the case", () => {
  const facts = F.clean({ facts: [
    { date: "2025-03-03", fact: "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025.", quote: "took my car from the driveway" },
    { date: "2025-03-03", fact: "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025.", quote: "took my car from the driveway" },
    { date: "", fact: "Bob Ray had no right to the car.", quote: "he had no right" },
    { date: "March 5", fact: "Ann Lee paid $300 for a rental car.", quote: "I paid $300 for a rental car" },
    { date: "", fact: "Bob Ray owns a tow truck.", quote: "Bob Ray came to my house" }
  ] }, story, ["Bob Ray owns a tow truck."]);
  assert.deepEqual(facts.map(f => [f.date, f.event]), [
    ["2025-03-03", "Bob Ray took Ann Lee's car from Ann Lee's driveway on March 3, 2025."],
    ["", "Ann Lee paid $300 for a rental car."]
  ]);
});

test("accepted facts go right after their testimony, tagged atomic, and a second batch follows the first", () => {
  const cd = { timeline: [{ event: "Earlier fact" }, { event: story, kind: "testimony", servedBy: "PLAINTIFF" }, { event: "Later fact" }] };
  const t = cd.timeline[1];
  const first = F.suggest(t, [{ date: "2025-03-03", event: "Fact A.", quote: "q" }, { date: "", event: "Fact B.", quote: "q" }]);
  assert.equal(first.length, 2);
  assert.equal(cd.timeline.length, 3);
  assert.deepEqual(F.accept(cd, 1, [first[0].id]), { added: 1, at: 2 });
  assert.equal(F.dismiss(t, first[1].id), true);
  // Splitting again doesn't suggest what was added or dismissed
  const again = F.suggest(t, [{ date: "", event: "Fact A.", quote: "q" }, { date: "", event: "Fact B.", quote: "q" }, { date: "", event: "Fact C.", quote: "q" }]);
  assert.deepEqual(again.map(a => a.event), ["Fact C."]);
  assert.deepEqual(F.accept(cd, 1), { added: 1, at: 3 });
  assert.deepEqual(cd.timeline.map(x => x.event), ["Earlier fact", story, "Fact A.", "Fact C.", "Later fact"]);
  assert.deepEqual(cd.timeline[2], { date: "2025-03-03", event: "Fact A.", status: "Pending", response: "", servedBy: "PLAINTIFF", kind: "atomic", fromTestimony: t.tid });
  assert.equal(F.madeFrom(cd, t), 2);
  assert.ok(F.accept(cd, 1).error);
  assert.ok(F.accept(cd, 0).error);
});

test("a small model's facts with empty quotes and N/A dates are kept, tied to the sentence they rest on", () => {
  const account = "The cameras in the house would have seen me entering and leaving and walking around the carport with seeds (getting them out of my car etc.) otherwise, mom saw me and I showed her and even planted some in front of her.";
  const parties = [F.party("ANN LEE", "Plaintiff"), F.party("BOB RAY, AKA \"Bobby\", Robert Ray", "Defendant")];
  const facts = F.clean({ facts: [
    { date: "N/A", fact: "Ann Lee entered the house.", quote: "" },
    { date: "N/A", fact: "Ann Lee walked around the carport with seeds.", quote: "" },
    { date: "N/A", fact: "Bobby saw Ann Lee plant seeds.", quote: "mom saw me and I showed her and planted some" },
    { date: "N/A", fact: "Bob Ray signed the lease.", quote: "" },
    { date: "N/A", fact: "Bob Ray had no right to the house.", quote: "he had no right" }
  ] }, account, [], { parties });
  assert.deepEqual(facts.map(f => f.event), [
    "Plaintiff entered the house.",
    "Plaintiff walked around the carport with seeds.",
    "Defendant saw Plaintiff plant seeds."
  ]);
  assert.ok(facts.every(f => f.date === "" && account.includes(f.quote)));
});

test("party names become Plaintiff and Defendant, aliases too; a side with several parties keeps its names", () => {
  const p = [F.party("ANN LEE", "Plaintiff"), F.party("Bob Ray a/k/a Bobby", "Defendant")];
  assert.equal(F.withRoles("Bobby told ANN LEE's sister that Bob Ray owned the car.", p), "Defendant told Plaintiff's sister that Defendant owned the car.");
  assert.equal(F.party("Bob Ray and Sue Ray", "Defendant"), null);
  assert.equal(F.withRoles("Bobbyann came over.", p), "Bobbyann came over.");
  const sys = F.messages("x", { speaker: "ANN LEE", otherSide: "BOB RAY", speakerRole: "Plaintiff", otherRole: "Defendant" })[0].content;
  assert.match(sys, /"I", "me" and "my" mean Plaintiff\. Write "Plaintiff", never the name Ann Lee/);
  assert.match(sys, /is Defendant \(Bob Ray\)\. Write "Defendant"/);
});

test("party: a company suffix stays with its name, and the bare name counts too", () => {
  const FK = require("../modules/fact-kind");
  const p = FK.party("Acme Roofing, LLC", "Defendant");
  assert.deepEqual(p.names, ["Acme Roofing, LLC", "Acme Roofing"]);
  assert.equal(FK.withRoles("Acme Roofing, LLC sent a bill; Acme Roofing never came.", [p]), "Defendant sent a bill; Defendant never came.");
  assert.deepEqual(FK.party("Sam Doe, a/k/a Sammy", "Defendant").names, ["Sam Doe", "Sammy"]);
});
