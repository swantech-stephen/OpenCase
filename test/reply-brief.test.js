const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const RB = require("../modules/reply-brief");
const DeadlineRules = require("../modules/deadline-rules");
const RESPONSE = fs.readFileSync(path.join(__dirname, "fixtures/reply-brief-response.txt"), "utf8");
const OURS = "<p>I. Plaintiffs conferred in good faith</p><p>Plaintiffs emailed and called Defendant to confer about the discovery responses before filing. See Uniform Superior Court Rule 6.4(B).</p><p>II. The phone records are relevant</p><p>The phone records show Defendant was at Lot 2 when the house was destroyed. See O.C.G.A. § 9-11-26(b)(1).</p><p>III. The receipts were never produced</p><p>Defendant has not produced receipts for the materials bought at the hardware store.</p>";
const demo = () => JSON.parse(JSON.stringify(require("../modules/demo-cases").DEMO_CASES.pigs.data));

test("splits their response into its points, skipping the introduction, conclusion and certificate", () => {
  const pts = RB.splitArguments(RESPONSE);
  assert.deepStrictEqual(pts.map(p => p.heading.slice(0, 4)), ["I. P", "II. ", "III."]);
  assert.match(pts[1].text, /every phone record/);
  const plain = RB.splitArguments("The motion is untimely because it was filed after the discovery period closed, and the court's scheduling order says every motion to compel must be filed before then.\n\nThe requests also ask for information that is privileged as attorney work product, and plaintiff has not shown any substantial need for it under the rules.");
  assert.strictEqual(plain.length, 2);
});

test("matches each point to the part of our motion it attacks and suggests support", () => {
  const secs = RB.sections(OURS);
  assert.strictEqual(secs.length, 3);
  assert.deepStrictEqual(RB.splitArguments(RESPONSE).map(p => RB.matchSection(p, secs)), [0, 1, 2]);
  const c = demo();
  const { reply } = RB.create(c, { theirText: RESPONSE, ourHtml: OURS, servedOn: "2026-06-10", theirTitle: "Response" });
  assert.deepStrictEqual(reply.points.map(p => p.authorities), [["Uniform Superior Court Rule 6.4"], ["O.C.G.A. § 9-11-26"], []]);
  assert.deepStrictEqual(reply.points[1].theirAuthorities, ["Fed. R. Civ. P. 26"]);
  assert.deepStrictEqual(reply.points[1].facts, []);
  assert.ok(RB.suggest(c, reply.points[1]).facts.length >= 1);
  assert.strictEqual(RB.dueOn(reply), "2026-06-24");
  assert.ok(DeadlineRules.list(c, { now: "2026-06-11" }).some(e => e.id === "reply-RB1"));
  RB.set(c, "RB1", { filedOn: "2026-06-20" });
  assert.ok(!DeadlineRules.list(c, { now: "2026-06-11" }).some(e => e.id === "reply-RB1"));
});

test("decisions shape the draft; points the agent gives are used as is", () => {
  const c = demo();
  const { reply } = RB.create(c, { points: [{ heading: "No conference", text: "Plaintiff never conferred." }, { heading: "Moot", text: "The receipts were produced." }] });
  assert.strictEqual(reply.points.length, 2);
  RB.setPoint(c, reply.id, "P1", { decision: "answer", answer: "Plaintiff emailed on May 1 and called on May 2.", facts: [0, 999], authorities: ["USCR 6.4"] });
  RB.setPoint(c, reply.id, "P2", { decision: "concede" });
  assert.deepStrictEqual(RB.find(c, reply.id).points[0].facts, [0]);
  const html = RB.draftHtml(c, reply.id, { role: "Plaintiff", other: "Defendant" });
  assert.match(html, /called on May 2/); assert.match(html, /Exhibit 1, Pg 1/); assert.match(html, /does not contest the point headed "Moot"/);
  assert.ok(!/TABLE OF AUTHORITIES/.test(html));
  assert.ok(RB.estimatePages(html) >= 1);
  assert.deepStrictEqual(RB.missing(RB.find(c, reply.id)), []);
  RB.setPoint(c, reply.id, "P2", { decision: "answer" });
  assert.strictEqual(RB.missing(RB.find(c, reply.id)).length, 1);
  assert.ok(RB.create(c, { theirText: "" }).error);
});
