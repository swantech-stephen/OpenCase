const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/negotiation");

const caseData = () => ({ caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray" }, partyRole: "PLAINTIFF", timeline: [], exhibits: [] });

test("amounts: dollars, k, and plain numbers for the setup", () => {
  assert.equal(N.offerIn("I could do 45k"), 4500000);
  assert.equal(N.offerIn("How about $42,500.50?"), 4250050);
  assert.equal(N.offerIn("No amount here"), null);
  const s = N.start(caseData(), { opening: "50000", walkAway: "30k" });
  assert.equal(s.opening, 5000000);
  assert.equal(s.walkAway, 3000000);
});

test("the other side never sees the walk-away point; the review does", () => {
  const cd = caseData();
  const s = N.start(cd, { opening: "$50,000", walkAway: "$31,234", theirInfo: "Insurer limit is $100,000" });
  N.say(s, "you", "We want $50,000.", 5000000);
  const reply = JSON.stringify(N.replyMessages(cd, s));
  assert.ok(!reply.includes("31,234"));
  assert.ok(reply.includes("Insurer limit"));
  assert.ok(reply.includes("lawyer for Bob Ray"));
  assert.ok(JSON.stringify(N.reviewMessages(cd, s)).includes("$31,234.00"));
});

test("reply, stats and walk-away crossing", () => {
  const cd = caseData();
  const s = N.start(cd, { walkAway: "$30,000" });
  const r = N.normalizeReply({ reply: "We can do $10,000.", offer: 10000, outcome: "continue" });
  assert.deepEqual(r, { reply: "We can do $10,000.", offer: 1000000, outcome: "continue" });
  N.say(s, "them", r.reply, r.offer);
  N.say(s, "you", "$45,000", 4500000);
  N.say(s, "them", "$15,000", 1500000);
  assert.equal(N.crossed(cd, s), false);
  N.say(s, "you", "$28,000", 2800000);
  assert.equal(N.crossed(cd, s), true);
  const st = N.stats(s);
  assert.equal(st.youMoved, 1700000);
  assert.equal(st.theyMoved, 500000);
  assert.equal(st.gap, 1300000);
  assert.equal(N.normalizeReply({ outcome: "bogus" }).outcome, "continue");
});

test("a defendant's walk-away is crossed by going above it", () => {
  const cd = { ...caseData(), partyRole: "DEFENDANT" };
  const s = N.start(cd, { walkAway: "$20,000" });
  N.say(s, "you", "$25,000", 2500000);
  assert.equal(N.crossed(cd, s), true);
  assert.ok(JSON.stringify(N.replyMessages(cd, s)).includes("lawyer for Ann Lee"));
});

test("reads the offer, not a side figure, and understands millions", () => {
  assert.equal(N.offerIn("My offer is $45,000, that's 5k more"), 4500000);
  assert.equal(N.offerIn("$1.5 million"), 150000000);
  assert.equal(N.offerIn("2 million dollars"), 200000000);
  assert.equal(N.offerIn("We can wait 5 days"), null);
});

test("an offer written with a dollar sign, commas or 'k' is read, and the outcome in any case", () => {
  assert.strictEqual(N.normalizeReply({ reply: "We can do", offer: "$25,000", outcome: "Continue" }).offer, 2500000);
  assert.strictEqual(N.normalizeReply({ reply: "x", offer: "$12,500.50", outcome: "continue" }).offer, 1250050);
  assert.strictEqual(N.normalizeReply({ reply: "x", offer: "30k", outcome: "continue" }).offer, 3000000);
  assert.strictEqual(N.normalizeReply({ reply: "x", offer: "none", outcome: "continue" }).offer, null);
  assert.strictEqual(N.normalizeReply({ reply: "x", offer: 0, outcome: "Accepted" }).outcome, "accepted");
  assert.strictEqual(N.normalizeReply({ reply: "x", offer: 0, outcome: "Walked away" }).outcome, "walked_away");
  assert.strictEqual(N.normalizeReply('{"reply": "Fine.", "offer": 5000, "outcome": "accepted"}').offer, 500000);
});

test("an offer written in millions is read as millions", () => {
  assert.equal(N.normalizeReply({ reply: "x", offer: "$1.5 million", outcome: "continue" }).offer, 150000000);
  assert.equal(N.normalizeReply({ reply: "x", offer: "2M", outcome: "continue" }).offer, 200000000);
  assert.equal(N.normalizeReply({ reply: "x", offer: "25k", outcome: "continue" }).offer, 2500000);
});

test("a reply wrapped in prose and a code fence is read", () => {
  const fence = o => "Sure! Here is the JSON:\n```json\n" + JSON.stringify(o, null, 2).replace(/\n}$/, ",\n}") + "\n```";
  const r = N.normalizeReply(fence({ reply: "We can do ten.", offer: 10000, outcome: "continue" }));
  assert.equal(r.reply, "We can do ten.");
  assert.equal(r.offer, 1000000);
});
