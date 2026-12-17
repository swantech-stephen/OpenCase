const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/jury-notes");

test("guesses the kind, keeps notes in time order, and moves through the statuses", () => {
  assert.equal(J.guessKind("We are split 10-2 and cannot agree"), "deadlock");
  assert.equal(J.guessKind("Can we see the lease?"), "evidence");
  assert.equal(J.guessKind("Can we hear the testimony of the manager again"), "testimony");
  assert.equal(J.guessKind("What does proximate cause mean?"), "question");
  const c = {};
  assert.match(J.add(c, { text: " " }).error, /word for word/);
  J.add(c, { text: "What does proximate cause mean?", day: "2099-03-02", time: "14:10" });
  J.add(c, { text: "Can we see the lease?", day: "2099-03-02", time: "10:05" });
  assert.deepEqual(J.state(c).map(n => [n.id, n.kind]), [["JN2", "evidence"], ["JN1", "question"]]);
  const n = () => J.find(c, "JN1");
  assert.equal(J.status(n()), "needs-answer");
  J.edit(c, "JN1", { ours: "Refer the jury to the instruction on proximate cause." });
  assert.equal(J.status(n()), "waiting");
  J.edit(c, "JN1", { court: "Proximate cause means the main cause." });
  assert.equal(J.status(n()), "check");
  J.edit(c, "JN1", { objection: "it misstates the pattern instruction" });
  assert.equal(J.status(n()), "not-on-record");
  J.edit(c, "JN1", { objectedOn: "2099-03-02" });
  assert.equal(J.status(n()), "objected");
  assert.match(J.scriptText(c, "JN1"), /received at 14:10, "What does proximate cause mean\?":\nWe propose the Court answer: Refer the jury to the instruction on proximate cause\.\nWe object to the Court's proposed answer, "Proximate cause means the main cause", because it misstates the pattern instruction\./);
  assert.match(J.recordHtml(c), /Note 2 \(2099-03-02 14:10\)/);
  J.remove(c, "JN2");
  assert.equal(J.state(c).length, 1);
});

test("suggestions: admitted exhibits for evidence, read-back of both sides, repeated deadlock notes", () => {
  const c = { trialExhibits: [], juryNotes: [] };
  J.add(c, { text: "We can't agree", day: "2099-03-02", time: "11:00" });
  J.add(c, { text: "Still deadlocked", day: "2099-03-02", time: "15:00" });
  assert.match(J.suggestions(c, "JN1").join(" "), /Allen/);
  assert.match(J.suggestions(c, "JN2").join(" "), /deadlock note number 2/);
  J.add(c, { text: "Can we hear the testimony of the manager again", day: "2099-03-02", time: "16:00" });
  assert.match(J.suggestions(c, "JN3").join(" "), /both the direct and the cross/);
  J.add(c, { text: "Can we see the lease?", day: "2099-03-02", time: "16:30" });
  assert.match(J.suggestions(c, "JN4").join(" "), /only admitted exhibits/);
  assert.match(J.warnings(c).join(" "), /No exhibits are marked admitted/);
});
