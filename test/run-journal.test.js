const test = require("node:test");
const assert = require("node:assert");
const RJ = require("../modules/run-journal");

test("a job that ends leaves nothing; one cut off by a reload is offered to the next load with what it finished", () => {
  const storage = RJ.memoryStorage();
  const a = RJ.create({ storage, session: "a" });
  const done = a.begin("case1", { kind: "find-response", args: { category: "timeline", idx: 2 }, label: "Find response · No. 3" });
  a.end(done);
  const cut = a.begin("case1", { kind: "check-filings", args: { kinds: ["timeline"] }, label: "Check against filings" });
  a.progress(cut, "timeline:The light was red");
  a.progress(cut, "timeline:The light was red");
  a.begin("case2", { kind: "contradictions", label: "Find contradictions" });
  assert.equal(a.interrupted("case1").length, 0, "this load's own jobs aren't interrupted");

  const b = RJ.create({ storage, session: "b" });
  const left = b.interrupted("case1");
  assert.deepEqual(left.map(e => [e.kind, e.done]), [["check-filings", ["timeline:The light was red"]]]);
  assert.equal(b.take(left[0].uid).kind, "check-filings");
  assert.equal(b.interrupted("case1").length, 0);
  assert.equal(b.discard("case2"), 1);
  assert.equal(b.interrupted(null).length, 0);
});

test("batches of one run share an entry that goes when the last batch ends; old entries expire", () => {
  let t = 1000;
  const storage = RJ.memoryStorage();
  const j = RJ.create({ storage, session: "a", now: () => t });
  const u1 = j.begin("c", { kind: "board-suggest", args: { cardId: "k1" } });
  const u2 = j.begin("c", { kind: "board-suggest", args: { cardId: "k1" } });
  assert.equal(u1, u2);
  j.end(u1);
  assert.equal(j.active("c").length, 1);
  j.end(u2);
  assert.equal(j.active("c").length, 0);
  j.begin("c", { kind: "contradictions" });
  t += 8 * 86400000;
  assert.equal(RJ.create({ storage, session: "b", now: () => t }).interrupted("c").length, 0);
});

test("bad storage doesn't break a job", () => {
  const j = RJ.create({ storage: { getItem: () => "{not json", setItem: () => { throw new Error("full"); } } });
  const uid = j.begin("c", { kind: "x" });
  assert.ok(uid);
  j.progress(uid, "k");
  j.end(uid);
  assert.deepEqual(j.interrupted("c"), []);
});
