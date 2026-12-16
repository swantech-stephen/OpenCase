const test = require("node:test");
const assert = require("node:assert");
const O = require("../modules/offers-of-judgment");

test("deadline to accept: 14 days federal (+3 by mail), 30 in Georgia, off a weekend", () => {
  assert.strictEqual(O.deadline({ madeOn: "2026-03-02", servedBy: "email" }, "US").date, "2026-03-16");
  assert.strictEqual(O.deadline({ madeOn: "2026-03-02", servedBy: "mail" }, "US").date, "2026-03-19");
  assert.strictEqual(O.deadline({ madeOn: "2026-03-02" }, "GA").date, "2026-04-01");
  assert.strictEqual(O.deadline({ madeOn: "2026-03-07", servedBy: "email" }, "US").date, "2026-03-23"); // Sat 21 → Mon 23
  assert.strictEqual(O.deadline({ madeOn: "2026-03-02" }, "ZZ").date, "");
});

test("calendar keeps one entry per open offer and drops it once decided; open offers expire", () => {
  const cd = { clerkCalendarEvents: [] };
  O.add(cd, { from: "them", madeOn: "2026-03-02", amount: "$5,000" });
  assert.ok(O.add(cd, { amount: 0 }).error);
  O.syncCalendar(cd, "US"); O.syncCalendar(cd, "US");
  assert.strictEqual(cd.clerkCalendarEvents.length, 1);
  assert.match(cd.clerkCalendarEvents[0].title, /OJ1.*their offer.*\$5,000\.00/);
  O.refresh(cd, "US", "2026-03-20");
  assert.strictEqual(O.find(cd, "OJ1").status, "expired");
  assert.strictEqual(O.find(cd, "OJ1").decidedOn, "2026-03-16");
  O.syncCalendar(cd, "US");
  assert.strictEqual(cd.clerkCalendarEvents.length, 0);
});

test("federal: a defendant's offer shifts later costs when the judgment isn't better", () => {
  const cd = { partyRole: "defendant", timeCosts: { entries: [
    { kind: "cost", date: "2026-03-01", amount: 1000, category: "Filing fees" },
    { kind: "cost", date: "2026-04-01", amount: 25000, category: "Transcripts" }] } };
  const { offer } = O.add(cd, { from: "us", madeOn: "2026-03-02", amount: 1000000 });
  O.update(cd, offer.id, { status: "rejected", decidedOn: "2026-03-10" });
  const c = O.comparison(cd, offer, { amount: 800000 }, "US");
  assert.strictEqual(c.applies, true);
  assert.strictEqual(c.ours.costs, 25000);
  assert.strictEqual(c.payer, "them");
  assert.strictEqual(O.comparison(cd, offer, { amount: 1200000 }, "US").applies, false);
  const plaintiffs = { partyRole: "plaintiff" };
  const { offer: p } = O.add(plaintiffs, { from: "us", madeOn: "2026-03-02", amount: 100, status: "rejected" });
  assert.strictEqual(O.comparison(plaintiffs, p, { amount: 500 }, "US").applies, false);
});

test("Georgia: 75% for a defendant's offer, 125% for a plaintiff's", () => {
  const cd = { partyRole: "plaintiff" };
  const { offer: ours } = O.add(cd, { from: "us", amount: 10000000, status: "rejected", madeOn: "2026-01-05" });
  assert.strictEqual(O.comparison(cd, ours, { amount: 13000000 }, "GA").applies, true);
  assert.strictEqual(O.comparison(cd, ours, { amount: 12000000 }, "GA").applies, false);
  const { offer: theirs } = O.add(cd, { from: "them", amount: 10000000, status: "expired", madeOn: "2026-01-05" });
  const c = O.comparison(cd, theirs, { amount: 7000000 }, "GA");
  assert.strictEqual(c.applies, true);
  assert.strictEqual(c.payer, "us");
  assert.strictEqual(c.ours, null);
  assert.strictEqual(O.comparison(cd, theirs, { noLiability: true }, "GA").applies, true);
  assert.strictEqual(O.comparison(cd, { ...theirs, status: "open" }, { amount: 1 }, "GA").applies, null);
});

test("drafts: an offer and an acceptance", () => {
  const cd = { partyRole: "defendant" };
  const { offer } = O.add(cd, { from: "us", madeOn: "2026-03-02", amount: "2500", terms: "Each side <bears> its own fees." });
  const html = O.offerHtml(cd, offer, { lawId: "US", party: "Roe LLC", other: "Jane Doe" });
  assert.match(html, /Fed\. R\. Civ\. P\. 68, Roe LLC offers to allow judgment to be taken against Roe LLC and in favor of Jane Doe in the amount of <strong>\$2,500\.00/);
  assert.match(html, /&lt;bears&gt;/);
  assert.match(html, /within 14 days/);
  const acc = O.acceptanceHtml(cd, offer, { lawId: "GA", party: "Jane Doe", other: "Roe LLC" });
  assert.match(acc, /accepts the offer of judgment served by Roe LLC on March 2, 2026 under O\.C\.G\.A\. § 9-11-68/);
});
