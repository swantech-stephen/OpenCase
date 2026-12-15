const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/witness-statements");

const caseData = () => ({
  caseInfo: {}, partyRole: "PLAINTIFF",
  people: [{ id: "p1", name: "Carol Diaz", role: "Witness", aliases: [] }],
  timeline: [{ date: "2026-05-02", event: "Carol Diaz saw the truck hit the fence #[Exhibit 1]" }, { date: "2026-05-03", event: "Nothing about her" }],
  exhibits: [{ id: "Exhibit 1", userDescription: "Photo taken by Carol Diaz", pages: [] }]
});

test("questions come from the facts and exhibits that mention the person", () => {
  const cd = caseData();
  const s = W.forPerson(cd, "p1");
  assert.ok(s.questions.some(q => q.q.includes("saw the truck hit the fence") && q.facts.length === 1));
  assert.ok(s.questions.some(q => q.exhibits.includes("Exhibit 1")));
  assert.match(s.questions[s.questions.length - 1].q, /anything else/);
  assert.equal(W.forPerson(cd, "p1"), s, "one statement per person");
  assert.equal(W.forPerson(cd, "nobody"), null);
});

test("paragraphs carry their facts, which follow the chronology when it's re-sorted", () => {
  const cd = caseData();
  const s = W.forPerson(cd, "p1");
  const q = s.questions.find(x => x.facts.length);
  q.a = "I saw a white truck back into the fence.";
  const [p] = W.paragraphsFromAnswers(s);
  assert.equal(p.text, "I saw a white truck back into the fence.");
  cd.timeline.reverse();
  assert.equal(W.factOf(cd, p.facts[0]).number, 2);
  s.paragraphs = [p];
  assert.deepEqual(W.supporting(cd, "Carol Diaz saw the truck hit the fence"), [{ personId: "p1", paragraph: 2, status: "draft" }]);
});

test("refreshing adds new questions before the closing one", () => {
  const cd = caseData();
  const s = W.forPerson(cd, "p1");
  cd.timeline.push({ date: "2026-05-09", event: "Carol Diaz called the police" });
  assert.equal(W.refreshQuestions(cd, s), 1);
  assert.match(s.questions[s.questions.length - 2].q, /called the police/);
  assert.match(s.questions[s.questions.length - 1].q, /anything else/);
  assert.equal(W.refreshQuestions(cd, s), 0);
});

test("the AI draft keeps the answers' facts and adds none", () => {
  const cd = caseData();
  const s = W.forPerson(cd, "p1");
  s.questions[2].a = "I saw it.";
  const msgs = W.draftMessages(cd, s);
  assert.match(msgs[0].content, /do not add/);
  assert.match(msgs[1].content, /3\. Q:/);
  const out = W.normalizeDraft(s, { paragraphs: [{ text: "I saw it happen.", answers: [3] }, { text: "", answers: [] }] });
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].facts, s.questions[2].facts);
  // A small model's loose reply: text around the JSON, "Answer 3", a single number, a bare string paragraph
  const loose = W.normalizeDraft(s, 'Draft:\n{"paragraphs":[{"text":"I saw it happen.","answers":["Answer 3"]},{"text":"Then I left.","answers":3},"I called the police."]}');
  assert.deepEqual(loose.map(p => p.text), ["I saw it happen.", "Then I left.", "I called the police."]);
  assert.deepEqual(loose[0].facts, s.questions[2].facts);
  assert.deepEqual(loose[1].facts, s.questions[2].facts);
});

test("status and the declaration's wording", () => {
  const cd = caseData();
  const s = W.forPerson(cd, "p1");
  assert.equal(W.setStatus(s, "bogus"), false);
  W.setStatus(s, "signed", "2026-06-01");
  assert.equal(s.sentAt, "2026-06-01");
  s.questions[2].a = "I saw it.";
  const d = W.declaration(cd, s);
  assert.equal(d.opening, "I, Carol Diaz, declare as follows:");
  assert.deepEqual(d.paragraphs, ["I saw it."]);
  assert.match(d.sworn, /penalty of perjury/);
  assert.equal(d.unchecked, true);
  const fed = W.declaration({ ...cd, jurisdiction: "FED" }, s);
  assert.ok(typeof fed.sworn === "string");
});

test("answers alone (no tidied paragraphs yet) already show the statement backing the fact", () => {
  const cd = caseData();
  const s = W.forPerson(cd, "p1");
  s.questions[0].a = "Carol Diaz, Atlanta.";
  s.questions.find(x => x.facts.length).a = "I saw it happen.";
  assert.deepEqual(W.supporting(cd, "Carol Diaz saw the truck hit the fence"), [{ personId: "p1", paragraph: 3, status: "draft" }],
    "paragraph 3: the declaration's first paragraph is the standard one, then one per answer");
  assert.equal(W.declaration(cd, s).paragraphs[1], "I saw it happen.");
});

test("a status date is the local day, not tomorrow's UTC date late in the evening", () => {
  const { execFileSync } = require("child_process");
  const out = execFileSync(process.execPath, ["-e", `
    const real = Date.now; Date.now = () => Date.UTC(2026, 2, 3, 2, 30); // 9:30 pm Mar 2 in New York
    const RealDate = Date;
    global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [Date.now()])); } static now() { return RealDate.UTC(2026, 2, 3, 2, 30); } };
    const W = require(${JSON.stringify(require("path").join(__dirname, "..", "modules", "witness-statements"))});
    const s = { status: "draft" }; W.setStatus(s, "signed");
    console.log(JSON.stringify(s));
  `], { env: { ...process.env, TZ: "America/New_York" } }).toString();
  assert.match(out, /2026-03-02/);
  assert.doesNotMatch(out, /2026-03-03/);
});
