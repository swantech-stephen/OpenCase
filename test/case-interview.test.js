const test = require("node:test");
const assert = require("node:assert");
const CI = require("../modules/case-interview");

const caseData = () => ({ caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" }, timeline: [], people: [] });

test("starts with the open question and records answers and the next question", () => {
  const cd = caseData();
  const s = CI.state(cd);
  assert.equal(s.turns.length, 1);
  assert.equal(CI.lastQuestion(s).text, CI.FIRST_QUESTION);
  assert.ok(CI.answer(cd, "  ").error);
  assert.ok(CI.answer(cd, "On March 3, 2025 Bob took my car and paid me $500 of the $2,000 he owed. Carl Diaz saw it.").ok);
  const r = CI.record(cd, {
    question: "Where were you when Bob took the car?", why: "where", topic: "The car", finished: false,
    facts: [
      { date: "2025-03-03", event: "Bob took my car.", quote: "Bob took my car", source: "firsthand" },
      { date: "2025-03-04", event: "Bob crashed it.", quote: "he crashed it", source: "told" }   // not in the answers
    ],
    people: [{ name: "Carl Diaz", role: "Witness", how: "Saw Bob take the car" }, { name: "Bob Ray", role: "Party", how: "x" }],
    evidence: [{ what: "Bank record of the $500", whoHas: "Me", forFact: "the partial payment" }],
    damages: [{ description: "Money still owed", amount: "$1,500", date: "" }, { description: "Nothing", amount: "", date: "" }],
    unclear: ["Was the $2,000 a loan or a sale?"]
  });
  assert.equal(r.question, "Where were you when Bob took the car?");
  assert.deepEqual(r.added.map(x => x.kind), ["fact", "person", "person", "evidence", "damage"]);
  assert.ok(!r.added.some(x => x.event === "Bob crashed it."), "a fact not in the person's words is dropped");
  assert.deepEqual(s.unclear, ["Was the $2,000 a loan or a sale?"]);
  assert.equal(s.turns.length, 3);
});

test("people already in the case and repeated suggestions aren't suggested again", () => {
  const cd = caseData();
  cd.people.push({ id: "p1", name: "Bob Ray", role: "Party", aliases: [] });
  CI.answer(cd, "Bob Ray and Carl Diaz were there. Bob took my car.");
  const reply = { question: "When?", why: "", topic: "", finished: false, unclear: [], evidence: [], damages: [],
    facts: [{ date: "", event: "Bob took my car.", quote: "Bob took my car", source: "firsthand" }],
    people: [{ name: "Bob Ray", role: "Party", how: "" }, { name: "Carl Diaz", role: "Witness", how: "" }] };
  const first = CI.record(cd, reply);
  assert.deepEqual(first.added.map(x => x.name || x.event), ["Bob took my car.", "Carl Diaz"]);
  const again = CI.record(cd, reply);
  assert.equal(again.added.length, 0);
});

test("accepting adds each kind to the right place; dismissing doesn't", () => {
  const cd = caseData();
  CI.answer(cd, "Bob told me he sold it. I paid $300 to rent a car. Carl Diaz saw it. I have the text.");
  const r = CI.record(cd, { question: "What did the text say?", why: "", topic: "", finished: false, unclear: [],
    facts: [{ date: "2025-03-05", event: "Bob said he sold my car.", quote: "Bob told me he sold it", source: "told" }],
    people: [{ name: "Carl Diaz", role: "Witness", how: "Saw it" }],
    evidence: [{ what: "The text from Bob", whoHas: "Me", forFact: "that he sold it" }],
    damages: [{ description: "Rental car", amount: "$300", date: "" }] });
  for (const x of r.added) assert.ok(CI.accept(cd, x.id).ok, x.kind);
  assert.equal(cd.timeline.length, 1);
  assert.match(cd.timeline[0].event, /sold my car\. \(I was told this\.\)/);
  assert.equal(cd.people[0].name, "Carl Diaz");
  assert.equal(cd.damages.lines[0].amount, 30000);
  assert.equal(CI.state(cd).toCollect[0].what, "The text from Bob");
  assert.ok(CI.accept(cd, r.added[0].id).error, "can't add twice");
  assert.equal(CI.pending(cd).length, 0);
  CI.answer(cd, "Also Dee Fox called me.");
  const r2 = CI.record(cd, { question: "When?", why: "", topic: "", finished: false, unclear: [], facts: [], evidence: [], damages: [],
    people: [{ name: "Dee Fox", role: "Witness", how: "" }] });
  assert.ok(CI.dismiss(cd, r2.added[0].id));
  assert.equal(cd.people.length, 1);
});

test("the prompt asks one detailed question at a time and forbids legal advice", () => {
  const cd = caseData();
  cd.timeline.push({ date: "2025-01-01", event: "We signed the deal." });
  CI.answer(cd, "It started in January.");
  const [sys, user] = CI.messages(cd, { today: "2025-06-01" });
  assert.match(sys.content, /ONE short, plain question/);
  assert.match(sys.content, /word for word/);
  assert.match(sys.content, /how the person knows/);
  assert.match(sys.content, /Never tell the person what claims they have/);
  assert.match(sys.content, /Ann Lee v\. Bob Ray/);
  assert.match(user.content, /We signed the deal/);
  assert.match(user.content, /PERSON: It started in January\./);
});

test("skip, finish, restart and the transcript", () => {
  const cd = caseData();
  CI.skip(cd, true);
  assert.equal(CI.state(cd).turns[1].text, "I don't know.");
  const r = CI.record(cd, { question: "", why: "", topic: "", finished: true, unclear: [], facts: [], people: [], evidence: [], damages: [] });
  assert.ok(r.finished);
  assert.match(r.question, /Thank you/);
  assert.match(CI.transcript(cd), /^Q: Tell me what happened[\s\S]*A: I don't know\.[\s\S]*Q: Thank you/);
  CI.state(cd).toCollect.push({ id: "c1", what: "Receipt", done: false });
  assert.ok(CI.setCollected(cd, "c1"));
  const s = CI.restart(cd);
  assert.equal(s.turns.length, 1);
  assert.equal(s.toCollect[0].done, true);
});

test("answers in other scripts and with accents still build suggestions", () => {
  const cd = caseData();
  CI.answer(cd, "2025年3月3日，王伟拿走了我的车。Señor Núñez lo vio.");
  const r = CI.record(cd, { question: "?", why: "", topic: "", finished: false, unclear: [], evidence: [], damages: [],
    facts: [{ date: "2025-03-03", event: "王伟拿走了我的车。", quote: "王伟拿走了我的车", source: "firsthand" }],
    people: [{ name: "Señor Núñez", role: "Witness", how: "lo vio" }] });
  assert.deepEqual(r.added.map(x => x.kind), ["fact", "person"]);
});

test("the interviewer starts from the whole case, cut to fit, and can read the rest", () => {
  const cd = { caseInfo: { plaintiff: "Ann", defendant: "Bob" },
    timeline: Array.from({ length: 3000 }, (_, i) => ({ date: "2026-01-01", event: `Fact number ${i + 1} about the fence and the payments made that week` })),
    interrogatories: [{ text: "Where were you on April 6?", response: "At home all day." }] };
  CI.setFocus(cd, "their-discovery");
  const req = CI.lookupRequest(cd);
  assert.ok(req.user.includes("Interrogatory No. 1: Where were you on April 6? [Response: At home all day.]"));
  assert.ok(req.user.includes("Fact number 1 "));
  assert.ok(/more facts? not shown/.test(req.user) && req.user.includes("read_case_items"));
  assert.ok(req.user.length < 40000);
  assert.ok(req.system.includes("Go over this first: the other side's answers"));
  assert.ok(req.system.includes("Never tell the person what claims they have"));
  assert.deepEqual(req.extraTools.map(t => t.function.name), ["read_case_items"]);
  const r = req.runExtra("read_case_items", { section: "timeline", query: "number 2999" });
  assert.equal(r.matched, 1);
  assert.ok(r.items[0].includes("Fact number 2999"));
  assert.ok(req.describeExtra("read_case_items", { section: "timeline" }).includes("chronology"));
  // Without look-ups, the summary doesn't point at a tool it can't call
  assert.ok(!CI.messages(cd)[1].content.includes("read_case_items"));
});

test("a question's source and what was read are kept; focus and look-ups survive a restart", () => {
  const cd = {};
  CI.answer(cd, "He took my car.");
  const r = CI.record(cd, { question: "Their answer says you lent it. Did you?", why: "consent", topic: "The car", basedOn: "Answer, Pg 3",
    facts: [], people: [], evidence: [], damages: [], unclear: [], finished: false, _read: ["Answer, Pg 3"] });
  assert.equal(r.basedOn, "Answer, Pg 3");
  const q = CI.lastQuestion(CI.state(cd));
  assert.equal(q.basedOn, "Answer, Pg 3");
  assert.deepEqual(q.read, ["Answer, Pg 3"]);
  CI.setFocus(cd, "gaps");
  CI.setLookup(cd, false);
  CI.restart(cd);
  assert.equal(CI.state(cd).focus, "gaps");
  assert.equal(CI.state(cd).lookup, false);
  assert.equal(CI.setFocus(cd, "nonsense"), "");
});

test("a small model's loose reply is read the way it was meant", () => {
  const cd = caseData();
  CI.answer(cd, "Bob Ray and Carl Diaz were there. Bob took my car.");
  const r = CI.record(cd, JSON.stringify({ question: "When?", why: "", topic: "", finished: "false", unclear: [], evidence: [], damages: [],
    facts: [{ date: "2025-03-03T10:00:00Z", event: "Bob took my car.", quote: "Bob took my car", source: "First-hand" }],
    people: [{ name: "Carl Diaz", role: "witness", how: "" }] }));
  assert.equal(r.finished, false, '"finished": "false" doesn\'t end the interview');
  assert.equal(r.question, "When?");
  const fact = r.added.find(x => x.kind === "fact");
  assert.deepEqual([fact.date, fact.source], ["2025-03-03", "firsthand"]);
  assert.equal(r.added.find(x => x.kind === "person").role, "Witness");
});
