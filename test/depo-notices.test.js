const test = require("node:test");
const assert = require("node:assert");
const DN = require("../modules/depo-notices");

const base = () => ({ caseInfo: { jurisdiction: "US", plaintiff: "Ann Doe", defendant: "Acme LLC" }, subpoenas: [] });

test("add validates the deponent and an organization's topics", () => {
  const c = base();
  assert.match(DN.add(c, {}).error, /Name who/);
  assert.match(DN.add(c, { deponent: "Acme LLC", kind: "organization" }).error, /topics/);
  const { notice } = DN.add(c, { deponent: "Acme LLC", kind: "organization", topics: "1. Its hiring policy\n2. The March 2026 inspection" });
  assert.deepStrictEqual(notice.topics, ["Its hiring policy", "The March 2026 inspection"]);
  assert.strictEqual(notice.id, "DN1");
  assert.strictEqual(DN.add(c, { deponent: "Bob" }).notice.id, "DN2");
});

test("the notice cites Rule 30, says how it's recorded, lists topics and documents", () => {
  const c = base();
  const { notice } = DN.add(c, { deponent: "Acme LLC", kind: "organization", topics: "Hiring", documents: "Personnel file", date: "2027-01-20", time: "10:00", place: "100 Main St", method: "video", reporter: "Peach Reporting" });
  const html = DN.noticeHtml(c, notice, { we: "Ann Doe" });
  assert.match(html, /Fed\. R\. Civ\. P\. 30\(b\)\(1\) and Fed\. R\. Civ\. P\. 30\(b\)\(6\)/);
  assert.match(html, /audiovisual recording/);
  assert.match(html, /Peach Reporting/);
  assert.match(html, /<li>Hiring<\/li>/);
  assert.match(html, /<li>Personnel file<\/li>/);
  const remote = DN.add(c, { deponent: "Bob", remote: true }).notice;
  assert.match(DN.noticeHtml(c, remote), /remote means/);
  assert.match(DN.noticeHtml({ caseInfo: { jurisdiction: "GA" } }, remote), /O\.C\.G\.A\. § 9-11-30\(b\)\(1\)/);
});

test("checklist: notice time, a subpoena for a non-party, reporter, the limit of ten", () => {
  const c = base();
  const { notice } = DN.add(c, { deponent: "Carol Witness", kind: "nonparty", date: "2027-01-20" });
  let list = DN.checklist(c, notice, { today: "2027-01-12" });
  assert.strictEqual(list.find(x => x.id === "notice").ok, false);
  assert.strictEqual(list.find(x => x.id === "subpoena").ok, false);
  assert.strictEqual(list.find(x => x.id === "reporter").ok, false);
  c.subpoenas.push({ id: "SP1", recipient: "Carol Witness", kind: "testimony" });
  DN.edit(c, notice.id, { reporter: "Peach", servedOn: "2026-12-20" });
  list = DN.checklist(c, notice, { today: "2027-01-12" });
  assert.ok(list.every(x => x.ok), JSON.stringify(list));
  for (let i = 0; i < 10; i++) DN.add(c, { deponent: `P${i}` });
  assert.strictEqual(DN.checklist(c, notice).find(x => x.id === "limit").ok, false);
  assert.strictEqual(DN.checklist({ caseInfo: { jurisdiction: "GA" }, depoNotices: c.depoNotices }, notice).some(x => x.id === "limit"), false);
});

test("toCalendar adds the deposition once and moves it when the date changes", () => {
  const c = base();
  const { notice } = DN.add(c, { deponent: "Bob", date: "2027-01-20", time: "09:30" });
  assert.strictEqual(DN.toCalendar(c, notice), true);
  assert.strictEqual(DN.toCalendar(c, notice), false);
  assert.strictEqual(c.clerkCalendarEvents.length, 1);
  DN.edit(c, notice.id, { date: "2027-01-27" });
  assert.strictEqual(DN.toCalendar(c, notice), true);
  assert.strictEqual(c.clerkCalendarEvents[0].date, "2027-01-27");
  assert.strictEqual(c.clerkCalendarEvents[0].type, "Deposition");
});
