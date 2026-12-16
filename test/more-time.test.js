const test = require("node:test");
const assert = require("node:assert");
const MT = require("../modules/more-time");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { jurisdiction: "US", plaintiff: "Ann Doe", defendant: "Acme LLC", caseNumber: "1:26-cv-1" },
  interrogatories: [{ number: 1, request: "State your name.", servedBy: "DEFENDANT", servedOn: "2026-11-02", status: "Pending" }],
  clerkCalendarEvents: [{ date: "2026-12-20", type: "Hearing", title: "Motion hearing" }, { date: "2026-12-18", type: "Deadline", title: "Brief due" }]
});

test("targets list open deadlines and hearings, soonest first", () => {
  const t = MT.targets(base(), { now: "2026-12-01" });
  assert.ok(t.some(x => x.kind === "hearing" && x.label === "Motion hearing"));
  assert.ok(t.some(x => x.kind === "deadline" && x.ref.kind === "interrogatories"));
  assert.ok(t.some(x => x.ref.kind === "clerk"));
  assert.deepStrictEqual(t.map(x => x.due), [...t.map(x => x.due)].sort());
});

test("add validates the target, the date and the reason", () => {
  const c = base();
  const [target] = MT.targets(c, { now: "2026-12-01" });
  assert.match(MT.add(c, {}).error, /Choose/);
  assert.match(MT.add(c, { target, reason: "x", newDate: target.due }).error, /after/);
  assert.match(MT.add(c, { target, newDate: "2027-01-30" }).error, /why/);
  const { request } = MT.add(c, { target, newDate: "2027-01-30", reason: "I was in the hospital." }, { now: "2026-12-01" });
  assert.strictEqual(request.status, "Draft");
  assert.strictEqual(MT.list(c).length, 1);
});

test("the motion cites the rule, counts the days, says consent and flags a late request", () => {
  const c = base();
  const target = MT.targets(c, { now: "2026-12-01" }).find(t => t.ref.kind === "interrogatories");
  const { request: r } = MT.add(c, { target, newDate: "2027-01-15", reason: "Records are still coming.", consent: "agreed" }, { now: "2026-12-01" });
  assert.strictEqual(MT.title(r), "Consent Motion for Extension of Time");
  const html = MT.motionHtml(c, r, { we: "Ann Doe", now: "2026-12-01" });
  assert.match(html, /Fed\. R\. Civ\. P\. 6\(b\)\(1\)/);
  assert.match(html, /they agree/);
  assert.match(html, /first request/);
  assert.doesNotMatch(html, /excusable neglect/);
  assert.match(MT.motionHtml(c, r, { now: "2027-01-01" }), /excusable neglect/);
  assert.match(MT.orderHtml(c, r), /GRANTED/);
  assert.match(MT.consentLetterHtml(c, r, { we: "Ann Doe" }), /agree, oppose, or take no position/);
});

test("a GA case cites the Georgia rule; a state not on record cites nothing", () => {
  assert.strictEqual(MT.rule({ caseInfo: { jurisdiction: "GA" } }), "O.C.G.A. § 9-11-6(b)");
  assert.strictEqual(MT.rule({ caseInfo: { jurisdiction: "ZZ" } }), null);
});

test("a grant moves the date: discovery, clerk deadline and hearing", () => {
  const c = base();
  const t = MT.targets(c, { now: "2026-12-01" });
  const disc = MT.add(c, { target: t.find(x => x.ref.kind === "interrogatories"), reason: "r" }).request;
  assert.strictEqual(MT.applyGrant(c, disc, "2027-02-01"), 1);
  assert.strictEqual(c.interrogatories[0].extendedTo, "2027-02-01");
  const hear = MT.add(c, { target: t.find(x => x.kind === "hearing"), reason: "r" }).request;
  MT.applyGrant(c, hear, "2027-01-10");
  assert.strictEqual(c.clerkCalendarEvents[0].date, "2027-01-10");
  assert.strictEqual(c.clerkCalendarEvents[0].originalDate, "2026-12-20");
  const clerk = MT.add(c, { target: t.find(x => x.ref.kind === "clerk"), reason: "r" }).request;
  MT.applyGrant(c, clerk, "2027-01-05");
  assert.strictEqual(c.clerkCalendarEvents[1].date, "2027-01-05");
  assert.strictEqual(MT.prior(c, { target: disc.target }), 1);
  assert.match(MT.motionHtml(c, { ...disc, id: "other", status: "Draft" }), /one earlier extension/);
});

test("due lists drafts close to the date and filed ones past it", () => {
  const c = base();
  const t = MT.targets(c, { now: "2026-12-01" });
  const r = MT.add(c, { target: t.find(x => x.kind === "hearing"), reason: "r" }).request;
  assert.strictEqual(MT.due(c, { now: "2026-11-01" }).length, 0);
  assert.strictEqual(MT.due(c, { now: "2026-12-10" }).length, 1);
  MT.update(c, r.id, { status: "Filed" });
  assert.strictEqual(MT.due(c, { now: "2026-12-10" }).length, 0);
  assert.strictEqual(MT.due(c, { now: "2026-12-31" }).length, 1);
});
