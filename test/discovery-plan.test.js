const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/discovery-plan");

const base = () => ({ partyRole: "PLAINTIFF", caseInfo: { jurisdiction: "US" }, counts: [{ id: "c1", title: "Breach of contract" }], timeline: [] });

test("dates count from the conference, roll to court days, and a typed date wins (and moves what counts from it)", () => {
  const c = base();
  assert.ok(P.dates(c).every(d => d.date === ""));
  P.set(c, { conference: "2025-03-03", months: 6 });
  const by = id => P.dates(c).find(d => d.id === id);
  assert.strictEqual(by("disclosures").date, "2025-03-17");
  assert.strictEqual(by("disclosures").rule, "Fed. R. Civ. P. 26(a)(1)(C)");
  assert.strictEqual(by("close").date, "2025-09-03");
  assert.strictEqual(by("dispositive").date, "2025-10-03");
  assert.strictEqual(by("experts").date, "2025-07-07"); // Jul 5 is a Saturday
  P.set(c, { dates: { close: "2025-12-01", bogus: "2025-01-01" } });
  assert.strictEqual(by("close").changed, true);
  assert.strictEqual(by("dispositive").date, "2025-12-31");
  assert.ok(!("bogus" in c.discoveryPlan.dates));
  P.set(c, { dates: { close: "" } });
  assert.strictEqual(by("close").date, "2025-09-03");
  const order = P.dates(c).map(d => d.date);
  assert.deepEqual(order, [...order].sort());
  P.set(c, { months: 99 });
  assert.strictEqual(c.discoveryPlan.months, P.DEFAULT_MONTHS);
});

test("federal or not, what's missing, and the report's sections", () => {
  const c = base();
  assert.strictEqual(P.federal(c), true);
  assert.strictEqual(P.federal({ caseInfo: { jurisdiction: "GA" } }), false);
  assert.strictEqual(P.federal({}), false);
  assert.deepEqual(P.missing(c), ["the date the parties conferred", "who you conferred with"]);
  let html = P.bodyHtml(c);
  assert.match(html, /\[To complete: the date\]/);
  assert.match(html, /Count 1: Breach of contract/);
  assert.match(html, /Rule 26\(f\)\(3\)\(C\)/);
  assert.match(html, /502\(d\)/);
  P.set(c, { conference: "2025-03-03", with: "Jane Roe <counsel>", method: "Video call", esi: "Native files only." });
  assert.deepEqual(P.missing(c), []);
  html = P.bodyHtml(c, { fmt: d => `[${d}]` });
  assert.match(html, /conferred on \[2025-03-03\] by video call/);
  assert.match(html, /Jane Roe &lt;counsel&gt;/);
  assert.match(html, /Native files only\./);
  assert.match(html, /by \[2025-03-17\]/);
});

test("logging the conference once, then updating it; dates to the calendar once", () => {
  const c = base();
  assert.strictEqual(P.logConference(c), null);
  P.set(c, { conference: "2025-03-03", with: "Jane Roe" });
  const e = P.logConference(c);
  assert.strictEqual(e.type, "conference");
  assert.strictEqual(e.topic, "Rule 26(f) discovery conference");
  P.set(c, { conference: "2025-03-04" });
  P.logConference(c);
  assert.strictEqual(c.correspondence.length, 1);
  assert.strictEqual(c.correspondence[0].date, "2025-03-04");
  assert.strictEqual(P.toCalendar(c), 6);
  assert.strictEqual(P.toCalendar(c), 0);
  assert.ok(c.clerkCalendarEvents.every(ev => ev.type === "Deadline" && ev.sourceDocName === "Scheduling order"));
});

test("subjects of discovery come from proof-chart elements with no support", () => {
  const c = base();
  const B = require("../modules/case-board");
  B.addElement(c, "c1", "A contract existed");
  B.addElement(c, "c1", "Defendant breached it");
  const n = P.needs(c);
  assert.deepEqual(n.map(x => x.element), ["A contract existed", "Defendant breached it"]);
  assert.match(n[0].count, /Count 1: Breach of contract/);
  assert.match(P.bodyHtml(c), /<li>A contract existed \(Count 1: Breach of contract\)<\/li>/);
});

test("a report drafted before any date is set leaves the dates to fill in, with the app's own date format", () => {
  const { formatDate } = require("../modules/clerk-dates");
  const html = P.bodyHtml({ caseInfo: {}, counts: [] }, { fmt: formatDate });
  assert.match(html, /exchange the disclosures required by Rule 26\(a\)\(1\) by \[To complete: the date\]/);
  assert.doesNotMatch(html, /undefined|NaN/);
});
