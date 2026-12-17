const test = require("node:test");
const assert = require("node:assert");
const ER = require("../modules/emergency-relief");
const DeadlineRules = require("../modules/deadline-rules");
const demo = () => JSON.parse(JSON.stringify(require("../modules/demo-cases").DEMO_CASES.pigs.data));

const base = () => ({ caseInfo: {}, timeline: [
  { date: "2026-05-01", event: "Landlord changed the locks and I am still locked out of my apartment.", status: "Pending" },
  { date: "2026-04-01", event: "I paid April rent.", status: "Admitted" },
  { date: "2026-05-03", event: "Landlord is throwing away my belongings every day. #[Exhibit 2, Pg 1]" }
] });

test("finds facts that read like harm happening now, plus picked ones", () => {
  const c = base();
  assert.deepStrictEqual(ER.harmCandidates(c).map(f => f.index), [0, 2]);
  ER.set(c, { harmFacts: [2, 1, 99] });
  assert.deepStrictEqual(ER.state(c).harmFacts, [1, 2]);
  assert.deepStrictEqual(ER.harmCandidates(c).map(f => f.index), [0, 1, 2]);
  assert.ok(!/#\[/.test(ER.harmCandidates(c)[2].text));
});

test("factors score from the case and missing lists what's left", () => {
  const c = base();
  let f = Object.fromEntries(ER.factors(c).map(x => [x.id, x.level]));
  assert.deepStrictEqual(f, { merits: "some", harm: "missing", balance: "missing", public: "missing" });
  ER.set(c, { harm: "I have nowhere to live.", harmFacts: [0], balance: "They lose nothing; I pay rent.", publicInterest: "Lawful eviction process." });
  f = Object.fromEntries(ER.factors(c).map(x => [x.id, x.level]));
  assert.deepStrictEqual(f, { merits: "some", harm: "strong", balance: "some", public: "some" });
  assert.ok(ER.missing(c).some(t => /stopped/.test(t)));
  ER.set(c, { stop: "give me a key", withoutNotice: true });
  assert.strictEqual(ER.missing(c).length, 2);
  ER.set(c, { noticeEfforts: "Called twice", whyNoNotice: "Belongings thrown out daily" });
  assert.deepStrictEqual(ER.missing(c), []);
});

test("a TRO ends after 14 days federal, 30 in Georgia, and lands on the deadlines", () => {
  const c = base();
  ER.set(c, { kind: "tro", enteredOn: "2026-05-04", hearingOn: "2026-05-10" });
  assert.strictEqual(ER.expiresOn(c), "2026-05-18");
  assert.strictEqual(ER.expiresOn(c, { law: "GA" }), "2026-06-03");
  ER.set(c, { kind: "pi" });
  assert.strictEqual(ER.expiresOn(c), "");
  ER.set(c, { kind: "tro" });
  const ids = DeadlineRules.list(c, { now: "2026-05-05" }).map(e => e.id);
  assert.ok(ids.includes("tro-expires") && ids.includes("emergency-hearing"), ids.join());
  assert.ok(!DeadlineRules.list(c, { now: "2026-06-01" }).some(e => e.id === "tro-expires"));
});

test("drafts carry the facts, the rule and the declaration wording", () => {
  const c = demo();
  ER.set(c, { stop: "stay off Lot 3", harm: "He keeps coming back at night.", harmFacts: [0], withoutNotice: true, bond: "$100" });
  const m = ER.motionHtml(c, { law: "US" });
  assert.match(m, /Fed\. R\. Civ\. P\. 65/); assert.match(m, /stay off Lot 3/); assert.match(m, /Relief without notice/); assert.match(m, /\$100/);
  assert.match(ER.declarationHtml(c, { law: "US", name: "Pat" }), /1746/);
  assert.match(ER.declarationHtml(c, { law: "GA" }), /Notary/);
  assert.match(ER.certificationHtml(c, { law: "GA" }), /9-11-65\(b\)/);
  assert.match(ER.proposedOrderHtml(c, { law: "GA" }), /30 days/);
  assert.ok(!/<script/i.test(ER.motionHtml({ timeline: [], emergencyRelief: { stop: "<script>x</script>" } })));
});
