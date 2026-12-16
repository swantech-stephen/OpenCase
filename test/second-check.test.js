// Second reading (#453): when two readings of the same request agree, and what is kept when they don't
const test = require("node:test");
const assert = require("node:assert/strict");
const SecondCheck = require("../modules/second-check");

const a = { found: true, response: "Defendant objects as vague. Subject to the objection, denied.", status: "Denied", page: "Discovery 1, Pg 2", reason: "Request No. 2." };

test("settings come from the LM Studio settings, off by default", () => {
  assert.deepEqual(SecondCheck.settings({}), { on: false, model: "" });
  assert.deepEqual(SecondCheck.settings({ config: { lmstudio: { secondCheck: "on", checkModel: " qwen3-8b " } } }), { on: true, model: "qwen3-8b" });
});

test("the same words and status on the same page agree, small differences in punctuation and case aside", () => {
  const b = { ...a, response: "defendant objects as vague; subject to the objection, Denied", page: "Discovery 1, Pg 2" };
  assert.equal(SecondCheck.compare(a, b).agree, true);
  assert.equal(SecondCheck.compare({ found: false }, { found: false }).agree, true);
});

test("a different status, different words, a missing reading or only part of the answer disagree", () => {
  assert.match(SecondCheck.compare(a, { ...a, status: "Admitted" }).why, /Denied or Admitted/);
  assert.equal(SecondCheck.compare(a, { ...a, response: "Admitted that the roof leaked in April." }).agree, false);
  assert.match(SecondCheck.compare(a, { found: false, reason: "Not here" }).why, /found no response/);
  assert.match(SecondCheck.compare({ found: false }, a).why, /first didn't/);
  assert.equal(SecondCheck.compare(a, { ...a, response: "Denied." }).agree, false, "one word out of a long objection isn't the same reading");
});

test("the same words on another page agree only when the quote is word for word", () => {
  assert.equal(SecondCheck.compare(a, { ...a, page: "Discovery 2, Pg 5" }).agree, true);
  const c = SecondCheck.compare(a, { ...a, response: a.response.replace("vague", "vague and ambiguous"), page: "Discovery 2, Pg 5" });
  assert.equal(c.agree, false);
  assert.match(c.why, /different pages/);
});

test("record keeps the other reading, and useOther swaps them", () => {
  const b = { found: true, response: "Admitted.", status: "Admitted", page: "Discovery 1, Pg 3", reason: "No. 2 on page 3." };
  const check = SecondCheck.record(a, b, { model: "qwen3-8b" });
  assert.equal(check.agreed, false);
  assert.deepEqual(check.other, { found: true, response: "Admitted.", status: "Admitted", page: "Discovery 1, Pg 3", reason: "No. 2 on page 3." });
  const picked = SecondCheck.useOther({ ...a, check });
  assert.equal(picked.response, "Admitted.");
  assert.equal(picked.check.picked, true);
  assert.equal(picked.check.other.response, a.response);
  assert.equal(SecondCheck.record(a, { ...a }, {}).other, undefined);
  // Nothing to swap to when the second found nothing
  const none = { ...a, check: SecondCheck.record(a, { found: false, reason: "Not here" }) };
  assert.equal(SecondCheck.useOther(none), none);
});

test("reading the answer twice marks each change agreed or not, and the second reading can be taken", () => {
  const AI = require("../modules/answer-ingest");
  const first = { timeline: [
    { number: 1, status: "Admitted", quote: "Defendant admits the allegations of Paragraph 4.", page: 2 },
    { number: 2, status: "Denied", quote: "Denied.", page: 3 }
  ], counts: [{ number: 1, response: "Denied.", quote: "Defendant denies Count I.", page: 5, defenses: [] }], generalDefenses: [] };
  const second = { timeline: [
    { number: 1, status: "Admitted", quote: "Defendant admits the allegations of Paragraph 4.", page: 2 },
    { number: 2, status: "Objection", quote: "Defendant objects that Paragraph 5 is vague.", page: 3 }
  ], counts: [], generalDefenses: [] };
  SecondCheck.checkAnswer(first, second, { model: "checker" });
  assert.equal(first.timeline[0].check.agreed, true);
  assert.equal(first.timeline[1].check.agreed, false);
  assert.equal(first.timeline[1].check.other.status, "Objection");
  assert.equal(first.counts[0].check.agreed, false);
  assert.match(first.counts[0].check.why, /no response/);

  const caseData = { timeline: [{ event: "A", status: "Pending" }, { event: "B", status: "Pending" }], counts: [] };
  const tRefs = [{ number: 1, index: 0, event: "A" }, { number: 2, index: 1, event: "B" }];
  const changes = AI.proposeChanges(caseData, { timeline: first.timeline.map(e => ({ ...e, alternatives: [] })), counts: [], generalDefenses: [] }, { tRefs, cRefs: [], includeCounts: false });
  assert.equal(changes[1].check.agreed, false);
  const picked = AI.useOtherReading(changes[1]);
  assert.equal(picked.toStatus, "Objection");
  assert.equal(picked.page, 3);
  assert.match(picked.toResponse, /Answer, Pg 3: "Defendant objects/);
  assert.equal(picked.check.picked, true);
  assert.equal(picked.check.other.status, "Denied");
  assert.equal(AI.useOtherReading(picked), picked);
  AI.applyChanges(caseData, [picked], [picked.id]);
  assert.equal(caseData.timeline[1].status, "Objection");
});

test("filing-check fixes read twice: agreement, disagreement, picking the second, and what Accept all leaves", () => {
  const first = [
    { field: "text", proposed: "Admit that you received Invoice 1042.", page: "Requests, Pg 1" },
    { field: "response", proposed: "Denied.", status: "Denied", page: "Responses, Pg 2" },
    { field: "check", question: true, reason: "Number differs." }
  ];
  const second = [
    { field: "text", proposed: "Admit that you received Invoice 1042.", page: "Requests, Pg 1" },
    { field: "response", proposed: "Admitted.", status: "Admitted", page: "Responses, Pg 2" }
  ];
  SecondCheck.checkFindings(first, second, { model: "checker" });
  assert.equal(first[0].check.agreed, true);
  assert.equal(first[1].check.agreed, false);
  assert.equal(first[2].check, undefined);
  assert.equal(SecondCheck.unsettled(first[0]), false);
  assert.equal(SecondCheck.unsettled(first[1]), true);
  const picked = SecondCheck.useOtherFinding(first[1]);
  assert.deepEqual([picked.proposed, picked.status, picked.check.other.response], ["Admitted.", "Admitted", "Denied."]);
  assert.equal(SecondCheck.unsettled(picked), false);
  const none = [{ field: "response", proposed: "Denied.", page: "R, Pg 1" }];
  SecondCheck.checkFindings(none, [], {});
  assert.match(none[0].check.why, /no response|found nothing/i);
});

test("a discovery document read twice: same request agrees, different wording or a missing one doesn't", () => {
  const first = [
    { kind: "interrogatories", number: 1, text: "Identify every person who inspected the roof.", response: "John Roofer.", page: 1 },
    { kind: "interrogatories", number: 2, text: "State the date of the leak.", response: "April 3.", page: 1 },
    { kind: "admissions", number: 1, text: "Admit the gutters were clogged.", response: "", page: 2 }
  ];
  const second = [
    { kind: "interrogatories", number: 1, text: "Identify every person who inspected the roof.", response: "John Roofer.", page: 1 },
    { kind: "interrogatories", number: 2, text: "State every date the roof leaked and who saw it.", response: "Unknown at this time.", page: 1 }
  ];
  SecondCheck.checkItems(first, second, { model: "checker" });
  assert.equal(first[0].check.agreed, true);
  assert.equal(first[1].check.agreed, false);
  assert.equal(first[1].check.other.text, "State every date the roof leaked and who saw it.");
  assert.equal(first[1].check.other.response, "Unknown at this time.");
  assert.equal(first[2].check.agreed, false);
  assert.match(first[2].check.why, /second reading found no response|didn't/);
  const DI = require("../modules/discovery-ingest");
  const props = DI.toProposals(first.map(it => ({ ...it, textFound: true })), { interrogatories: [], documentRequests: [], timeline: [], partyRole: "PLAINTIFF" }, "DEFENDANT");
  assert.deepEqual(props.map(p => p.selected), [true, false, false]);
});
